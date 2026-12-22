import { NextRequest, NextResponse } from 'next/server';
import {
  getSuppliers,
  createSupplierService,
  updateSupplierService,
  deleteSupplierService,
} from '@/lib/services/supplierService';
import { formatApiError } from '@/lib/prisma';
import { isSameOriginRequest, resolveDeletedByActor } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { suppliers, dbConnected } = await getSuppliers();
    return NextResponse.json(
      { success: true, suppliers, dbConnected },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch suppliers.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body?.name || !String(body.name).trim()) {
      return NextResponse.json(
        { success: false, error: 'Supplier name is required' },
        { status: 400 }
      );
    }
    const supplier = await createSupplierService(body);
    return NextResponse.json({ success: true, supplier, dbConnected: true }, { status: 201 });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to create supplier.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const id = body?.id;
    const updates = body?.updates || body;
    if (!id) {
      return NextResponse.json({ success: false, error: 'Supplier ID is required' }, { status: 400 });
    }
    const supplier = await updateSupplierService(id, updates);
    if (!supplier) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Supplier not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, supplier, dbConnected: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to update supplier.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }
    const url = new URL(req.url);
    const id = url.searchParams.get('id');
    const deletedBy = resolveDeletedByActor(req, url.searchParams.get('deletedBy'));
    if (!id) {
      return NextResponse.json({ success: false, error: 'Supplier ID is required' }, { status: 400 });
    }
    const success = await deleteSupplierService(id, deletedBy);
    if (!success) {
      return NextResponse.json({ success: false, dbConnected: true, error: 'Supplier not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, dbConnected: true, movedToRecycleBin: true });
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to delete supplier.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
