import { NextRequest, NextResponse } from 'next/server';
import { adjustBatchStockService } from '@/lib/services/batchService';
import { formatApiError } from '@/lib/prisma';
import { getSessionFromRequest, isSameOriginRequest } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const sku = typeof body.sku === 'string' ? body.sku.trim() : '';
    const zone = typeof body.zone === 'string' ? body.zone.trim() : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim() : 'Audit Adjustment';
    const batchNo = typeof body.batchNo === 'string' ? body.batchNo.trim() : undefined;
    const rawDelta = Number(body.qtyDelta);

    if (!sku) {
      return NextResponse.json({ success: false, error: 'Product SKU is required.' }, { status: 400 });
    }
    if (!zone) {
      return NextResponse.json({ success: false, error: 'Storage zone is required.' }, { status: 400 });
    }
    if (!Number.isInteger(rawDelta) || rawDelta === 0) {
      return NextResponse.json({ success: false, error: 'Adjustment quantity must be a non-zero integer.' }, { status: 400 });
    }

    const session = getSessionFromRequest(req);
    const operator =
      (typeof body.operator === 'string' && body.operator.trim()) ||
      req.headers.get('x-user-name') ||
      session?.email ||
      'Store Operator';
    const operatorRole =
      (typeof body.operatorRole === 'string' && body.operatorRole.trim()) ||
      session?.role ||
      'Store Staff';
    const branchId =
      (typeof body.branchId === 'string' && body.branchId.trim()) ||
      req.headers.get('x-branch-id') ||
      undefined;
    const branchName =
      typeof body.branchName === 'string' && body.branchName.trim() ? body.branchName.trim() : undefined;

    const result = await adjustBatchStockService({
      sku,
      zone,
      qtyDelta: rawDelta,
      reason,
      batchNo,
      operator,
      operatorRole,
      branchId,
      branchName,
    });

    return NextResponse.json(
      {
        success: true,
        ...result,
        dbConnected: true,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to adjust stock.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
