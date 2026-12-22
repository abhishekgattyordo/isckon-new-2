import { NextRequest, NextResponse } from 'next/server';
import {
  getEventById,
  updateEventService,
  softDeleteEventService,
  permanentDeleteEventService,
  EventActor,
} from '@/lib/services/eventService';
import { formatApiError } from '@/lib/prisma';
import {
  getSessionFromRequest,
  isBranchAdminRole,
  isSameOriginRequest,
  resolveDeletedByActor,
} from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ success: false, error: 'Event ID is required.' }, { status: 400 });
    }

    const actor: EventActor = {
      userId: session.userId,
      email: session.email,
      role: session.role,
    };

    const event = await getEventById(id, actor);
    if (!event) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Event not found.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, event, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch event details.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id } = await context.params;
    const body = await req.json();
    const updates = body?.updates || body || {};

    const event = await updateEventService(id, updates);
    if (!event) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Event not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, event, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to update event.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id } = await context.params;
    const { searchParams } = new URL(req.url);
    const permanent = searchParams.get('permanent') === 'true';
    const deletedBy = resolveDeletedByActor(req, searchParams.get('deletedBy'));

    const success = permanent
      ? await permanentDeleteEventService(id)
      : await softDeleteEventService(id, deletedBy);

    if (!success) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Event not found.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, isPermanent: permanent, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete event.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
