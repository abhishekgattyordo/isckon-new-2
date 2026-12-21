import { NextRequest, NextResponse } from 'next/server';
import {
  getWarehouseZones,
  createWarehouseZone,
  updateWarehouseZone,
  deleteWarehouseZone,
} from '@/lib/services/zoneService';
import { formatApiError } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const branchId = searchParams.get('branchId') || undefined;
    const zones = await getWarehouseZones(branchId);
    return NextResponse.json({ success: true, dbConnected: true, zones });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch warehouse zones.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const data = await req.json();
    if (!data?.name || !data?.code) {
      return NextResponse.json({ success: false, error: 'Zone Name and Code are required' }, { status: 400 });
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
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'Zone ID is required' }, { status: 400 });
    }
    const deleted = await deleteWarehouseZone(id);
    if (!deleted) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Zone not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete warehouse zone.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
