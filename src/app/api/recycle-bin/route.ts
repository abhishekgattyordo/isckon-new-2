import { NextRequest, NextResponse } from 'next/server';
import {
  getAllRecycleBinItems,
  restoreRecycleItemService,
  permanentDeleteRecycleItemService,
  emptyRecycleBinService,
} from '@/lib/services/recycleBinService';
import { RecycleItemType } from '@/types';
import { formatApiError } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const filterType = searchParams.get('type') as RecycleItemType | null;

    let items = await getAllRecycleBinItems();
    if (filterType) {
      items = items.filter(i => i.type === filterType);
    }

    return NextResponse.json({ success: true, dbConnected: true, items, count: items.length });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch recycle bin items.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, type, id } = body;

    if (action === 'restore') {
      if (!type || !id) {
        return NextResponse.json({ success: false, error: 'type and id are required to restore' }, { status: 400 });
      }
      const success = await restoreRecycleItemService(type, id);
      if (!success) {
        return NextResponse.json({ success: false, dbConnected: true, error: 'Item not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, dbConnected: true, message: 'Item restored successfully' });
    }

    if (action === 'empty') {
      const result = await emptyRecycleBinService(type);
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
    const { searchParams } = new URL(req.url);
    let type = searchParams.get('type') as RecycleItemType | null;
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

    if (!id || !type) {
      return NextResponse.json({ success: false, error: 'type and id are required' }, { status: 400 });
    }

    const success = await permanentDeleteRecycleItemService(type, id);
    if (!success) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Item not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, dbConnected: true, message: 'Item permanently deleted' });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to permanently delete recycle bin item.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
