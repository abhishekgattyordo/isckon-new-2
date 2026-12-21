import { NextRequest, NextResponse } from 'next/server';
import { getOrders, createOrder } from '@/lib/services/orderService';
import { formatApiError } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const branchId = url.searchParams.get('branchId') || req.headers.get('x-branch-id') || undefined;
    const orders = await getOrders(branchId);
    return NextResponse.json({ success: true, orders: orders || [], dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch orders.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const order = await createOrder(body);
    return NextResponse.json({ success: true, order, dbConnected: true }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to create order.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
