import { NextRequest, NextResponse } from 'next/server';
import { getEventTransactions, createEventTransaction, EventActor } from '@/lib/services/eventService';
import { formatApiError } from '@/lib/prisma';
import { getSessionFromRequest, isSameOriginRequest } from '@/lib/serverAuth';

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
    const eventId = searchParams.get('eventId') || undefined;
    const transactions = await getEventTransactions(eventId, actor);
    return NextResponse.json({ success: true, dbConnected: true, transactions });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch event transactions.');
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
    if (!body || !body.eventId || !body.orderNumber) {
      return NextResponse.json({ success: false, error: 'eventId and orderNumber are required' }, { status: 400 });
    }
    const transaction = await createEventTransaction(body, actor);
    return NextResponse.json({ success: true, dbConnected: true, transaction }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to create event transaction.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
