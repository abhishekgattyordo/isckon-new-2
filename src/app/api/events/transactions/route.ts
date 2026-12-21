import { NextRequest, NextResponse } from 'next/server';
import { getEventTransactions, createEventTransaction } from '@/lib/services/eventService';
import { formatApiError } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const eventId = searchParams.get('eventId') || undefined;
    const transactions = await getEventTransactions(eventId);
    return NextResponse.json({ success: true, dbConnected: true, transactions });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch event transactions.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body || !body.eventId || !body.orderNumber) {
      return NextResponse.json({ success: false, error: 'eventId and orderNumber are required' }, { status: 400 });
    }
    const transaction = await createEventTransaction(body);
    return NextResponse.json({ success: true, dbConnected: true, transaction }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to create event transaction.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
