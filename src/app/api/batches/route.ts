import { NextRequest, NextResponse } from 'next/server';
import { getBatches, getActiveBatchPrice, updateBatchPricingService } from '@/lib/services/batchService';
import { formatApiError } from '@/lib/prisma';
import { getSessionFromRequest, isEventStaffRole, isSameOriginRequest } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const url = new URL(req.url);
    const branchId = url.searchParams.get('branchId') || req.headers.get('x-branch-id') || undefined;
    const sku = url.searchParams.get('sku') || undefined;
    const includeOutOfStock = url.searchParams.get('includeOutOfStock') !== 'false';

    const batches = await getBatches(includeOutOfStock, branchId);
    const activeBatchPrice = sku ? await getActiveBatchPrice(sku) : undefined;

    return NextResponse.json(
      {
        success: true,
        batches: batches || [],
        activeBatchPrice,
        dbConnected: true,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch inventory batches.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function PUT(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }
    if (isEventStaffRole(session.role)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Event Staff cannot modify inventory batch pricing.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ success: false, error: 'Batch ID is required.' }, { status: 400 });
    }

    const batch = await updateBatchPricingService(id, {
      sellingPrice: body.sellingPrice !== undefined ? Number(body.sellingPrice) : undefined,
      costPrice: body.costPrice !== undefined ? Number(body.costPrice) : undefined,
      edition: typeof body.edition === 'string' ? body.edition : undefined,
      operator: session.email,
      operatorRole: session.role,
    });

    if (!batch) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Inventory batch not found.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, batch, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to update inventory batch pricing.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
