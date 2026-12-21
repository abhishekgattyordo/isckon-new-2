import { NextRequest, NextResponse } from 'next/server';
import { requireDatabase, formatApiError } from '@/lib/prisma';
import { Product } from '@/types';

export const dynamic = 'force-dynamic';

function mapDbProduct(p: any): Product {
  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    category: p.category,
    price: Number(p.price),
    cost: Number(p.cost),
    stock: p.stock,
    minStock: p.minStock,
    warehouseZone: p.warehouseZone,
    batchNo: p.batchNo || '',
    barcode: p.barcode || '',
    imageUrl: p.imageUrl || '',
    status: p.status as any,
    lastUpdated: p.lastUpdated ? p.lastUpdated.toISOString() : new Date().toISOString(),
    supplier: p.supplier || '',
    rating: Number(p.rating || 5),
    description: p.description || undefined,
    tags: Array.isArray(p.tags) ? p.tags : [],
  };
}

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const rawCode = url.searchParams.get('code');
    const typeParam = url.searchParams.get('type');

    if (!rawCode) {
      return NextResponse.json({ success: false, error: 'Code is required' }, { status: 400 });
    }

    let cleanInput = rawCode.trim();
    if (cleanInput.startsWith('*') && cleanInput.endsWith('*') && cleanInput.length > 2) {
      cleanInput = cleanInput.slice(1, -1).trim();
    }

    const db = requireDatabase();
    const cleanInputDigits = cleanInput.replace(/[^0-9]/g, '');

    // 1. Exact match by Product Barcode
    let dbProduct = await db.product.findFirst({
      where: {
        isDeleted: false,
        OR: [
          { barcode: cleanInput },
          ...(cleanInputDigits.length >= 6 ? [{ barcode: cleanInputDigits }] : []),
        ],
      },
    });

    if (dbProduct) {
      return NextResponse.json({
        success: true,
        type: 'product',
        product: mapDbProduct(dbProduct),
        dbConnected: true,
      });
    }

    // 2. Match by Product SKU (case-insensitive)
    dbProduct = await db.product.findFirst({
      where: {
        isDeleted: false,
        sku: { equals: cleanInput, mode: 'insensitive' },
      },
    });

    if (dbProduct) {
      return NextResponse.json({
        success: true,
        type: 'product',
        product: mapDbProduct(dbProduct),
        dbConnected: true,
      });
    }

    // 3. Match by BarcodeRecord barcode_value
    const barcodeRecord = await db.barcodeRecord.findFirst({
      where: {
        OR: [
          { barcodeValue: { equals: cleanInput, mode: 'insensitive' } },
          ...(cleanInputDigits.length >= 6 ? [{ barcodeValue: cleanInputDigits }] : []),
        ],
      },
    });

    if (barcodeRecord) {
      dbProduct = await db.product.findFirst({
        where: {
          isDeleted: false,
          OR: [
            { sku: { equals: barcodeRecord.sku, mode: 'insensitive' } },
            { sku: { contains: barcodeRecord.sku, mode: 'insensitive' } },
          ],
        },
      });

      if (dbProduct) {
        return NextResponse.json({
          success: true,
          type: 'product',
          product: mapDbProduct(dbProduct),
          dbConnected: true,
        });
      }
    }

    // 4. Match by POS Order Number (Invoice)
    if (typeParam !== 'product') {
      const dbOrder = await db.pOSOrder.findFirst({
        where: {
          OR: [
            { orderNumber: { equals: cleanInput, mode: 'insensitive' } },
            { id: { equals: cleanInput, mode: 'insensitive' } },
          ],
        },
        include: { items: true },
      });

      if (dbOrder) {
        const mappedOrder = {
          ...dbOrder,
          paymentMethod: dbOrder.paymentMethod as any,
          items: dbOrder.items.map(i => ({
            product: {
              id: i.productId,
              sku: i.productSku,
              name: i.productName,
              category: i.productCategory,
              price: i.productPrice,
              cost: 0,
              stock: 0,
              minStock: 0,
              warehouseZone: '',
              batchNo: '',
              barcode: '',
              imageUrl: '',
              status: 'in_stock' as any,
              lastUpdated: '',
              supplier: '',
              rating: 5,
            },
            quantity: i.quantity,
            discountPercent: i.discountPercent,
            customNote: i.customNote || undefined,
          })),
        };
        return NextResponse.json({
          success: true,
          type: 'order',
          order: mappedOrder,
          dbConnected: true,
        });
      }
    }

    return NextResponse.json(
      { success: false, error: 'Product or invoice not found', dbConnected: true },
      { status: 404 }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Product lookup failed.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
