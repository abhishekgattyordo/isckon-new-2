import { NextRequest, NextResponse } from 'next/server';
import { getBranches, createBranch, updateBranch, deleteBranch } from '@/lib/services/branchService';
import { formatApiError } from '@/lib/prisma';
import { isSameOriginRequest, resolveDeletedByActor, getSessionFromRequest, isSuperAdminRole } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const branches = await getBranches();
    return NextResponse.json(
      { success: true, branches, dbConnected: true },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch branches.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session || !isSuperAdminRole(session.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized: Only Super Administrators can create branch records.' }, { status: 403 });
    }
    const data = await req.json();
    if (!data?.name?.trim() || !data?.code?.trim() || !data?.city?.trim()) {
      return NextResponse.json(
        { success: false, error: 'Branch Name, Code, and City are required' },
        { status: 400 }
      );
    }
    const branch = await createBranch(data);
    return NextResponse.json({ success: true, branch, dbConnected: true }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to create branch.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session || !isSuperAdminRole(session.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized: Only Super Administrators can update branch records.' }, { status: 403 });
    }
    const data = await req.json();
    if (!data?.id) {
      return NextResponse.json({ success: false, error: 'Branch ID is required' }, { status: 400 });
    }
    const branch = await updateBranch(data.id, data);
    if (!branch) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Branch not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, branch, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to update branch.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }
    const session = getSessionFromRequest(req);
    if (!session || !isSuperAdminRole(session.role)) {
      return NextResponse.json({ success: false, error: 'Unauthorized: Only Super Administrators can delete branch records.' }, { status: 403 });
    }
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const deletedBy = resolveDeletedByActor(req, searchParams.get('deletedBy'));
    if (!id) {
      return NextResponse.json({ success: false, error: 'Branch ID is required' }, { status: 400 });
    }
    const deleted = await deleteBranch(id, deletedBy);
    if (!deleted) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Branch not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, dbConnected: true, movedToRecycleBin: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete branch.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
