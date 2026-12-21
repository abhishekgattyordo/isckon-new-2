import { NextRequest, NextResponse } from 'next/server';
import {
  getUsers,
  createUser,
  updateUserService,
  softDeleteUserService,
  permanentDeleteUserService,
  restoreUserService
} from '@/lib/services/userService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const includeDeleted = searchParams.get('includeDeleted') === 'true';
    // Only filter by branch when explicitly requested via ?branchId=... query param
    // Do NOT filter by implicit x-branch-id header so Staff & RBAC always sees all registered accounts
    const branchId = searchParams.get('branchId') || undefined;
    const users = await getUsers(includeDeleted, branchId);
    const dbConnected = Boolean(process.env.DATABASE_URL);
    return NextResponse.json(
      { success: true, users, dbConnected },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate'
        }
      }
    );
  } catch (error: any) {
    console.error('Failed to get users:', error);
    return NextResponse.json(
      { success: false, users: [], error: error?.message || 'Failed to fetch users' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (body.action === 'restore' && body.id) {
      const success = await restoreUserService(body.id);
      if (!success) {
        return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true });
    }
    if (!body?.name?.trim() || !body?.email?.trim()) {
      return NextResponse.json({ success: false, error: 'Name and email are required' }, { status: 400 });
    }
    const newUser = await createUser(body);
    return NextResponse.json({ success: true, user: newUser }, { status: 201 });
  } catch (error: any) {
    console.error('Failed to create user:', error);
    const status = error?.status || (error?.code === 'P2002' ? 409 : 500);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to create user' },
      { status }
    );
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
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, user: updated });
  } catch (error: any) {
    console.error('Failed to update user:', error);
    const status = error?.status || (error?.code === 'P2002' ? 409 : 500);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to update user' },
      { status }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const permanent = searchParams.get('permanent') === 'true';
    const deletedBy = searchParams.get('deletedBy') || 'Staff User';

    if (!id) {
      return NextResponse.json({ success: false, error: 'User ID is required' }, { status: 400 });
    }

    const success = permanent
      ? await permanentDeleteUserService(id)
      : await softDeleteUserService(id, deletedBy);

    if (!success) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, isPermanent: permanent });
  } catch (error: any) {
    console.error('Failed to delete user:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to delete user' },
      { status: 500 }
    );
  }
}
