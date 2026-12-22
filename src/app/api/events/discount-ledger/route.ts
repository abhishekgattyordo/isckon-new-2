import { NextRequest, NextResponse } from 'next/server';
import { getDiscountLedgerEntries, recordDiscountLedgerEntry } from '@/lib/services/discountLedgerService';
import { formatApiError } from '@/lib/prisma';
import { getSessionFromRequest, isBranchAdminRole, isSameOriginRequest } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }
    const entries = await getDiscountLedgerEntries({
      userId: session.userId,
      email: session.email,
      role: session.role,
    });
    return NextResponse.json({ success: true, dbConnected: true, entries });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch discount ledger entries.');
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
        { success: false, error: 'Forbidden: Only administrators can record discount ledger entries.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const entry = await recordDiscountLedgerEntry(body);
    return NextResponse.json({ success: true, dbConnected: true, entry }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to record discount ledger entry.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
