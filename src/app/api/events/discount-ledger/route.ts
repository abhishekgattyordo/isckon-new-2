import { NextRequest, NextResponse } from 'next/server';
import { getDiscountLedgerEntries, recordDiscountLedgerEntry } from '@/lib/services/discountLedgerService';
import { formatApiError } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const entries = await getDiscountLedgerEntries();
    return NextResponse.json({ success: true, dbConnected: true, entries });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch discount ledger entries.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const entry = await recordDiscountLedgerEntry(body);
    return NextResponse.json({ success: true, dbConnected: true, entry }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to record discount ledger entry.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
