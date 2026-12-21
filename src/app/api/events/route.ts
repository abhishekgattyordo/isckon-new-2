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
} from '@/lib/services/eventService';
import { formatApiError } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type');
    const eventId = searchParams.get('eventId') || undefined;

    if (type === 'allocations') {
      const allocations = await getEventAllocations(eventId);
      return NextResponse.json({ success: true, dbConnected: true, allocations });
    }

    if (type === 'transactions') {
      const transactions = await getEventTransactions(eventId);
      return NextResponse.json({ success: true, dbConnected: true, transactions });
    }

    const includeDeleted = searchParams.get('includeDeleted') === 'true';
    const branchId = searchParams.get('branchId') || req.headers.get('x-branch-id') || undefined;
    const events = await getEvents(includeDeleted, branchId);
    return NextResponse.json({ success: true, events: events || [], dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch events.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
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

    if (body.type === 'transaction') {
      const transaction = await createEventTransaction(body.data || body);
      return NextResponse.json({ success: true, dbConnected: true, transaction }, { status: 201 });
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
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const permanent = searchParams.get('permanent') === 'true';
    const deletedBy = searchParams.get('deletedBy') || 'Staff User';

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
