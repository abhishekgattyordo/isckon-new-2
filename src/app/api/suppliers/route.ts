import { NextRequest, NextResponse } from 'next/server';
import {
  getSuppliers,
  createSupplierService,
  updateSupplierService,
  deleteSupplierService,
} from '@/lib/services/supplierService';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { suppliers, dbConnected } = await getSuppliers();
    return NextResponse.json(
      { success: true, suppliers, dbConnected },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, suppliers: [], error: error?.message || 'Failed to fetch suppliers' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    if (!body?.name || !String(body.name).trim()) {
      return NextResponse.json(
        { success: false, error: 'Supplier name is required' },
        { status: 400 }
      );
    }
    const supplier = await createSupplierService(body);
    return NextResponse.json({ success: true, supplier }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to create supplier' },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const id = body?.id;
    const updates = body?.updates || body;
    if (!id) {
      return NextResponse.json({ success: false, error: 'Supplier ID is required' }, { status: 400 });
    }
    const supplier = await updateSupplierService(id, updates);
    if (!supplier) {
      return NextResponse.json({ success: false, error: 'Supplier not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, supplier });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to update supplier' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'Supplier ID is required' }, { status: 400 });
    }
    const success = await deleteSupplierService(id);
    if (!success) {
      return NextResponse.json({ success: false, error: 'Supplier not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to delete supplier' },
      { status: 500 }
    );
  }
}
