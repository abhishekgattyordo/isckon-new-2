import { NextRequest, NextResponse } from 'next/server';
import {
  getAllRecycleBinItems,
  restoreRecycleItemService,
  permanentDeleteRecycleItemService,
  emptyRecycleBinService,
} from '@/lib/services/recycleBinService';
import { RecycleItemType } from '@/types';
import { formatApiError } from '@/lib/prisma';
import { isSameOriginRequest, getSessionFromRequest } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

const VALID_RECYCLE_TYPES = new Set<RecycleItemType>([
  'warehouse',
  'product',
  'supplier',
  'category',
  'branch',
  'sales_tag',
  'user',
  'event',
  'inward',
  'order',
]);

function isValidRecycleType(value: unknown): value is RecycleItemType {
  return typeof value === 'string' && VALID_RECYCLE_TYPES.has(value as RecycleItemType);
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const filterType = searchParams.get('type');
    const branchId = searchParams.get('branchId') || req.headers.get('x-branch-id') || undefined;
    const session = getSessionFromRequest(req);

    if (filterType && !isValidRecycleType(filterType)) {
      return NextResponse.json({ success: false, error: 'Invalid recycle bin entity type' }, { status: 400 });
    }

    let items = await getAllRecycleBinItems(branchId, session ? { userId: session.userId, email: session.email, role: session.role } : undefined);
    if (filterType) {
      items = items.filter(i => i.type === filterType);
    }

    return NextResponse.json(
      { success: true, dbConnected: true, items, count: items.length },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch recycle bin items.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }

    const body = await req.json();
    const { action, type, id } = body || {};

    if (action === 'restore') {
      if (!isValidRecycleType(type) || !id) {
        return NextResponse.json(
          { success: false, error: 'Valid entity type and id are required to restore' },
          { status: 400 }
        );
      }
      const success = await restoreRecycleItemService(type, String(id));
      if (!success) {
        return NextResponse.json({ success: false, dbConnected: true, error: 'Item not found in Recycle Bin' }, { status: 404 });
      }
      return NextResponse.json({ success: true, dbConnected: true, message: 'Item restored successfully' });
    }

    if (action === 'empty') {
      if (type !== undefined && type !== null && type !== '' && !isValidRecycleType(type)) {
        return NextResponse.json({ success: false, error: 'Invalid entity type for empty action' }, { status: 400 });
      }
      const result = await emptyRecycleBinService(type || undefined);
      return NextResponse.json({ success: true, dbConnected: true, deletedCount: result.count });
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    const formatted = formatApiError(error, 'Recycle bin operation failed.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    let type = searchParams.get('type');
    let id = searchParams.get('id');

    if (!id || !type) {
      try {
        const body = await req.json();
        type = type || body.type;
        id = id || body.id;
      } catch {
        // ignore
      }
    }

    if (!id || !isValidRecycleType(type)) {
      return NextResponse.json({ success: false, error: 'Valid type and id are required' }, { status: 400 });
    }

    const success = await permanentDeleteRecycleItemService(type, String(id));
    if (!success) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Item not found in Recycle Bin' }, { status: 404 });
    }
    return NextResponse.json({ success: true, dbConnected: true, message: 'Item permanently deleted' });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to permanently delete recycle bin item.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
