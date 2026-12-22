import { NextRequest, NextResponse } from 'next/server';
import {
  getInwardNotes,
  createInwardNote,
  updateInwardNoteService,
  softDeleteInwardNoteService,
  permanentDeleteInwardNoteService,
  restoreInwardNoteService,
} from '@/lib/services/inwardService';
import { formatApiError } from '@/lib/prisma';
import { isSameOriginRequest, resolveDeletedByActor } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const includeDeleted = searchParams.get('includeDeleted') === 'true';
    const branchId = searchParams.get('branchId') || req.headers.get('x-branch-id') || undefined;
    const inwardNotes = await getInwardNotes(includeDeleted, branchId);
    return NextResponse.json({ success: true, inwardNotes: inwardNotes || [], dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch inward notes.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (body.action === 'restore' && body.id) {
      const success = await restoreInwardNoteService(body.id);
      if (!success) {
        return NextResponse.json({ success: false, dbConnected: true, error: 'Inward note not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, dbConnected: true });
    }
    const inwardNote = await createInwardNote(body);
    return NextResponse.json({ success: true, inwardNote, dbConnected: true }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to create inward note.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body.id) {
      return NextResponse.json({ success: false, error: 'Inward Note ID is required' }, { status: 400 });
    }
    const inwardNote = await updateInwardNoteService(body.id, body);
    if (!inwardNote) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Inward note not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, inwardNote, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to update inward note.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const permanent = searchParams.get('permanent') === 'true';
    const deletedBy = resolveDeletedByActor(req, searchParams.get('deletedBy'));

    if (!id) {
      return NextResponse.json({ success: false, error: 'Inward Note ID is required' }, { status: 400 });
    }

    const success = permanent
      ? await permanentDeleteInwardNoteService(id)
      : await softDeleteInwardNoteService(id, deletedBy);

    if (!success) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Inward note not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, isPermanent: permanent, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete inward note.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
