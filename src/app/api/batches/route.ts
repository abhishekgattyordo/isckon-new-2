import { NextRequest, NextResponse } from 'next/server';
import { getBatches, getActiveBatchPrice } from '@/lib/services/batchService';
import { formatApiError } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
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
