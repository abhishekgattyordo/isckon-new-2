import { NextRequest, NextResponse } from 'next/server';
import { requireDatabase, formatApiError } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const sku = url.searchParams.get('sku') || undefined;
    const db = requireDatabase();

    const dbRecords = await db.barcodeRecord.findMany({
      where: sku ? { sku: { equals: sku, mode: 'insensitive' } } : undefined,
      orderBy: { generatedAt: 'desc' },
    });

    return NextResponse.json(
      {
        success: true,
        barcodes: dbRecords,
        dbConnected: true,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to fetch barcode records.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const records = Array.isArray(body) ? body : [body];
    const db = requireDatabase();
    const created: any[] = [];

    for (const r of records) {
      if (!r?.sku || !r?.barcodeValue) continue;

      const recordItem = {
        id: r.id || `bar-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        sku: String(r.sku).trim(),
        productName: String(r.productName || r.name || 'Product Item').trim(),
        barcodeValue: String(r.barcodeValue).trim(),
        batchNo: r.batchNo ? String(r.batchNo) : null,
        format: r.format || 'code128',
        template: r.template || 'retail_tag_1x2',
        generatedAt: r.generatedAt || new Date().toISOString(),
        printCount: Number(r.printCount) || 1,
        batchId: r.batchId ? String(r.batchId) : null,
        purchaseCost: r.purchaseCost !== undefined && r.purchaseCost !== null ? Number(r.purchaseCost) : null,
        sellingPrice: r.sellingPrice !== undefined && r.sellingPrice !== null ? Number(r.sellingPrice) : null,
      };

      const upserted = await db.$transaction(async tx => {
        const saved = await tx.barcodeRecord.upsert({
          where: { id: recordItem.id },
          update: {
            productName: recordItem.productName,
            barcodeValue: recordItem.barcodeValue,
            batchNo: recordItem.batchNo,
            printCount: recordItem.printCount,
            purchaseCost: recordItem.purchaseCost,
            sellingPrice: recordItem.sellingPrice,
          },
          create: recordItem,
        });

        const existingProd = await tx.product.findUnique({
          where: { sku: recordItem.sku },
        });
        if (existingProd && (!existingProd.barcode || existingProd.barcode === existingProd.sku)) {
          await tx.product.update({
            where: { sku: recordItem.sku },
            data: { barcode: recordItem.barcodeValue },
          });
        }

        return saved;
      });

      created.push(upserted);
    }

    return NextResponse.json(
      { success: true, count: created.length, barcodes: created, dbConnected: true },
      { status: 201 }
    );
  } catch (error) {
    const formatted = formatApiError(error, 'Failed to save barcode records.');
    return NextResponse.json(formatted.body, { status: formatted.status });
  }
}
