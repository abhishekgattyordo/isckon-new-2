import { NextRequest, NextResponse } from 'next/server';
import {
  getSalesTags,
  createSalesTag,
  updateSalesTagService,
  deleteSalesTagService,
} from '@/lib/services/salesTagService';
import { formatApiError } from '@/lib/prisma';
import { isSameOriginRequest, resolveDeletedByActor } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const salesTags = await getSalesTags();
    return NextResponse.json(
      { success: true, salesTags, dbConnected: true },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch sales tags.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body?.name || !String(body.name).trim()) {
      return NextResponse.json(
        { success: false, error: 'Sales tag name is required.' },
        { status: 400 }
      );
    }

    const salesTag = await createSalesTag(body);
    return NextResponse.json(
      { success: true, salesTag, dbConnected: true },
      { status: 201 }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to create sales tag.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, ...updates } = body || {};
    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Sales tag ID is required.' },
        { status: 400 }
      );
    }

    const salesTag = await updateSalesTagService(id, updates);
    if (!salesTag) {
      return NextResponse.json(
        { success: false, dbConnected: true, error: 'Sales tag not found.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, salesTag, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to update sales tag.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function PATCH(req: NextRequest) {
  return PUT(req);
}

export async function DELETE(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    let id = searchParams.get('id');
    let deletedByParam = searchParams.get('deletedBy');
    if (!id) {
      try {
        const body = await req.json();
        id = body?.id;
        deletedByParam = deletedByParam || body?.deletedBy;
      } catch {
        // Query param expected
      }
    }

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Sales tag ID is required.' },
        { status: 400 }
      );
    }

    const deletedBy = resolveDeletedByActor(req, deletedByParam);
    const deleted = await deleteSalesTagService(id, deletedBy);
    if (!deleted) {
      return NextResponse.json(
        { success: false, dbConnected: true, error: 'Sales tag not found.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, dbConnected: true, movedToRecycleBin: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete sales tag.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
