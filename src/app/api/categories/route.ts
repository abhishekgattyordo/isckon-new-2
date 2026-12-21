import { NextRequest, NextResponse } from 'next/server';
import { getCategories, createCategory } from '@/lib/services/categoryService';
import { formatApiError } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const categories = await getCategories();
    return NextResponse.json({
      success: true,
      dbConnected: true,
      categories: categories || [],
    });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch categories.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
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
