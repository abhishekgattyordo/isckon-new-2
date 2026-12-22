import { requireDatabase, handlePrismaError } from '../prisma';
import { MaterialInwardNote } from '../../types';
import { generateEan13Barcode } from '../barcodeUtils';
import { archiveToRecycleBin, ensureRecycleBinSchema } from './recycleArchive';
import { ensureBatchSchema, isGlobalBranchFilter } from './batchService';
import { mapPrismaZone } from './zoneService';
import { findZoneForReference } from '../warehouseUtils';

function mapInwardNote(n: any): MaterialInwardNote {
  return {
    ...n,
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
    const whereClause: any = includeDeleted ? {} : { isDeleted: false };
    if (!isGlobalBranchFilter(branchId)) {
      whereClause.OR = [
        { branchId },
        { branchId: branchId === 'branch-bangalore' ? 'BLR-05' : branchId === 'BLR-05' ? 'branch-bangalore' : branchId },
        { branchId: branchId === 'branch-mangalore' ? 'IXE-06' : branchId === 'IXE-06' ? 'branch-mangalore' : branchId },
      ];
    }

    const dbNotes = await db.materialInwardNote.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      include: { items: true },
      orderBy: { grnNumber: 'desc' },
    });

    return dbNotes.map(mapInwardNote);
  } catch (error) {
    handlePrismaError('getInwardNotes', error);
  }
}

export async function getDeletedInwardNotes(): Promise<MaterialInwardNote[]> {
  try {
    const db = requireDatabase();
    const dbNotes = await db.materialInwardNote.findMany({
      where: { isDeleted: true },
      include: { items: true },
      orderBy: { deletedAt: 'desc' },
    });
    return dbNotes.map(n => ({
      ...mapInwardNote(n),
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
  branchId?: string | null
): Promise<{ code: string; branchId?: string; branchName?: string }> {
  const dbZones = await tx.warehouseZone.findMany({ orderBy: { code: 'asc' } });
  const allZones = dbZones.map(mapPrismaZone);
  const resolved = findZoneForReference(warehouseRef, allZones, branchId);
  return {
    code: resolved?.code || (warehouseRef || '').trim() || allZones[0]?.code || 'Zone A',
    branchId: resolved?.branchId,
    branchName: resolved?.branchName,
  };
}

async function applyInwardStockSideEffects(
  tx: any,
  note: {
    grnNumber: string;
    invoiceDate?: string | null;
    warehouse?: string | null;
    branchId?: string | null;
    branchName?: string | null;
  },
  items: Array<{
    sku: string;
    name?: string | null;
    quantity: number;
    unitCost?: number | null;
    sellingPrice?: number | null;
    batchNo?: string | null;
  }>
) {
  const zoneMeta = await resolveCanonicalWarehouseInTx(tx, note.warehouse, note.branchId);
  const canonicalZoneCode = zoneMeta.code;
  const resolvedBranchId = !isGlobalBranchFilter(note.branchId)
    ? note.branchId!
    : zoneMeta.branchId || 'branch-mayapur-hq';
  const resolvedBranchName = (!isGlobalBranchFilter(note.branchId) && note.branchName)
    ? note.branchName
    : zoneMeta.branchName || 'Mayapur HQ Central';

  for (const item of items) {
    const barcodeVal = generateEan13Barcode(
      '890',
      `${item.sku}-${item.batchNo || 'BAT'}-${note.grnNumber}-${Math.floor(Number(item.unitCost) || 100)}`
    );
    const prod = await tx.product.findUnique({ where: { sku: item.sku } });

    if (prod) {
      const newStock = prod.stock + Number(item.quantity);
      const productUpdates: any = {
        stock: newStock,
        cost: item.unitCost != null ? Number(item.unitCost) : prod.cost,
        batchNo: prod.batchNo || item.batchNo,
        status: newStock > (prod.minStock || 5) ? 'in_stock' : 'low_stock',
        lastUpdated: new Date(),
      };
      if (prod.stock <= 0 || !prod.warehouseZone || prod.warehouseZone.trim() === '') {
        productUpdates.warehouseZone = canonicalZoneCode;
      }
      if (!prod.barcode || prod.barcode.trim() === '' || prod.barcode === prod.sku) {
        productUpdates.barcode = barcodeVal;
      }
      await tx.product.update({
        where: { sku: item.sku },
        data: productUpdates,
      });
    } else {
      await tx.product.create({
        data: {
          id: `prod-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          sku: item.sku,
          name: item.name || 'General Inventory Item',
          category: 'General Merchandise',
          price: item.sellingPrice != null ? Number(item.sellingPrice) : (Number(item.unitCost || 0) * 1.5),
          cost: Number(item.unitCost) || 0,
          stock: Number(item.quantity),
          minStock: 5,
          warehouseZone: canonicalZoneCode,
          batchNo: item.batchNo || '',
          barcode: barcodeVal,
          status: Number(item.quantity) > 5 ? 'in_stock' : 'low_stock',
          tags: [],
          branchId: resolvedBranchId,
          branchName: resolvedBranchName,
          isDeleted: false,
        },
      });
    }

    await tx.barcodeRecord.create({
      data: {
        id: `bar-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        sku: item.sku,
        productName: item.name || 'General Inventory Item',
        barcodeValue: barcodeVal,
        batchNo: item.batchNo || null,
        format: 'code128',
        template: 'retail_tag_1x2',
        generatedAt: new Date().toISOString(),
        printCount: Number(item.quantity) || 1,
        purchaseCost: Number(item.unitCost) || null,
        sellingPrice: item.sellingPrice != null ? Number(item.sellingPrice) : null,
      },
    });

    const batchNoVal =
      item.batchNo ||
      `BAT-${note.invoiceDate ? note.invoiceDate.slice(0, 4) : new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
    const sellingPriceVal =
      item.sellingPrice != null && Number(item.sellingPrice) > 0
        ? Number(item.sellingPrice)
        : (Number(item.unitCost || 0) * 1.5);

    await tx.inventoryBatch.create({
      data: {
        id: `bat-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        sku: item.sku,
        batchNo: batchNoVal,
        receivedDate: note.invoiceDate || new Date().toISOString().slice(0, 10),
        costPrice: Number(item.unitCost) || 0,
        sellingPrice: sellingPriceVal,
        totalQuantity: Number(item.quantity),
        remainingQuantity: Number(item.quantity),
        warehouseZone: canonicalZoneCode,
        status: 'in_stock',
        grnNumber: note.grnNumber,
        branchId: prod?.branchId || resolvedBranchId,
        branchName: prod?.branchName || resolvedBranchName,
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

  const consolidatedMap = new Map<string, typeof noteData.items[0]>();
  for (const item of (noteData.items || [])) {
    const key = (item.sku || '').trim().toUpperCase();
    if (!key) continue;
    if (consolidatedMap.has(key)) {
      const ex = consolidatedMap.get(key)!;
      ex.quantity = Number(ex.quantity) + Number(item.quantity);
      ex.total = Number(ex.total) + Number(item.total);
      if (item.unitCost) ex.unitCost = item.unitCost;
      if (item.sellingPrice) ex.sellingPrice = item.sellingPrice;
      if (item.batchNo) ex.batchNo = item.batchNo;
    } else {
      consolidatedMap.set(key, { ...item });
    }
  }
  const cleanItems = Array.from(consolidatedMap.values());

  const newNoteId = `min-${Date.now()}`;
  const vendorName = noteData.vendorName?.trim() || (isDraft ? 'Draft Supplier' : '');
  const poNumber = noteData.poNumber?.trim() || (isDraft ? `DRAFT-PO-${Date.now().toString().slice(-4)}` : '');
  const warehouse = noteData.warehouse || 'Zone A — Main Retail Floor';
  const status = isDraft ? 'draft' : (noteData.status || 'completed');
  const totalValue = cleanItems.reduce((acc, i) => acc + (Number(i.total) || 0), 0);
  const invoiceDate = noteData.invoiceDate || new Date().toISOString().slice(0, 10);

  try {
    const db = requireDatabase();
    await ensureBatchSchema(db);
    const dbNote = await db.$transaction(async tx => {
      const zoneMeta = await resolveCanonicalWarehouseInTx(tx, warehouse, noteData.branchId);
      const effectiveBranchId = !isGlobalBranchFilter(noteData.branchId)
        ? noteData.branchId
        : zoneMeta.branchId || 'branch-mayapur-hq';
      const effectiveBranchName = (!isGlobalBranchFilter(noteData.branchId) && noteData.branchName)
        ? noteData.branchName
        : zoneMeta.branchName || 'Mayapur HQ Central';

      const createdNote = await tx.materialInwardNote.create({
        data: {
          id: newNoteId,
          grnNumber: noteData.grnNumber,
          poNumber,
          vendorName,
          invoiceDate,
          warehouse: zoneMeta.code,
          status,
          totalValue: Number(totalValue),
          receivedBy: noteData.receivedBy || 'Store Staff',
          timestamp: noteData.timestamp || new Date().toISOString(),
          notes: noteData.notes,
          isDeleted: false,
          branchId: effectiveBranchId,
          branchName: effectiveBranchName,
          items: {
            create: cleanItems.map(item => ({
              sku: item.sku,
              name: item.name,
              quantity: Number(item.quantity),
              unitCost: Number(item.unitCost) || 0,
              sellingPrice: item.sellingPrice != null ? Number(item.sellingPrice) : null,
              batchNo: item.batchNo,
              expiryDate: item.expiryDate || '2035-12-31',
              taxRate: Number(item.taxRate || 0),
              total: Number(item.total),
            })),
          },
        },
        include: { items: true },
      });

      if (!isDraft) {
        await applyInwardStockSideEffects(tx, createdNote, cleanItems);
      }

      return createdNote;
    });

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
    await ensureBatchSchema(db);
    const dbNote = await db.$transaction(async tx => {
      const existing = await tx.materialInwardNote.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!existing) return null;

      const wasDraft = existing.status === 'draft';
      const nowCompleted = updates.status === 'completed';
      let canonicalWarehouse = updates.warehouse;
      if (updates.warehouse !== undefined) {
        const zMeta = await resolveCanonicalWarehouseInTx(tx, updates.warehouse, existing.branchId);
        canonicalWarehouse = zMeta.code;
      }

      const updated = await tx.materialInwardNote.update({
        where: { id },
        data: {
          vendorName: updates.vendorName,
          poNumber: updates.poNumber,
          warehouse: canonicalWarehouse,
          invoiceDate: updates.invoiceDate,
          status: updates.status,
          totalValue: updates.totalValue !== undefined ? Number(updates.totalValue) : undefined,
          notes: updates.notes,
        },
        include: { items: true },
      });

      if (wasDraft && nowCompleted) {
        const itemsToApply = Array.isArray(updates.items) && updates.items.length > 0
          ? updates.items
          : updated.items;
        if (itemsToApply.length > 0) {
          await applyInwardStockSideEffects(tx, updated, itemsToApply);
        }
      }

      return updated;
    });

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
    });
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
    });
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
    });
  } catch (error) {
    handlePrismaError('permanentDeleteInwardNoteService', error);
  }
}

export const deleteInwardNoteService = softDeleteInwardNoteService;
