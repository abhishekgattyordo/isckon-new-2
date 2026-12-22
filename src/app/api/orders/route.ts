import { NextRequest, NextResponse } from 'next/server';
import {
  getOrders,
  createOrder,
  softDeleteOrderService,
  permanentDeleteOrderService,
  restoreOrderService,
} from '@/lib/services/orderService';
import { formatApiError } from '@/lib/prisma';
import {
  getSessionFromRequest,
  isBranchAdminRole,
  isSameOriginRequest,
  resolveDeletedByActor,
} from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const url = new URL(req.url);
    const branchId = url.searchParams.get('branchId') || req.headers.get('x-branch-id') || undefined;
    const orders = await getOrders(branchId, {
      userId: session.userId,
      email: session.email,
      role: session.role,
    });
    return NextResponse.json({ success: true, orders: orders || [], dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch orders.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const body = await req.json();
    if (body?.action === 'restore' && body?.id) {
      if (!isBranchAdminRole(session.role)) {
        return NextResponse.json({ success: false, error: 'Forbidden: Only administrators can restore orders.' }, { status: 403 });
      }
      const success = await restoreOrderService(body.id);
      if (!success) {
        return NextResponse.json({ success: false, dbConnected: true, error: 'Order not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, dbConnected: true });
    }

    const order = await createOrder(body, {
      userId: session.userId,
      email: session.email,
      role: session.role,
    });
    return NextResponse.json({ success: true, order, dbConnected: true }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to create order.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }
    if (!isBranchAdminRole(session.role)) {
      return NextResponse.json({ success: false, error: 'Forbidden: Only administrators can delete orders.' }, { status: 403 });
    }

    const url = new URL(req.url);
    const id = url.searchParams.get('id');
    const permanent = url.searchParams.get('permanent') === 'true';
    const deletedBy = resolveDeletedByActor(req, url.searchParams.get('deletedBy'));

    if (!id) {
      return NextResponse.json({ success: false, error: 'Order ID is required' }, { status: 400 });
    }

    const success = permanent
      ? await permanentDeleteOrderService(id)
      : await softDeleteOrderService(id, deletedBy);

    if (!success) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Order not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, isPermanent: permanent, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete order.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
