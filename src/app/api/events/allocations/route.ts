import { NextRequest, NextResponse } from 'next/server';
import {
  getAllocatedInventory,
  saveEventAllocation,
  deleteEventAllocation,
  EventActor,
} from '@/lib/services/eventService';
import { formatApiError } from '@/lib/prisma';
import {
  getSessionFromRequest,
  isBranchAdminRole,
  isSameOriginRequest,
} from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const eventId = searchParams.get('eventId') || undefined;
    const stallId = searchParams.get('stallId') || undefined;

    const actor: EventActor = {
      userId: session.userId,
      email: session.email,
      role: session.role,
    };

    const allocations = await getAllocatedInventory(eventId, actor, undefined, stallId);
    return NextResponse.json({ success: true, dbConnected: true, allocations });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch event allocations.');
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
    if (!isBranchAdminRole(session.role)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Only administrators can allocate or modify stall stock.' },
        { status: 403 }
      );
    }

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
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }
    if (!isBranchAdminRole(session.role)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Only administrators can remove stall allocations.' },
        { status: 403 }
      );
    }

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
