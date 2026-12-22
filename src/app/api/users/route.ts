import { NextRequest, NextResponse } from 'next/server';
import {
  getUsers,
  createUser,
  updateUserService,
  softDeleteUserService,
  permanentDeleteUserService,
  restoreUserService,
} from '@/lib/services/userService';
import { formatApiError } from '@/lib/prisma';
import { isSameOriginRequest, resolveDeletedByActor } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const includeDeleted = searchParams.get('includeDeleted') === 'true';
    const branchId = searchParams.get('branchId') || undefined;
    const users = await getUsers(includeDeleted, branchId);
    return NextResponse.json(
      { success: true, users, dbConnected: true },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch users.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (body.action === 'restore' && body.id) {
      const success = await restoreUserService(body.id);
      if (!success) {
        return NextResponse.json({ success: false, dbConnected: true, error: 'User not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, dbConnected: true });
    }
    if (!body?.name?.trim() || !body?.email?.trim()) {
      return NextResponse.json({ success: false, error: 'Name and email are required' }, { status: 400 });
    }
    const newUser = await createUser(body);
    return NextResponse.json({ success: true, user: newUser, dbConnected: true }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to create user.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, ...updates } = body;
    if (!id) {
      return NextResponse.json({ success: false, error: 'User ID is required' }, { status: 400 });
    }
    const updated = await updateUserService(id, updates);
    if (!updated) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'User not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, user: updated, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to update user.');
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
      return NextResponse.json({ success: false, error: 'User ID is required' }, { status: 400 });
    }

    const success = permanent
      ? await permanentDeleteUserService(id)
      : await softDeleteUserService(id, deletedBy);

    if (!success) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'User not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, isPermanent: permanent, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete user.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
