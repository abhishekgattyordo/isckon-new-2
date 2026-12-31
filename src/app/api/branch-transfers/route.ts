import { NextRequest, NextResponse } from 'next/server';
import { formatApiError } from '@/lib/prisma';
import { getSessionFromRequest, isSameOriginRequest } from '@/lib/serverAuth';
import {
  resolveTransferActor,
  getNextTransferNumberPreview,
  getSourceBranchBatchesService,
  getBranchTransfersService,
  getBranchTransferByIdService,
  createBranchTransferService,
  transitionBranchTransferService,
} from '@/lib/services/branchTransferService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const actor = await resolveTransferActor(session);
    const url = new URL(req.url);
    const action = url.searchParams.get('action') || '';

    if (action === 'next-number') {
      const transferNumber = await getNextTransferNumberPreview();
      return NextResponse.json({ success: true, transferNumber, dbConnected: true }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (action === 'source-batches') {
      const branchId = url.searchParams.get('branchId') || '';
      const result = await getSourceBranchBatchesService(actor, branchId);
      return NextResponse.json({ success: true, ...result, dbConnected: true }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const id = url.searchParams.get('id');
    if (id) {
      const transfer = await getBranchTransferByIdService(actor, id);
      return NextResponse.json({ success: true, transfer, dbConnected: true }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const search = url.searchParams.get('search') || undefined;
    const sourceBranchId = url.searchParams.get('sourceBranchId') || undefined;
    const destinationBranchId = url.searchParams.get('destinationBranchId') || undefined;
    const branchId = url.searchParams.get('branchId') || req.headers.get('x-branch-id') || undefined;
    const status = url.searchParams.get('status') || undefined;
    const dateFrom = url.searchParams.get('dateFrom') || undefined;
    const dateTo = url.searchParams.get('dateTo') || undefined;
    const page = parseInt(url.searchParams.get('page') || '1', 10);
    const limit = parseInt(url.searchParams.get('limit') || '15', 10);

    const result = await getBranchTransfersService(actor, {
      search,
      sourceBranchId,
      destinationBranchId,
      branchId,
      status,
      dateFrom,
      dateTo,
      page,
      limit,
    });

    return NextResponse.json(
      {
        success: true,
        ...result,
        actorScope: {
          isSuper: actor.isSuper,
          assignedBranchIds: actor.assignedBranchIds,
          assignedBranchAliases: actor.assignedBranchAliases,
        },
        dbConnected: true,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch branch transfers.');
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

    const actor = await resolveTransferActor(session);
    const body = await req.json();

    const transfer = await createBranchTransferService(actor, {
      sourceBranchId: body?.sourceBranchId,
      destinationBranchId: body?.destinationBranchId,
      transferDate: body?.transferDate,
      remarks: body?.remarks,
      items: Array.isArray(body?.items) ? body.items : [],
    });

    return NextResponse.json({ success: true, transfer, dbConnected: true }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to create branch transfer.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const actor = await resolveTransferActor(session);
    const body = await req.json();

    const transfer = await transitionBranchTransferService(actor, {
      id: body?.id,
      action: body?.action,
      reason: body?.reason,
      notes: body?.notes,
      destinationZone: body?.destinationZone,
      receivedItems: Array.isArray(body?.receivedItems) ? body.receivedItems : undefined,
    });

    return NextResponse.json({ success: true, transfer, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to update branch transfer status.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function PUT(req: NextRequest) {
  return PATCH(req);
}
