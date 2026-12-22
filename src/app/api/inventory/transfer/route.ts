import { NextRequest, NextResponse } from 'next/server';
import { transferZoneStockService } from '@/lib/services/batchService';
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
    const fromZone = typeof body.fromZone === 'string' ? body.fromZone.trim() : '';
    const toZone = typeof body.toZone === 'string' ? body.toZone.trim() : '';
    const batchNo = typeof body.batchNo === 'string' ? body.batchNo.trim() : undefined;
    const rawQty = Number(body.qty);

    if (!sku) {
      return NextResponse.json({ success: false, error: 'Product SKU is required.' }, { status: 400 });
    }
    if (!fromZone || !toZone) {
      return NextResponse.json({ success: false, error: 'Source and destination zones are required.' }, { status: 400 });
    }
    if (!Number.isInteger(rawQty) || rawQty < 1) {
      return NextResponse.json({ success: false, error: 'Transfer quantity must be an integer of at least 1.' }, { status: 400 });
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

    const result = await transferZoneStockService({
      sku,
      fromZone,
      toZone,
      qty: rawQty,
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
    const formatted = formatApiError(error, 'Failed to execute stock transfer.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
