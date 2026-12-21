import { NextRequest, NextResponse } from 'next/server';
import { getUsers } from '@/lib/services/userService';
import { isBranchAdmin } from '@/lib/authUtils';
import { getSessionFromRequest } from '@/lib/serverAuth';
import { formatApiError } from '@/lib/prisma';
import {
  parseExcelWorkbookBuffer,
  analyzeBulkImportRows,
  executeBulkImportTransaction,
  buildErrorReportWorkbookBuffer,
  ParsedExcelProductRow,
  DuplicateHandlingMode,
  SupplierOverrideInput,
} from '@/lib/services/bulkImportService';

export const dynamic = 'force-dynamic';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

async function resolveAdminActor(
  req: NextRequest,
  extra?: { userEmail?: string; userId?: string }
) {
  const session = getSessionFromRequest(req);
  const headerEmail = session?.email || req.headers.get('x-user-email') || extra?.userEmail || '';
  const headerId = session?.userId || req.headers.get('x-user-id') || extra?.userId || '';
  const emailNorm = headerEmail.trim().toLowerCase();
  const idNorm = headerId.trim();

  if (!emailNorm && !idNorm) {
    return { status: 401 as const, error: 'Authentication required for bulk product import.' };
  }

  const users = await getUsers();
  const matchedUser = users.find(
    u =>
      !u.isDeleted &&
      ((idNorm && u.id === idNorm) || (emailNorm && (u.email || '').toLowerCase().trim() === emailNorm))
  );

  if (!matchedUser || !matchedUser.isActive) {
    return { status: 401 as const, error: 'Valid active user session not found.' };
  }

  if (!isBranchAdmin(matchedUser)) {
    return {
      status: 403 as const,
      error: 'Forbidden: Only authorized administrators can perform Excel bulk product imports.',
    };
  }

  return { status: 200 as const, user: matchedUser };
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get('content-type') || '';

    let action: 'preview' | 'import' | 'error-report' = 'preview';
    let parsedRows: ParsedExcelProductRow[] = [];
    let duplicateMode: DuplicateHandlingMode = 'skip';
    let confirmOverwriteExisting = false;
    let supplierOverrides: Record<string, SupplierOverrideInput> = {};
    let branchId = req.headers.get('x-branch-id') || 'branch-mayapur-hq';
    let branchName = 'Mayapur HQ Central';
    let bodyUserEmail: string | undefined;
    let bodyUserId: string | undefined;
    let errorReportItems: { rowNumber: number; sku: string; name: string; supplier?: string; reason: string }[] = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      action = (String(formData.get('action') || 'preview') as any) || 'preview';
      branchId = String(formData.get('branchId') || branchId);
      branchName = String(formData.get('branchName') || branchName);
      bodyUserEmail = String(formData.get('userEmail') || '') || undefined;
      bodyUserId = String(formData.get('userId') || '') || undefined;
      duplicateMode = (String(formData.get('duplicateMode') || 'skip') as DuplicateHandlingMode) || 'skip';
      confirmOverwriteExisting = String(formData.get('confirmOverwriteExisting') || 'false') === 'true';

      const overridesStr = formData.get('supplierOverrides');
      if (overridesStr) {
        try {
          supplierOverrides = JSON.parse(String(overridesStr));
        } catch {}
      }

      const authCheck = await resolveAdminActor(req, { userEmail: bodyUserEmail, userId: bodyUserId });
      if (authCheck.status !== 200) {
        return NextResponse.json({ success: false, error: authCheck.error }, { status: authCheck.status });
      }

      const file = formData.get('file');
      if (!file || typeof file === 'string') {
        return NextResponse.json({ success: false, error: 'Please upload an .xlsx or .xls Excel file.' }, { status: 400 });
      }

      const fileName = (file.name || '').toLowerCase();
      if (!fileName.endsWith('.xlsx') && !fileName.endsWith('.xls')) {
        return NextResponse.json(
          { success: false, error: 'Invalid file format. Only .xlsx and .xls spreadsheets are supported.' },
          { status: 400 }
        );
      }

      if (file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { success: false, error: 'Excel file exceeds the 10 MB upload limit.' },
          { status: 400 }
        );
      }

      const arrBuf = await file.arrayBuffer();
      parsedRows = parseExcelWorkbookBuffer(arrBuf);
      if (parsedRows.length === 0) {
        return NextResponse.json(
          { success: false, error: 'The uploaded Excel sheet contains no product rows.' },
          { status: 400 }
        );
      }

      if (action === 'preview') {
        const analysis = await analyzeBulkImportRows(parsedRows, { branchId, supplierOverrides });
        return NextResponse.json({
          success: true,
          parsedRows,
          analysis,
        });
      }

      // If multipart was called directly with action=import
      if (duplicateMode === 'update' && !confirmOverwriteExisting) {
        return NextResponse.json(
          { success: false, error: 'Explicit overwrite confirmation is required when Duplicate SKU Policy is set to Update.' },
          { status: 400 }
        );
      }

      const adminUser = authCheck.user;
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          try {
            const result = await executeBulkImportTransaction({
              rows: parsedRows,
              duplicateMode,
              confirmOverwriteExisting,
              supplierOverrides,
              branchId,
              branchName,
              operatorName: adminUser.name,
              operatorRole: adminUser.role,
              operatorId: adminUser.id,
              onProgress: ev => {
                controller.enqueue(encoder.encode(JSON.stringify(ev) + '\n'));
              },
            });
            controller.enqueue(encoder.encode(JSON.stringify({ type: 'complete', result }) + '\n'));
          } catch (err: any) {
            controller.enqueue(
              encoder.encode(JSON.stringify({ type: 'error', error: err?.message || 'Import transaction failed' }) + '\n')
            );
          } finally {
            controller.close();
          }
        },
      });

      return new NextResponse(stream, {
        headers: {
          'Content-Type': 'application/x-ndjson',
          'Cache-Control': 'no-store',
        },
      });
    }

    // JSON payload path (re-validation preview, error-report download, or confirmed NDJSON import)
    const body = await req.json().catch(() => ({}));
    action = body.action || 'preview';
    parsedRows = Array.isArray(body.rows) ? body.rows : [];
    duplicateMode = body.duplicateMode === 'update' ? 'update' : 'skip';
    confirmOverwriteExisting = Boolean(body.confirmOverwriteExisting);
    supplierOverrides = body.supplierOverrides || {};
    branchId = body.branchId || branchId;
    branchName = body.branchName || branchName;
    bodyUserEmail = body.userEmail;
    bodyUserId = body.userId;
    errorReportItems = Array.isArray(body.errorItems) ? body.errorItems : [];

    const authCheck = await resolveAdminActor(req, { userEmail: bodyUserEmail, userId: bodyUserId });
    if (authCheck.status !== 200) {
      return NextResponse.json({ success: false, error: authCheck.error }, { status: authCheck.status });
    }

    if (action === 'error-report') {
      const reportItems =
        errorReportItems.length > 0
          ? errorReportItems
          : (await analyzeBulkImportRows(parsedRows, { branchId, supplierOverrides })).rows
              .filter(r => r.status === 'error' || r.supplierAction === 'needs_review')
              .map(r => ({
                rowNumber: r.rowNumber,
                sku: r.raw.sku,
                name: r.raw.name,
                supplier: r.raw.supplierName,
                reason: [...r.errors, ...r.warnings].join(' | '),
              }));

      const buf = buildErrorReportWorkbookBuffer(reportItems);
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="Bulk_Import_Error_Report.xlsx"',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (parsedRows.length === 0) {
      return NextResponse.json({ success: false, error: 'No product rows provided.' }, { status: 400 });
    }

    if (action === 'preview') {
      const analysis = await analyzeBulkImportRows(parsedRows, { branchId, supplierOverrides });
      return NextResponse.json({ success: true, parsedRows, analysis });
    }

    if (duplicateMode === 'update' && !confirmOverwriteExisting) {
      return NextResponse.json(
        { success: false, error: 'Explicit overwrite confirmation is required when Duplicate SKU Policy is set to Update.' },
        { status: 400 }
      );
    }

    const adminUser = authCheck.user;
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          const result = await executeBulkImportTransaction({
            rows: parsedRows,
            duplicateMode,
            confirmOverwriteExisting,
            supplierOverrides,
            branchId,
            branchName,
            operatorName: adminUser.name,
            operatorRole: adminUser.role,
            operatorId: adminUser.id,
            onProgress: ev => {
              controller.enqueue(encoder.encode(JSON.stringify(ev) + '\n'));
            },
          });
          controller.enqueue(encoder.encode(JSON.stringify({ type: 'complete', result }) + '\n'));
        } catch (err: any) {
          controller.enqueue(
            encoder.encode(JSON.stringify({ type: 'error', error: err?.message || 'Import transaction failed' }) + '\n')
          );
        } finally {
          controller.close();
        }
      },
    });

    return new NextResponse(stream, {
      headers: {
        'Content-Type': 'application/x-ndjson',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to process Excel bulk import.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
