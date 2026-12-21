import { NextRequest, NextResponse } from 'next/server';
import { getDiscountLedgerEntries, recordDiscountLedgerEntry } from '@/lib/services/discountLedgerService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const entries = await getDiscountLedgerEntries().catch(() => []);
    return NextResponse.json({ success: true, entries });
  } catch (error: any) {
    return NextResponse.json({ success: false, entries: [], error: error?.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const entry = await recordDiscountLedgerEntry(body);
    return NextResponse.json({ success: true, entry }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message }, { status: 500 });
  }
}
