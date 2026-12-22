import { NextRequest, NextResponse } from 'next/server';
import { getCategories, createCategory, deleteCategoryService } from '@/lib/services/categoryService';
import { formatApiError } from '@/lib/prisma';
import { isSameOriginRequest, resolveDeletedByActor } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const categories = await getCategories();
    return NextResponse.json(
      {
        success: true,
        dbConnected: true,
        categories: categories || [],
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch categories.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }

    const body = await req.json();
    if (!body || !body.name) {
      return NextResponse.json(
        { success: false, error: 'Category name is required' },
        { status: 400 }
      );
    }

    const category = await createCategory(body);
    return NextResponse.json(
      { success: true, dbConnected: true, category },
      { status: 201 }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to create category.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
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
        // ignore
      }
    }

    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Category ID is required' },
        { status: 400 }
      );
    }

    const deletedBy = resolveDeletedByActor(req, deletedByParam);
    const deleted = await deleteCategoryService(id, deletedBy);
    if (!deleted) {
      return NextResponse.json(
        { success: false, dbConnected: true, error: 'Category not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, dbConnected: true, movedToRecycleBin: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete category.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
