import { requireDatabase, handlePrismaError } from '../prisma';
import { MaterialInwardNote } from '../../types';
import { generateEan13Barcode } from '../barcodeUtils';
import { archiveToRecycleBin, ensureRecycleBinSchema } from './recycleArchive';
import { ensureBatchSchema, isGlobalBranchFilter } from './batchService';
import { ensureProductSchema } from './productService';
import {
  mapPrismaZone,
  ensureLocationColumnsSchema,
  resolveAndValidateWarehouseRackInTx,
} from './zoneService';
import { findZoneForReference } from '../warehouseUtils';

const TX_OPTS = { maxWait: 10000, timeout: 30000 };

function mapInwardNote(n: any, zones?: any[]): MaterialInwardNote {
  let fallbackZone: any;
  if ((!n.warehouseName || !n.warehouseId) && Array.isArray(zones) && zones.length > 0 && n.warehouse) {
    fallbackZone = findZoneForReference(n.warehouse, zones, n.branchId);
  }
  const whId = n.warehouseId || fallbackZone?.id || undefined;
  const whName = n.warehouseName || fallbackZone?.name || undefined;

  return {
    ...n,
    warehouseId: whId,
    warehouseName: whName,
    items: Array.isArray(n.items)
      ? n.items.map((it: any) => ({
          ...it,
          warehouseId: it.warehouseId || whId,
          warehouseName: it.warehouseName || whName,
          rackId: it.rackId || undefined,
          rackName: it.rackName || undefined,
          rackCode: it.rackCode || undefined,
        }))
      : [],
    status: n.status as any,
    branchId: n.branchId || undefined,
    branchName: n.branchName || undefined,
    isDeleted: Boolean(n.isDeleted),
    deletedAt: n.deletedAt ? n.deletedAt.toISOString() : undefined,
    deletedBy: n.deletedBy || undefined,
  } as unknown as MaterialInwardNote;
}

export async function getInwardNotes(includeDeleted = false, branchId?: string): Promise<MaterialInwardNote[]> {
  try {
    const db = requireDatabase();
    await ensureLocationColumnsSchema(db);
    const whereClause: any = includeDeleted ? {} : { isDeleted: false };
    if (!isGlobalBranchFilter(branchId)) {
      whereClause.OR = [
        { branchId },
        { branchId: 'all-branches' },
        { branchId: branchId === 'branch-bangalore' ? 'BLR-05' : branchId === 'BLR-05' ? 'branch-bangalore' : branchId },
        { branchId: branchId === 'branch-mangalore' ? 'IXE-06' : branchId === 'IXE-06' ? 'branch-mangalore' : branchId },
      ];
    }

    const [dbNotes, dbZones] = await Promise.all([
      db.materialInwardNote.findMany({
        where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
        include: { items: true },
        orderBy: { grnNumber: 'desc' },
      }),
      db.warehouseZone.findMany({ orderBy: { code: 'asc' } }),
    ]);

    const allZones = dbZones.map(mapPrismaZone);
    return dbNotes.map(n => mapInwardNote(n, allZones));
  } catch (error) {
    handlePrismaError('getInwardNotes', error);
  }
}

export async function getDeletedInwardNotes(): Promise<MaterialInwardNote[]> {
  try {
    const db = requireDatabase();
    await ensureLocationColumnsSchema(db);
    const [dbNotes, dbZones] = await Promise.all([
      db.materialInwardNote.findMany({
        where: { isDeleted: true },
        include: { items: true },
        orderBy: { deletedAt: 'desc' },
      }),
      db.warehouseZone.findMany({ orderBy: { code: 'asc' } }),
    ]);
    const allZones = dbZones.map(mapPrismaZone);
    return dbNotes.map(n => ({
      ...mapInwardNote(n, allZones),
      isDeleted: true,
      deletedAt: n.deletedAt ? n.deletedAt.toISOString() : new Date().toISOString(),
    }));
  } catch (error) {
    handlePrismaError('getDeletedInwardNotes', error);
  }
}

async function resolveCanonicalWarehouseInTx(
  tx: any,
  warehouseRef?: string | null,
  branchId?: string | null,
  warehouseId?: string | null
): Promise<{ warehouseId?: string; code: string; name?: string; branchId?: string; branchName?: string; racksCount: number }> {
  const res = await resolveAndValidateWarehouseRackInTx(tx, {
    warehouseId,
    warehouseZone: warehouseRef,
    branchId,
    requireRack: false,
  });
  return {
    warehouseId: res.warehouseId,
    code: res.warehouseCode,
    name: res.warehouseName,
    branchId: res.warehouseBranchId,
    branchName: res.warehouseBranchName,
    racksCount: res.racksCount,
  };
}

async function resolveEffectiveBranchInTx(
  tx: any,
  rawBranchId?: string | null,
  rawBranchName?: string | null,
  zoneBranchId?: string | null,
  zoneBranchName?: string | null
): Promise<{ branchId: string; branchName: string }> {
  const explicitId = !isGlobalBranchFilter(rawBranchId) ? (rawBranchId || '').trim() : '';
  const zoneId = !isGlobalBranchFilter(zoneBranchId) ? (zoneBranchId || '').trim() : '';
  const candidateId = explicitId || zoneId;

  if (candidateId) {
    const dbBranch = await tx.branch.findUnique({
      where: { id: candidateId },
      select: { id: true, name: true },
    });
    if (dbBranch) {
      return { branchId: dbBranch.id, branchName: dbBranch.name };
    }
    return {
      branchId: candidateId,
      branchName: (rawBranchName || zoneBranchName || '').trim() || candidateId,
    };
  }

  const firstActiveBranch = await tx.branch.findFirst({
    where: { status: 'active' },
    orderBy: [{ isMain: 'desc' }, { createdAt: 'asc' }],
    select: { id: true, name: true },
  });
  if (firstActiveBranch) {
    return { branchId: firstActiveBranch.id, branchName: firstActiveBranch.name };
  }

  return {
    branchId: '',
    branchName: (rawBranchName || zoneBranchName || '').trim(),
  };
}

async function applyInwardStockSideEffects(
  tx: any,
  note: {
    grnNumber: string;
    vendorName?: string | null;
    receivedBy?: string | null;
    invoiceDate?: string | null;
    warehouse?: string | null;
    warehouseId?: string | null;
    warehouseName?: string | null;
    branchId?: string | null;
    branchName?: string | null;
  },
  items: Array<{
    sku: string;
    name?: string | null;
    category?: string | null;
    unit?: string | null;
    taxRate?: number | null;
    quantity: number;
    unitCost?: number | null;
    sellingPrice?: number | null;
    batchNo?: string | null;
    warehouseId?: string | null;
    warehouseName?: string | null;
    rackId?: string | null;
    rackName?: string | null;
    rackCode?: string | null;
  }>
) {
  const zoneMeta = await resolveCanonicalWarehouseInTx(tx, note.warehouse, note.branchId, note.warehouseId);
  const canonicalZoneCode = zoneMeta.code;
  const { branchId: resolvedBranchId, branchName: resolvedBranchName } = await resolveEffectiveBranchInTx(
    tx,
    note.branchId,
    note.branchName,
    zoneMeta.branchId,
    zoneMeta.branchName
  );

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    const cleanSku = (item.sku || '').trim();
    const qty = Number(item.quantity);
    if (!cleanSku || qty <= 0) continue;

    // Validate item's rack strictly belongs to the note's warehouse
    const itemLoc = await resolveAndValidateWarehouseRackInTx(tx, {
      warehouseId: zoneMeta.warehouseId || item.warehouseId,
      warehouseZone: canonicalZoneCode,
      rackId: item.rackId,
      branchId: resolvedBranchId,
      requireRack: Boolean(zoneMeta.warehouseId && zoneMeta.racksCount > 0),
    });

    const batchNoVal =
      (item.batchNo || '').trim() ||
      `BAT-${note.invoiceDate ? note.invoiceDate.slice(0, 4) : new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
    const unitCostVal = Number(item.unitCost) || 0;
    const sellingPriceVal =
      item.sellingPrice != null && Number(item.sellingPrice) > 0
        ? Number(item.sellingPrice)
        : Number((unitCostVal * 1.5).toFixed(2));
    const barcodeVal = generateEan13Barcode(
      '890',
      `${cleanSku}-${batchNoVal}-${note.grnNumber}-${Math.floor(unitCostVal || 100)}`
    );
    const productTitle = (item.name || '').trim() || cleanSku;
    const productCategory = (item.category || '').trim() || 'General Merchandise';
    const productUnit = (item.unit || '').trim() || 'PCS';
    const taxRateVal = item.taxRate !== undefined && item.taxRate !== null ? Number(item.taxRate) : 5;

    // Case-insensitive lookup (including soft-deleted records so SKU uniqueness is preserved cleanly)
    const prod = await tx.product.findFirst({
      where: { sku: { equals: cleanSku, mode: 'insensitive' } },
      orderBy: [{ isDeleted: 'asc' }, { lastUpdated: 'desc' }],
    });

    let effectiveProdSku = cleanSku;
    let effectiveProdName = productTitle;
    let effectiveProdBranchId = resolvedBranchId || null;
    let effectiveProdBranchName = resolvedBranchName || null;
    let effectiveBarcode = barcodeVal;

    if (prod) {
      effectiveProdSku = prod.sku;
      effectiveProdName = prod.isDeleted && item.name?.trim() ? productTitle : (prod.name || productTitle);

      if (prod.isDeleted) {
        // Reactivate soft-deleted SKU cleanly instead of hitting unique constraint error
        await tx.recycleBin.deleteMany({
          where: { entityType: 'product', entityId: prod.id },
        });
        await tx.product.update({
          where: { id: prod.id },
          data: {
            name: effectiveProdName,
            category: item.category?.trim() || prod.category || productCategory,
            unit: item.unit?.trim() || prod.unit || productUnit,
            stock: qty,
            cost: unitCostVal > 0 ? unitCostVal : prod.cost,
            price: sellingPriceVal > 0 ? sellingPriceVal : prod.price,
            taxRate: item.taxRate !== undefined && item.taxRate !== null ? taxRateVal : prod.taxRate,
            warehouseZone: canonicalZoneCode,
            warehouseId: itemLoc.warehouseId || null,
            warehouseName: itemLoc.warehouseName || null,
            rackId: itemLoc.rackId || null,
            rackName: itemLoc.rackName || null,
            rackCode: itemLoc.rackCode || null,
            batchNo: batchNoVal,
            barcode: (!prod.barcode || prod.barcode.trim() === '' || prod.barcode === prod.sku) ? barcodeVal : prod.barcode,
            supplier: note.vendorName || prod.supplier || '',
            branchId: resolvedBranchId || prod.branchId || null,
            branchName: resolvedBranchName || prod.branchName || null,
            status: qty > (prod.minStock || 5) ? 'in_stock' : 'low_stock',
            isDeleted: false,
            deletedAt: null,
            deletedBy: null,
            lastUpdated: new Date(),
          },
        });
        effectiveBarcode = (!prod.barcode || prod.barcode.trim() === '' || prod.barcode === prod.sku) ? barcodeVal : prod.barcode;
      } else {
        const newStock = Math.max(0, prod.stock) + qty;
        const productUpdates: any = {
          stock: newStock,
          cost: unitCostVal > 0 ? unitCostVal : prod.cost,
          price: item.sellingPrice != null && Number(item.sellingPrice) > 0 ? Number(item.sellingPrice) : prod.price,
          batchNo: batchNoVal,
          status: newStock === 0 ? 'out_of_stock' : newStock > (prod.minStock || 5) ? 'in_stock' : 'low_stock',
          lastUpdated: new Date(),
        };
        if (prod.stock <= 0 || !prod.warehouseZone || prod.warehouseZone.trim() === '') {
          productUpdates.warehouseZone = canonicalZoneCode;
          productUpdates.warehouseId = itemLoc.warehouseId || null;
          productUpdates.warehouseName = itemLoc.warehouseName || null;
          if (itemLoc.rackId) {
            productUpdates.rackId = itemLoc.rackId;
            productUpdates.rackName = itemLoc.rackName || null;
            productUpdates.rackCode = itemLoc.rackCode || null;
          }
        } else {
          if (!prod.warehouseId && itemLoc.warehouseId) {
            productUpdates.warehouseId = itemLoc.warehouseId;
            productUpdates.warehouseName = itemLoc.warehouseName || null;
          }
          if (!prod.rackId && itemLoc.rackId) {
            productUpdates.rackId = itemLoc.rackId;
            productUpdates.rackName = itemLoc.rackName || null;
            productUpdates.rackCode = itemLoc.rackCode || null;
          }
        }
        if (!prod.branchId && resolvedBranchId) {
          productUpdates.branchId = resolvedBranchId;
          productUpdates.branchName = resolvedBranchName;
        }
        if (!prod.barcode || prod.barcode.trim() === '' || prod.barcode === prod.sku) {
          productUpdates.barcode = barcodeVal;
        } else {
          effectiveBarcode = prod.barcode;
        }
        if (item.taxRate !== undefined && item.taxRate !== null) {
          productUpdates.taxRate = taxRateVal;
        }
        await tx.product.update({
          where: { id: prod.id },
          data: productUpdates,
        });
        effectiveProdBranchId = productUpdates.branchId || prod.branchId || resolvedBranchId || null;
        effectiveProdBranchName = productUpdates.branchName || prod.branchName || resolvedBranchName || null;
      }
    } else {
      await tx.product.create({
        data: {
          id: `prod-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 7)}`,
          sku: cleanSku,
          name: productTitle,
          category: productCategory,
          unit: productUnit,
          price: sellingPriceVal,
          cost: unitCostVal,
          taxRate: taxRateVal,
          stock: qty,
          minStock: 5,
          warehouseZone: canonicalZoneCode,
          warehouseId: itemLoc.warehouseId || null,
          warehouseName: itemLoc.warehouseName || null,
          rackId: itemLoc.rackId || null,
          rackName: itemLoc.rackName || null,
          rackCode: itemLoc.rackCode || null,
          batchNo: batchNoVal,
          barcode: barcodeVal,
          supplier: note.vendorName || '',
          status: qty > 5 ? 'in_stock' : 'low_stock',
          tags: [],
          branchId: resolvedBranchId || null,
          branchName: resolvedBranchName || null,
          isDeleted: false,
        },
      });
    }

    const batchId = `bat-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 8)}`;
    await tx.inventoryBatch.create({
      data: {
        id: batchId,
        sku: effectiveProdSku,
        batchNo: batchNoVal,
        receivedDate: note.invoiceDate || new Date().toISOString().slice(0, 10),
        costPrice: unitCostVal,
        sellingPrice: sellingPriceVal,
        totalQuantity: qty,
        remainingQuantity: qty,
        warehouseZone: canonicalZoneCode,
        warehouseId: itemLoc.warehouseId || null,
        warehouseName: itemLoc.warehouseName || null,
        rackId: itemLoc.rackId || null,
        rackName: itemLoc.rackName || null,
        rackCode: itemLoc.rackCode || null,
        status: 'in_stock',
        grnNumber: note.grnNumber,
        branchId: effectiveProdBranchId,
        branchName: effectiveProdBranchName,
      },
    });

    await tx.barcodeRecord.create({
      data: {
        id: `bar-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 7)}`,
        sku: effectiveProdSku,
        productName: effectiveProdName,
        barcodeValue: effectiveBarcode,
        batchNo: batchNoVal,
        batchId,
        format: 'code128',
        template: 'retail_tag_1x2',
        generatedAt: new Date().toISOString(),
        printCount: qty || 1,
        purchaseCost: unitCostVal || null,
        sellingPrice: sellingPriceVal || null,
      },
    });

    await tx.stockMovement.create({
      data: {
        id: `mov-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 7)}`,
        type: 'inward_grn',
        sku: effectiveProdSku,
        productName: effectiveProdName,
        qtyDelta: qty,
        toZone: canonicalZoneCode,
        warehouseId: itemLoc.warehouseId || null,
        warehouseName: itemLoc.warehouseName || null,
        rackId: itemLoc.rackId || null,
        rackName: itemLoc.rackName || null,
        rackCode: itemLoc.rackCode || null,
        toRackName: itemLoc.rackName || null,
        branchId: effectiveProdBranchId,
        branchName: effectiveProdBranchName,
        timestamp: new Date(),
        operator: note.receivedBy || 'Store Staff',
        referenceNo: note.grnNumber,
        batchNo: batchNoVal,
      },
    });
  }
}

export async function createInwardNote(noteData: Omit<MaterialInwardNote, 'id'>): Promise<MaterialInwardNote> {
  const isDraft = noteData.status === 'draft';

  if (!isDraft) {
    if (!noteData.vendorName || !noteData.vendorName.trim()) {
      const err: any = new Error('Validation Error: Vendor Name is mandatory for GRN submission.');
      err.status = 400;
      throw err;
    }
    if (!noteData.poNumber || !noteData.poNumber.trim()) {
      const err: any = new Error('Validation Error: PO Number is mandatory for GRN submission.');
      err.status = 400;
      throw err;
    }
    if (!noteData.items || !Array.isArray(noteData.items) || noteData.items.length === 0) {
      const err: any = new Error('Validation Error: GRN must contain at least one item row.');
      err.status = 400;
      throw err;
    }
    for (const item of noteData.items) {
      if (!item.sku || !item.sku.trim()) {
        const err: any = new Error('Validation Error: Product SKU/Name is mandatory for every item row.');
        err.status = 400;
        throw err;
      }
      if (!item.quantity || Number(item.quantity) <= 0) {
        const err: any = new Error(`Validation Error: Quantity must be greater than 0 for item SKU "${item.sku}".`);
        err.status = 400;
        throw err;
      }
    }
  }

  // Keep distinct rows when the same SKU is directed into different racks
  const consolidatedMap = new Map<string, typeof noteData.items[0]>();
  for (const item of (noteData.items || [])) {
    const cleanSku = (item.sku || '').trim();
    const cleanRackId = (item.rackId || '').trim();
    const key = cleanSku ? `${cleanSku.toUpperCase()}::${cleanRackId}` : '';
    if (!key) continue;
    const itemTotal =
      item.total !== undefined && item.total !== null && Number.isFinite(Number(item.total))
        ? Number(item.total)
        : Number(item.quantity || 0) * Number(item.unitCost || 0);
    if (consolidatedMap.has(key)) {
      const ex = consolidatedMap.get(key)!;
      ex.quantity = Number(ex.quantity) + Number(item.quantity);
      ex.total = (Number(ex.total) || 0) + itemTotal;
      if (item.unitCost) ex.unitCost = item.unitCost;
      if (item.sellingPrice) ex.sellingPrice = item.sellingPrice;
      if (item.batchNo) ex.batchNo = item.batchNo;
      if (item.name && !ex.name) ex.name = item.name;
      if (item.category && !ex.category) ex.category = item.category;
    } else {
      consolidatedMap.set(key, { ...item, sku: cleanSku, total: itemTotal });
    }
  }
  const cleanItems = Array.from(consolidatedMap.values());

  const newNoteId = (noteData as any).id || `min-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const vendorName = noteData.vendorName?.trim() || (isDraft ? 'Draft Supplier' : '');
  const poNumber = noteData.poNumber?.trim() || (isDraft ? `DRAFT-PO-${Date.now().toString().slice(-4)}` : '');
  const warehouse = noteData.warehouse || 'Zone A — Main Retail Floor';
  const status = isDraft ? 'draft' : (noteData.status || 'completed');
  const totalValue = cleanItems.reduce((acc, i) => acc + (Number(i.total) || 0), 0);
  const invoiceDate = noteData.invoiceDate || new Date().toISOString().slice(0, 10);

  try {
    const db = requireDatabase();
    await ensureLocationColumnsSchema(db);
    await ensureProductSchema(db);
    await ensureBatchSchema(db);
    await ensureRecycleBinSchema(db);

    const dbNote = await db.$transaction(async tx => {
      const duplicateGrn = await tx.materialInwardNote.findFirst({
        where: { grnNumber: noteData.grnNumber, isDeleted: false },
        select: { id: true },
      });
      if (duplicateGrn) {
        const err: any = new Error(`GRN "${noteData.grnNumber}" has already been recorded.`);
        err.status = 409;
        throw err;
      }

      const zoneMeta = await resolveCanonicalWarehouseInTx(
        tx,
        warehouse,
        noteData.branchId,
        noteData.warehouseId
      );
      const { branchId: effectiveBranchId, branchName: effectiveBranchName } = await resolveEffectiveBranchInTx(
        tx,
        noteData.branchId,
        noteData.branchName,
        zoneMeta.branchId,
        zoneMeta.branchName
      );

      // Validate per-item rack selection against chosen GRN warehouse
      const validatedItems: Array<typeof cleanItems[0] & {
        resolvedWarehouseId?: string;
        resolvedWarehouseName?: string;
        resolvedRackId?: string;
        resolvedRackName?: string;
        resolvedRackCode?: string;
      }> = [];

      for (const item of cleanItems) {
        const itemLoc = await resolveAndValidateWarehouseRackInTx(tx, {
          warehouseId: zoneMeta.warehouseId,
          warehouseZone: zoneMeta.code,
          rackId: item.rackId,
          branchId: effectiveBranchId,
          requireRack: !isDraft && Boolean(zoneMeta.warehouseId && zoneMeta.racksCount > 0),
          requireRackEvenIfEmpty: !isDraft && Boolean(noteData.warehouseId),
        });
        validatedItems.push({
          ...item,
          resolvedWarehouseId: itemLoc.warehouseId,
          resolvedWarehouseName: itemLoc.warehouseName,
          resolvedRackId: itemLoc.rackId,
          resolvedRackName: itemLoc.rackName,
          resolvedRackCode: itemLoc.rackCode,
        });
      }

      const createdNote = await tx.materialInwardNote.create({
        data: {
          id: newNoteId,
          grnNumber: noteData.grnNumber,
          poNumber,
          vendorName,
          invoiceDate,
          warehouse: zoneMeta.code,
          warehouseId: zoneMeta.warehouseId || null,
          warehouseName: zoneMeta.name || null,
          status,
          totalValue: Number(totalValue) || 0,
          receivedBy: noteData.receivedBy || 'Store Staff',
          timestamp: noteData.timestamp || new Date().toISOString(),
          notes: noteData.notes,
          isDeleted: false,
          branchId: effectiveBranchId || null,
          branchName: effectiveBranchName || null,
          items: {
            create: validatedItems.map(item => ({
              sku: item.sku,
              name: item.name || item.sku,
              quantity: Number(item.quantity),
              unitCost: Number(item.unitCost) || 0,
              sellingPrice: item.sellingPrice != null ? Number(item.sellingPrice) : null,
              batchNo: item.batchNo,
              expiryDate: item.expiryDate || '2035-12-31',
              taxRate: Number(item.taxRate || 0),
              total: Number(item.total) || 0,
              warehouseId: item.resolvedWarehouseId || zoneMeta.warehouseId || null,
              warehouseName: item.resolvedWarehouseName || zoneMeta.name || null,
              rackId: item.resolvedRackId || null,
              rackName: item.resolvedRackName || null,
              rackCode: item.resolvedRackCode || null,
            })),
          },
        },
        include: { items: true },
      });

      if (!isDraft) {
        await applyInwardStockSideEffects(
          tx,
          {
            grnNumber: createdNote.grnNumber,
            vendorName: createdNote.vendorName,
            receivedBy: createdNote.receivedBy,
            invoiceDate: createdNote.invoiceDate,
            warehouse: createdNote.warehouse,
            warehouseId: createdNote.warehouseId,
            warehouseName: createdNote.warehouseName,
            branchId: createdNote.branchId,
            branchName: createdNote.branchName,
          },
          validatedItems.map(item => ({
            ...item,
            warehouseId: item.resolvedWarehouseId || zoneMeta.warehouseId,
            warehouseName: item.resolvedWarehouseName || zoneMeta.name,
            rackId: item.resolvedRackId,
            rackName: item.resolvedRackName,
            rackCode: item.resolvedRackCode,
          }))
        );
      }

      return createdNote;
    }, TX_OPTS);

    return mapInwardNote(dbNote);
  } catch (error) {
    handlePrismaError('createInwardNote', error);
  }
}

export async function updateInwardNoteService(
  id: string,
  updates: Partial<MaterialInwardNote>
): Promise<MaterialInwardNote | null> {
  try {
    const db = requireDatabase();
    await ensureLocationColumnsSchema(db);
    await ensureProductSchema(db);
    await ensureBatchSchema(db);
    await ensureRecycleBinSchema(db);

    const dbNote = await db.$transaction(async tx => {
      const existing = await tx.materialInwardNote.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!existing) return null;

      const wasDraft = existing.status === 'draft';
      const nowCompleted = updates.status === 'completed';
      const targetWhRef = updates.warehouse !== undefined ? updates.warehouse : existing.warehouse;
      const targetWhId = updates.warehouseId !== undefined ? updates.warehouseId : existing.warehouseId;

      const zMeta = await resolveCanonicalWarehouseInTx(
        tx,
        targetWhRef,
        existing.branchId,
        targetWhId
      );

      let validatedItemsPayload: any[] | undefined;
      if (wasDraft && Array.isArray(updates.items)) {
        validatedItemsPayload = [];
        for (const item of updates.items) {
          const itemLoc = await resolveAndValidateWarehouseRackInTx(tx, {
            warehouseId: zMeta.warehouseId,
            warehouseZone: zMeta.code,
            rackId: item.rackId,
            branchId: existing.branchId,
            requireRack: nowCompleted && Boolean(zMeta.warehouseId && zMeta.racksCount > 0),
            requireRackEvenIfEmpty: nowCompleted && Boolean(targetWhId),
          });
          validatedItemsPayload.push({
            sku: (item.sku || '').trim(),
            name: (item.name || item.sku || '').trim(),
            category: item.category,
            unit: item.unit,
            quantity: Number(item.quantity),
            unitCost: Number(item.unitCost) || 0,
            sellingPrice: item.sellingPrice != null ? Number(item.sellingPrice) : null,
            batchNo: item.batchNo,
            expiryDate: item.expiryDate || '2035-12-31',
            taxRate: Number(item.taxRate || 0),
            total:
              item.total !== undefined && item.total !== null && Number.isFinite(Number(item.total))
                ? Number(item.total)
                : Number(item.quantity || 0) * Number(item.unitCost || 0) || 0,
            warehouseId: itemLoc.warehouseId || zMeta.warehouseId || null,
            warehouseName: itemLoc.warehouseName || zMeta.name || null,
            rackId: itemLoc.rackId || null,
            rackName: itemLoc.rackName || null,
            rackCode: itemLoc.rackCode || null,
          });
        }
        await tx.materialInwardNoteItem.deleteMany({ where: { inwardNoteId: id } });
      }

      const updated = await tx.materialInwardNote.update({
        where: { id },
        data: {
          grnNumber: updates.grnNumber,
          vendorName: updates.vendorName,
          poNumber: updates.poNumber,
          warehouse: updates.warehouse !== undefined || updates.warehouseId !== undefined ? zMeta.code : undefined,
          warehouseId: updates.warehouse !== undefined || updates.warehouseId !== undefined ? (zMeta.warehouseId || null) : undefined,
          warehouseName: updates.warehouse !== undefined || updates.warehouseId !== undefined ? (zMeta.name || null) : undefined,
          invoiceDate: updates.invoiceDate,
          status: updates.status,
          totalValue: updates.totalValue !== undefined ? Number(updates.totalValue) : undefined,
          notes: updates.notes,
          receivedBy: updates.receivedBy,
          ...(wasDraft && validatedItemsPayload
            ? {
                items: {
                  create: validatedItemsPayload.map(item => ({
                    sku: item.sku,
                    name: item.name,
                    quantity: item.quantity,
                    unitCost: item.unitCost,
                    sellingPrice: item.sellingPrice,
                    batchNo: item.batchNo,
                    expiryDate: item.expiryDate,
                    taxRate: item.taxRate,
                    total: item.total,
                    warehouseId: item.warehouseId,
                    warehouseName: item.warehouseName,
                    rackId: item.rackId,
                    rackName: item.rackName,
                    rackCode: item.rackCode,
                  })),
                },
              }
            : {}),
        },
        include: { items: true },
      });

      if (wasDraft && nowCompleted) {
        const itemsToApply =
          validatedItemsPayload && validatedItemsPayload.length > 0
            ? validatedItemsPayload
            : updated.items;
        if (itemsToApply.length > 0) {
          await applyInwardStockSideEffects(
            tx,
            {
              grnNumber: updated.grnNumber,
              vendorName: updated.vendorName,
              receivedBy: updates.receivedBy || updated.receivedBy,
              invoiceDate: updated.invoiceDate,
              warehouse: updated.warehouse,
              warehouseId: updated.warehouseId,
              warehouseName: updated.warehouseName,
              branchId: updated.branchId,
              branchName: updated.branchName,
            },
            itemsToApply
          );
        }
      }

      return updated;
    }, TX_OPTS);

    return dbNote ? mapInwardNote(dbNote) : null;
  } catch (error) {
    handlePrismaError('updateInwardNoteService', error);
  }
}

export async function softDeleteInwardNoteService(id: string, deletedBy = 'System User'): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.materialInwardNote.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!existing) return false;

      const now = new Date();
      await archiveToRecycleBin(tx, {
        entityType: 'inward',
        entityId: existing.id,
        entityName: `GRN Note ${existing.grnNumber}`,
        deletedData: {
          ...mapInwardNote(existing),
          isDeleted: true,
          deletedAt: now.toISOString(),
          deletedBy,
        },
        deletedBy,
        deletedAt: now,
      });

      await tx.materialInwardNote.update({
        where: { id },
        data: {
          isDeleted: true,
          deletedAt: now,
          deletedBy,
        },
      });
      return true;
    }, TX_OPTS);
  } catch (error) {
    handlePrismaError('softDeleteInwardNoteService', error);
  }
}

export async function restoreInwardNoteService(id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.materialInwardNote.findUnique({ where: { id } });
      if (!existing) return false;

      await tx.materialInwardNote.update({
        where: { id },
        data: {
          isDeleted: false,
          deletedAt: null,
          deletedBy: null,
        },
      });

      await tx.recycleBin.deleteMany({
        where: { entityType: 'inward', entityId: id },
      });
      return true;
    }, TX_OPTS);
  } catch (error) {
    handlePrismaError('restoreInwardNoteService', error);
  }
}

export async function permanentDeleteInwardNoteService(id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.materialInwardNote.findUnique({ where: { id } });
      const binEntry = await tx.recycleBin.findFirst({
        where: { entityType: 'inward', entityId: id },
      });
      if (!existing && !binEntry) return false;

      if (existing) {
        await tx.materialInwardNote.delete({ where: { id } });
      }
      await tx.recycleBin.deleteMany({
        where: { entityType: 'inward', entityId: id },
      });
      return true;
    }, TX_OPTS);
  } catch (error) {
    handlePrismaError('permanentDeleteInwardNoteService', error);
  }
}

export const deleteInwardNoteService = softDeleteInwardNoteService;
