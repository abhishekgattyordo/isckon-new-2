import { NextRequest, NextResponse } from 'next/server';
import { getBranches, createBranch, updateBranch, deleteBranch } from '@/lib/services/branchService';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const branches = await getBranches();
    return NextResponse.json(
      { success: true, branches, dbConnected: Boolean(process.env.DATABASE_URL) },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate'
        }
      }
    );
  } catch (error: any) {
    console.error('Failed to get branches:', error);
    return NextResponse.json({ success: false, error: error?.message || 'Failed to fetch branches' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const data = await req.json();
    if (!data?.name?.trim() || !data?.code?.trim() || !data?.city?.trim()) {
      return NextResponse.json(
        { success: false, error: 'Branch Name, Code, and City are required' },
        { status: 400 }
      );
    }
    const branch = await createBranch(data);
    return NextResponse.json({ success: true, branch }, { status: 201 });
  } catch (error: any) {
    console.error('Failed to create branch:', error);
    const status = error?.status || (error?.code === 'P2002' ? 409 : 500);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to create branch' },
      { status }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const data = await req.json();
    if (!data?.id) {
      return NextResponse.json({ success: false, error: 'Branch ID is required' }, { status: 400 });
    }
    const branch = await updateBranch(data.id, data);
    if (!branch) {
      return NextResponse.json({ success: false, error: 'Branch not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, branch });
  } catch (error: any) {
    console.error('Failed to update branch:', error);
    const status = error?.status || (error?.code === 'P2002' ? 409 : 500);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to update branch' },
      { status }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'Branch ID is required' }, { status: 400 });
    }
    const deleted = await deleteBranch(id);
    if (!deleted) {
      return NextResponse.json({ success: false, error: 'Branch not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Failed to delete branch:', error);
    const status = error?.status || 500;
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to delete branch' },
      { status }
    );
  }
}
