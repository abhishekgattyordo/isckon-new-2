import { NextRequest, NextResponse } from 'next/server';
import {
  getProducts,
  createProduct,
  updateProductService,
  softDeleteProductService,
  permanentDeleteProductService,
  restoreProductService,
} from '@/lib/services/productService';
import { formatApiError } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const includeDeleted = url.searchParams.get('includeDeleted') === 'true';
    const branchId = url.searchParams.get('branchId') || req.headers.get('x-branch-id') || undefined;
    const search = url.searchParams.get('search') || undefined;
    const page = parseInt(url.searchParams.get('page') || '1', 10);
    const limit = url.searchParams.get('limit') ? parseInt(url.searchParams.get('limit')!, 10) : 500;
    const userEmail = url.searchParams.get('userEmail') || req.headers.get('x-user-email') || undefined;
    const stallId = url.searchParams.get('stallId') || undefined;
    const eventId = url.searchParams.get('eventId') || undefined;

    const result = await getProducts({ includeDeleted, branchId, search, page, limit, userEmail, stallId, eventId });
    return NextResponse.json(
      {
        success: true,
        products: result.products || [],
        totalCount: result.totalCount || 0,
        page: result.page || 1,
        limit: result.limit || limit,
        totalPages: result.totalPages || 1,
        dbConnected: true,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch products.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (body.action === 'restore' && body.id) {
      const success = await restoreProductService(body.id);
      if (!success) {
        return NextResponse.json({ success: false, dbConnected: true, error: 'Product not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, dbConnected: true });
    }
    const product = await createProduct(body);
    return NextResponse.json({ success: true, product, dbConnected: true }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to create product.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { id, updates } = await req.json();
    if (!id) {
      return NextResponse.json({ success: false, error: 'Product ID is required' }, { status: 400 });
    }
    const product = await updateProductService(id, updates || {});
    if (!product) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Product not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, product, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to update product.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get('id');
    const permanent = url.searchParams.get('permanent') === 'true';
    const deletedBy = url.searchParams.get('deletedBy') || 'Staff User';

    if (!id) {
      return NextResponse.json({ success: false, error: 'Product ID is required' }, { status: 400 });
    }

    const success = permanent
      ? await permanentDeleteProductService(id)
      : await softDeleteProductService(id, deletedBy);

    if (!success) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Product not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, isPermanent: permanent, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete product.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
