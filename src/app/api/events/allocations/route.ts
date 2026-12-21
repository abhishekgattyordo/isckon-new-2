import { NextRequest, NextResponse } from 'next/server';
import {
  getAllocatedInventory,
  saveEventAllocation,
  deleteEventAllocation,
} from '@/lib/services/eventService';
import { formatApiError } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const eventId = searchParams.get('eventId') || undefined;
    const stallId = searchParams.get('stallId') || undefined;
    const managerEmail = searchParams.get('managerEmail') || undefined;
    const userEmail = searchParams.get('userEmail') || managerEmail || undefined;
    const userRole = searchParams.get('userRole') || undefined;

    const allocations = await getAllocatedInventory(eventId, userEmail, userRole, stallId);
    return NextResponse.json({ success: true, dbConnected: true, allocations });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch event allocations.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body || !body.eventId || !body.sku) {
      return NextResponse.json({ success: false, error: 'eventId and sku are required' }, { status: 400 });
    }
    const allocation = await saveEventAllocation(body);
    return NextResponse.json({ success: true, dbConnected: true, allocation }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to save event allocation.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'Allocation ID is required' }, { status: 400 });
    }
    const success = await deleteEventAllocation(id);
    if (!success) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Allocation not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete event allocation.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
