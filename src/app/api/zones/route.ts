import { NextRequest, NextResponse } from 'next/server';
import {
  getWarehouseZones,
  getWarehouseZoneById,
  getNextZoneCodePreview,
  createWarehouseZone,
  updateWarehouseZone,
  deleteWarehouseZone,
  ZoneValidationError,
} from '@/lib/services/zoneService';
import { formatApiError, requireDatabase } from '@/lib/prisma';
import {
  getSessionFromRequest,
  isSameOriginRequest,
  isSuperAdminRole,
  isWarehouseManagerOrAdminRole,
  resolveDeletedByActor,
} from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const action = searchParams.get('action');

    if (action === 'next-code') {
      const nextCode = await getNextZoneCodePreview();
      return NextResponse.json(
        { success: true, dbConnected: true, nextCode },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const requestedBranchId = searchParams.get('branchId') || req.headers.get('x-branch-id') || undefined;
    const branchId = isSuperAdminRole(session.role)
      ? requestedBranchId
      : (session.branchId || requestedBranchId);

    const zones = await getWarehouseZones(branchId);
    return NextResponse.json(
      { success: true, dbConnected: true, zones },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch warehouse zones.');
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
    if (!isWarehouseManagerOrAdminRole(session.role)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Only administrators or warehouse managers can create warehouses.' },
        { status: 403 }
      );
    }

    const data = await req.json();
    if (!data?.name || !String(data.name).trim()) {
      return NextResponse.json({ success: false, error: 'Warehouse / Zone Title is required' }, { status: 400 });
    }

    // Enforce branch-level isolation for non-Super-Admins
    let payload = { ...data };
    if (!isSuperAdminRole(session.role)) {
      const db = requireDatabase();
      const dbUser = await db.user.findUnique({ where: { id: session.userId } });
      const enforcedBranchId = dbUser?.branchId || session.branchId;
      if (!enforcedBranchId || enforcedBranchId === 'all-branches') {
        return NextResponse.json(
          { success: false, error: 'Forbidden: Assigned operating branch is required to create a warehouse.' },
          { status: 403 }
        );
      }
      payload = {
        ...payload,
        branchId: enforcedBranchId,
        branchName: dbUser?.branch || payload.branchName || undefined,
      };
    }

    const zone = await createWarehouseZone(payload);
    return NextResponse.json({ success: true, dbConnected: true, zone }, { status: 201 });
  } catch (error) {
    if (error instanceof ZoneValidationError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    const formatted = formatApiError(error, 'Failed to create warehouse zone.');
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
    if (!isWarehouseManagerOrAdminRole(session.role)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Only administrators or warehouse managers can update warehouses.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { id, updates, ...rest } = body;
    if (!id) {
      return NextResponse.json({ success: false, error: 'Warehouse / Zone ID is required' }, { status: 400 });
    }

    const existing = await getWarehouseZoneById(id);
    if (!existing) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Warehouse / Zone not found' }, { status: 404 });
    }

    if (!isSuperAdminRole(session.role)) {
      const db = requireDatabase();
      const dbUser = await db.user.findUnique({ where: { id: session.userId } });
      const userBranchId = dbUser?.branchId || session.branchId;
      if (existing.branchId && userBranchId && existing.branchId !== userBranchId) {
        return NextResponse.json(
          { success: false, error: 'Forbidden: You can only modify warehouses in your assigned branch.' },
          { status: 403 }
        );
      }
    }

    const cleanUpdates = { ...(updates || rest) };
    if (!isSuperAdminRole(session.role)) {
      delete cleanUpdates.branchId;
      delete cleanUpdates.branchName;
    }

    const zone = await updateWarehouseZone(id, cleanUpdates);
    if (!zone) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Warehouse / Zone not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, dbConnected: true, zone });
  } catch (error) {
    if (error instanceof ZoneValidationError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    const formatted = formatApiError(error, 'Failed to update warehouse zone.');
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
    if (!isWarehouseManagerOrAdminRole(session.role)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Only administrators or warehouse managers can delete warehouses.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const deletedBy = resolveDeletedByActor(req, searchParams.get('deletedBy'));
    if (!id) {
      return NextResponse.json({ success: false, error: 'Warehouse / Zone ID is required' }, { status: 400 });
    }

    const existing = await getWarehouseZoneById(id);
    if (!existing) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Warehouse / Zone not found' }, { status: 404 });
    }

    if (!isSuperAdminRole(session.role)) {
      const db = requireDatabase();
      const dbUser = await db.user.findUnique({ where: { id: session.userId } });
      const userBranchId = dbUser?.branchId || session.branchId;
      if (existing.branchId && userBranchId && existing.branchId !== userBranchId) {
        return NextResponse.json(
          { success: false, error: 'Forbidden: You can only delete warehouses in your assigned branch.' },
          { status: 403 }
        );
      }
    }

    const deleted = await deleteWarehouseZone(id, deletedBy);
    if (!deleted) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Warehouse / Zone not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, dbConnected: true, movedToRecycleBin: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete warehouse zone.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
