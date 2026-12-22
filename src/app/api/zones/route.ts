import { NextRequest, NextResponse } from 'next/server';
import {
  getWarehouseZones,
  getNextZoneCodePreview,
  createWarehouseZone,
  updateWarehouseZone,
  deleteWarehouseZone,
} from '@/lib/services/zoneService';
import { formatApiError } from '@/lib/prisma';
import { isSameOriginRequest, resolveDeletedByActor } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const action = searchParams.get('action');

    if (action === 'next-code') {
      const nextCode = await getNextZoneCodePreview();
      return NextResponse.json(
        { success: true, dbConnected: true, nextCode },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const branchId = searchParams.get('branchId') || undefined;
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

    const data = await req.json();
    if (!data?.name || !String(data.name).trim()) {
      return NextResponse.json({ success: false, error: 'Zone Title / Name is required' }, { status: 400 });
    }

    const zone = await createWarehouseZone(data);
    return NextResponse.json({ success: true, dbConnected: true, zone }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to create warehouse zone.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function PUT(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }

    const body = await req.json();
    const { id, updates, ...rest } = body;
    if (!id) {
      return NextResponse.json({ success: false, error: 'Zone ID is required' }, { status: 400 });
    }

    const zone = await updateWarehouseZone(id, updates || rest);
    if (!zone) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Zone not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, dbConnected: true, zone });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to update warehouse zone.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const deletedBy = resolveDeletedByActor(req, searchParams.get('deletedBy'));
    if (!id) {
      return NextResponse.json({ success: false, error: 'Zone ID is required' }, { status: 400 });
    }

    const deleted = await deleteWarehouseZone(id, deletedBy);
    if (!deleted) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Zone not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, dbConnected: true, movedToRecycleBin: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete warehouse zone.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
