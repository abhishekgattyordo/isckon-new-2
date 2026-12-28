import { NextRequest, NextResponse } from 'next/server';
import {
  getEvents,
  createEvent,
  updateEventService,
  softDeleteEventService,
  permanentDeleteEventService,
  restoreEventService,
  getEventAllocations,
  saveEventAllocation,
  getEventTransactions,
  createEventTransaction,
  EventActor,
} from '@/lib/services/eventService';
import { formatApiError } from '@/lib/prisma';
import {
  getSessionFromRequest,
  isBranchAdminRole,
  isSuperAdminRole,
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

    const actor: EventActor = {
      userId: session.userId,
      email: session.email,
      role: session.role,
    };

    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type');
    const eventId = searchParams.get('eventId') || undefined;

    if (type === 'allocations') {
      const allocations = await getEventAllocations(eventId, actor);
      return NextResponse.json({ success: true, dbConnected: true, allocations });
    }

    if (type === 'transactions') {
      const transactions = await getEventTransactions(eventId, actor);
      return NextResponse.json({ success: true, dbConnected: true, transactions });
    }

    const includeDeleted = searchParams.get('includeDeleted') === 'true';
    const requestedBranchId = searchParams.get('branchId') || req.headers.get('x-branch-id') || undefined;
    const branchId = isSuperAdminRole(session.role)
      ? requestedBranchId
      : (session.branchId || requestedBranchId);
    const events = await getEvents(includeDeleted, branchId, actor);
    return NextResponse.json({ success: true, events: events || [], dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch events.');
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

    const actor: EventActor = {
      userId: session.userId,
      email: session.email,
      role: session.role,
    };

    const body = await req.json();

    if (body.type === 'transaction') {
      const transaction = await createEventTransaction(body.data || body, actor);
      return NextResponse.json({ success: true, dbConnected: true, transaction }, { status: 201 });
    }

    if (!isBranchAdminRole(session.role)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Only administrators can manage events or allocations.' },
        { status: 403 }
      );
    }

    if (body.action === 'restore' && body.id) {
      const success = await restoreEventService(body.id);
      if (!success) {
        return NextResponse.json({ success: false, dbConnected: true, error: 'Event not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, dbConnected: true });
    }

    if (body.type === 'allocation') {
      const allocation = await saveEventAllocation(body.data || body);
      return NextResponse.json({ success: true, dbConnected: true, allocation }, { status: 201 });
    }

    const event = await createEvent(body);
    return NextResponse.json({ success: true, dbConnected: true, event }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to save event.');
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
    if (!isBranchAdminRole(session.role)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Only administrators can update event details.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const id = body.id;
    const updates = body.updates || body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Event ID is required for update' }, { status: 400 });
    }

    const event = await updateEventService(id, updates);
    if (!event) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Event not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, dbConnected: true, event });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to update event.');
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
        { success: false, error: 'Forbidden: Only administrators can delete sales events.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const permanent = searchParams.get('permanent') === 'true';
    const deletedBy = resolveDeletedByActor(req, searchParams.get('deletedBy'));

    if (!id) {
      return NextResponse.json({ success: false, error: 'Event ID is required' }, { status: 400 });
    }

    const success = permanent
      ? await permanentDeleteEventService(id)
      : await softDeleteEventService(id, deletedBy);

    if (!success) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Event not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, isPermanent: permanent, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete event.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
