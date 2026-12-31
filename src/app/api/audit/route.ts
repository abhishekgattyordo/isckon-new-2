import { NextRequest, NextResponse } from 'next/server';
import { getAuditLogs, createAuditLog, getStockMovements, createStockMovement } from '@/lib/services/auditService';
import { formatApiError } from '@/lib/prisma';
import { getSessionFromRequest, isSameOriginRequest } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const url = new URL(req.url);
    const branchId = url.searchParams.get('branchId') || req.headers.get('x-branch-id') || undefined;
    const [logs, movements] = await Promise.all([
      getAuditLogs(branchId),
      getStockMovements(branchId),
    ]);
    return NextResponse.json({
      success: true,
      dbConnected: true,
      logs: logs || [],
      movements: movements || [],
    });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch audit logs and stock movements.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }
    const body = await req.json();

    if (body.isMovement || body.type === 'movement') {
      const { isMovement, movementType, type, ...data } = body;
      const finalType = movementType || (type && type !== 'movement' ? type : 'stock_adjustment');
      const movement = await createStockMovement({ ...data, type: finalType });
      return NextResponse.json({ success: true, dbConnected: true, movement }, { status: 201 });
    }

    const { type, ...data } = body;
    const log = await createAuditLog(data);
    return NextResponse.json({ success: true, dbConnected: true, log }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to create audit or stock movement record.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
