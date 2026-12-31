import { NextRequest, NextResponse } from 'next/server';
import {
  getRacksByWarehouse,
  getWarehouseZoneById,
  getRackByIdWithWarehouse,
  createRackForWarehouse,
  updateRackForWarehouse,
  deleteRackById,
  ZoneValidationError,
} from '@/lib/services/zoneService';
import { formatApiError, requireDatabase } from '@/lib/prisma';
import {
  getSessionFromRequest,
  isSameOriginRequest,
  isSuperAdminRole,
  isWarehouseManagerOrAdminRole,
} from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

async function verifyBranchOwnership(session: { userId: string; role: string; branchId?: string }, warehouseBranchId?: string | null): Promise<boolean> {
  if (isSuperAdminRole(session.role)) return true;
  if (!warehouseBranchId) return true;
  const db = requireDatabase();
  const dbUser = await db.user.findUnique({ where: { id: session.userId } });
  const userBranchId = dbUser?.branchId || session.branchId;
  return Boolean(userBranchId && warehouseBranchId === userBranchId);
}

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const warehouseId = searchParams.get('warehouseId')?.trim();
    if (!warehouseId) {
      return NextResponse.json({ success: false, error: 'warehouseId query parameter is required.' }, { status: 400 });
    }

    const warehouse = await getWarehouseZoneById(warehouseId);
    if (!warehouse) {
      return NextResponse.json({ success: false, error: 'Warehouse not found.' }, { status: 404 });
    }

    const allowed = await verifyBranchOwnership(session, warehouse.branchId);
    if (!allowed) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: You do not have access to racks in this branch.' },
        { status: 403 }
      );
    }

    const racks = await getRacksByWarehouse(warehouseId);
    return NextResponse.json(
      { success: true, dbConnected: true, racks },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch warehouse racks.');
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
        { success: false, error: 'Forbidden: Only administrators or warehouse managers can add racks.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const warehouseId = String(body?.warehouseId || '').trim();
    if (!warehouseId) {
      return NextResponse.json({ success: false, error: 'warehouseId is required.' }, { status: 400 });
    }

    const warehouse = await getWarehouseZoneById(warehouseId);
    if (!warehouse) {
      return NextResponse.json({ success: false, error: 'Warehouse not found.' }, { status: 404 });
    }

    const allowed = await verifyBranchOwnership(session, warehouse.branchId);
    if (!allowed) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: You can only add racks to warehouses in your assigned branch.' },
        { status: 403 }
      );
    }

    const rack = await createRackForWarehouse(warehouseId, {
      name: body?.name,
      code: body?.code,
      description: body?.description,
    });
    return NextResponse.json({ success: true, dbConnected: true, rack }, { status: 201 });
  } catch (error) {
    if (error instanceof ZoneValidationError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    const formatted = formatApiError(error, 'Failed to create rack.');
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
        { success: false, error: 'Forbidden: Only administrators or warehouse managers can update racks.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, error: 'Rack ID is required.' }, { status: 400 });
    }

    const existing = await getRackByIdWithWarehouse(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Rack not found.' }, { status: 404 });
    }

    const allowed = await verifyBranchOwnership(session, existing.warehouse.branchId);
    if (!allowed) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: You can only update racks in your assigned branch.' },
        { status: 403 }
      );
    }

    const rack = await updateRackForWarehouse(id, {
      name: body?.name,
      code: body?.code,
      description: body?.description,
    });
    if (!rack) {
      return NextResponse.json({ success: false, error: 'Rack not found.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, dbConnected: true, rack });
  } catch (error) {
    if (error instanceof ZoneValidationError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    const formatted = formatApiError(error, 'Failed to update rack.');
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
        { success: false, error: 'Forbidden: Only administrators or warehouse managers can delete racks.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ success: false, error: 'Rack ID is required.' }, { status: 400 });
    }

    const existing = await getRackByIdWithWarehouse(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Rack not found.' }, { status: 404 });
    }

    const allowed = await verifyBranchOwnership(session, existing.warehouse.branchId);
    if (!allowed) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: You can only delete racks in your assigned branch.' },
        { status: 403 }
      );
    }

    const deleted = await deleteRackById(id);
    if (!deleted) {
      return NextResponse.json({ success: false, error: 'Rack not found.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete rack.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
