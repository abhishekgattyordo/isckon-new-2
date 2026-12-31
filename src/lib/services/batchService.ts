import { requireDatabase, isDbUnreachableError, handlePrismaError } from '../prisma';
import { InventoryBatch, StockMovement } from '../../types';
import { findZoneForReference } from '../warehouseUtils';
import { mapPrismaZone, ensureLocationColumnsSchema } from './zoneService';

export function isGlobalBranchFilter(branchId?: string | null): boolean {
  return !branchId || branchId === '*' || branchId === 'all-branches' || branchId === 'all' || branchId === 'branch-all';
}

export function expandBranchAliases(branchId?: string | null): string[] {
  const raw = (branchId || '').trim();
  if (!raw || isGlobalBranchFilter(raw)) return [];
  const lower = raw.toLowerCase();
  if (lower === 'branch-bangalore' || lower === 'blr-05' || lower === 'blr-sk-05') {
    return ['branch-bangalore', 'BLR-05', 'BLR-SK-05'];
  }
  if (lower === 'branch-mangalore' || lower === 'ixe-06' || lower === 'ixe-jm-06') {
    return ['branch-mangalore', 'IXE-06', 'IXE-JM-06'];
  }
  return [raw];
}

export function buildBranchMatchFilter(branchId?: string | null): any[] {
  return expandBranchAliases(branchId).map(id => ({ branchId: id }));
}

export async function ensureBatchSchema(client?: any): Promise<void> {
  await ensureLocationColumnsSchema(client);
}

function mapBatchRecord(b: any, zones?: any[]): InventoryBatch {
  let fallbackZone: any;
  if ((!b.warehouseName || !b.warehouseId) && Array.isArray(zones) && zones.length > 0 && b.warehouseZone) {
    fallbackZone = findZoneForReference(b.warehouseZone, zones, b.branchId);
  }
  return {
    id: b.id,
    sku: b.sku,
    batchNo: b.batchNo,
    receivedDate: b.receivedDate,
    edition: b.edition || undefined,
    costPrice: Number(b.costPrice),
    sellingPrice: Number(b.sellingPrice),
    totalQuantity: b.totalQuantity,
    remainingQuantity: b.remainingQuantity,
    warehouseZone: b.warehouseZone || fallbackZone?.code || undefined,
    warehouseId: b.warehouseId || fallbackZone?.id || undefined,
    warehouseName: b.warehouseName || fallbackZone?.name || undefined,
    rackId: b.rackId || undefined,
    rackName: b.rackName || undefined,
    rackCode: b.rackCode || undefined,
    status: b.status as any,
    grnNumber: b.grnNumber || undefined,
    branchId: b.branchId || undefined,
    branchName: b.branchName || undefined,
    createdAt: b.createdAt ? b.createdAt.toISOString() : undefined,
  };
}

export async function getBatches(includeOutOfStock = true, branchId?: string): Promise<InventoryBatch[]> {
  try {
    const db = requireDatabase();
    await ensureBatchSchema(db);
    const whereClause: any = {};
    if (!includeOutOfStock) {
      whereClause.remainingQuantity = { gt: 0 };
    }
    if (!isGlobalBranchFilter(branchId)) {
      whereClause.OR = buildBranchMatchFilter(branchId);
    }

    const [dbBatches, dbZones] = await Promise.all([
      db.inventoryBatch.findMany({
        where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
        orderBy: [
          { receivedDate: 'asc' },
          { createdAt: 'asc' },
          { id: 'asc' },
        ],
      }),
      db.warehouseZone.findMany({ orderBy: { code: 'asc' } }),
    ]);

    const allZones = dbZones.map(mapPrismaZone);
    return dbBatches.map(b => mapBatchRecord(b, allZones));
  } catch (error) {
    handlePrismaError('getBatches', error);
  }
}

export async function getActiveBatchesForSku(sku: string): Promise<InventoryBatch[]> {
  if (!sku) return [];
  const normSku = sku.trim().toUpperCase();

  try {
    const db = requireDatabase();
    await ensureBatchSchema(db);
    const dbBatches = await db.inventoryBatch.findMany({
      where: {
        sku: { equals: normSku, mode: 'insensitive' },
        remainingQuantity: { gt: 0 },
      },
      orderBy: [
        { receivedDate: 'asc' },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });

    return dbBatches.map(b => mapBatchRecord(b));
  } catch (error) {
    handlePrismaError('getActiveBatchesForSku', error);
  }
}

export async function getActiveBatchPrice(sku: string, fallbackPrice = 0): Promise<number> {
  const activeBatches = await getActiveBatchesForSku(sku);
  if (activeBatches.length > 0) {
    return activeBatches[0].sellingPrice;
  }
  return fallbackPrice;
}

export async function allocateFifoUnits(
  sku: string,
  quantityNeeded: number,
  fallbackPrice = 0
): Promise<{ batchId?: string; batchNo?: string; quantity: number; sellingPrice: number; costPrice?: number }[]> {
  const activeBatches = await getActiveBatchesForSku(sku);
  const allocations: { batchId?: string; batchNo?: string; quantity: number; sellingPrice: number; costPrice?: number }[] = [];
  let remaining = quantityNeeded;

  for (const batch of activeBatches) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, batch.remainingQuantity);
    if (take > 0) {
      allocations.push({
        batchId: batch.id,
        batchNo: batch.batchNo,
        quantity: take,
        sellingPrice: batch.sellingPrice,
        costPrice: batch.costPrice,
      });
      remaining -= take;
    }
  }

  if (remaining > 0) {
    const lastBatch = activeBatches.length > 0 ? activeBatches[activeBatches.length - 1] : undefined;
    allocations.push({
      batchId: lastBatch?.id,
      batchNo: lastBatch?.batchNo,
      quantity: remaining,
      sellingPrice: lastBatch ? lastBatch.sellingPrice : fallbackPrice,
      costPrice: lastBatch?.costPrice,
    });
  }

  return allocations;
}

export interface DeductedBatchLocation {
  warehouseId?: string;
  warehouseName?: string;
  rackId?: string;
  rackName?: string;
  rackCode?: string;
  batchNo?: string;
}

export async function deductBatchesInTransaction(
  tx: any,
  items: { sku: string; quantity: number; batchId?: string }[],
  branchId?: string | null
): Promise<Map<string, DeductedBatchLocation>> {
  const branchAliases = expandBranchAliases(branchId);
  const hasBranchScope = branchAliases.length > 0;
  const locationBySku = new Map<string, DeductedBatchLocation>();

  for (const item of items) {
    let remainingToDeduct = item.quantity;
    const normSku = (item.sku || '').trim().toUpperCase();

    if (item.batchId) {
      const specificBatch = await tx.inventoryBatch.findUnique({
        where: { id: item.batchId },
      });
      const matchesBranch =
        !hasBranchScope ||
        !specificBatch?.branchId ||
        branchAliases.some(a => a.toLowerCase() === String(specificBatch.branchId).toLowerCase());

      if (specificBatch && specificBatch.remainingQuantity > 0 && matchesBranch) {
        if (!locationBySku.has(normSku)) {
          locationBySku.set(normSku, {
            warehouseId: specificBatch.warehouseId || undefined,
            warehouseName: specificBatch.warehouseName || undefined,
            rackId: specificBatch.rackId || undefined,
            rackName: specificBatch.rackName || undefined,
            rackCode: specificBatch.rackCode || undefined,
            batchNo: specificBatch.batchNo || undefined,
          });
        }
        const deduct = Math.min(remainingToDeduct, specificBatch.remainingQuantity);
        const newRem = specificBatch.remainingQuantity - deduct;
        const newStatus = newRem === 0 ? 'out_of_stock' : newRem <= 5 ? 'low_stock' : 'in_stock';
        await tx.inventoryBatch.update({
          where: { id: specificBatch.id },
          data: {
            remainingQuantity: newRem,
            status: newStatus,
          },
        });
        remainingToDeduct -= deduct;
      }
    }

    if (remainingToDeduct > 0) {
      const batchWhere: any = {
        sku: { equals: normSku, mode: 'insensitive' },
        remainingQuantity: { gt: 0 },
      };
      if (hasBranchScope) {
        batchWhere.OR = [
          ...branchAliases.map(a => ({ branchId: a })),
          { branchId: null },
        ];
      }

      const activeBatches = await tx.inventoryBatch.findMany({
        where: batchWhere,
        orderBy: [
          { receivedDate: 'asc' },
          { createdAt: 'asc' },
          { id: 'asc' },
        ],
      });

      for (const batch of activeBatches) {
        if (remainingToDeduct <= 0) break;
        if (!locationBySku.has(normSku)) {
          locationBySku.set(normSku, {
            warehouseId: batch.warehouseId || undefined,
            warehouseName: batch.warehouseName || undefined,
            rackId: batch.rackId || undefined,
            rackName: batch.rackName || undefined,
            rackCode: batch.rackCode || undefined,
            batchNo: batch.batchNo || undefined,
          });
        }
        const deduct = Math.min(remainingToDeduct, batch.remainingQuantity);
        const newRem = batch.remainingQuantity - deduct;
        const newStatus = newRem === 0 ? 'out_of_stock' : newRem <= 5 ? 'low_stock' : 'in_stock';

        await tx.inventoryBatch.update({
          where: { id: batch.id },
          data: {
            remainingQuantity: newRem,
            status: newStatus,
          },
        });

        remainingToDeduct -= deduct;
      }
    }
  }

  return locationBySku;
}

function makeValidationError(message: string, status = 400): Error {
  const err: any = new Error(message);
  err.status = status;
  return err;
}

export interface TransferZoneStockInput {
  sku: string;
  fromZone: string;
  toZone: string;
  qty: number;
  batchNo?: string;
  operator?: string;
  operatorRole?: string;
  branchId?: string;
  branchName?: string;
}

export async function transferZoneStockService(input: TransferZoneStockInput): Promise<{
  movement: StockMovement;
  fromZoneCode: string;
  toZoneCode: string;
  transferredQty: number;
}> {
  const cleanSku = (input.sku || '').trim();
  const qty = Math.floor(Number(input.qty));
  const requestedBatchNo = (input.batchNo || '').trim();

  if (!cleanSku) throw makeValidationError('Product SKU is required.');
  if (!input.fromZone?.trim()) throw makeValidationError('Source storage zone is required.');
  if (!input.toZone?.trim()) throw makeValidationError('Destination storage zone is required.');
  if (!Number.isFinite(qty) || qty < 1) {
    throw makeValidationError('Transfer quantity must be an integer of at least 1.');
  }

  try {
    const db = requireDatabase();
    await ensureBatchSchema(db);

    return await db.$transaction(async tx => {
      const dbZones = await tx.warehouseZone.findMany({ orderBy: { code: 'asc' } });
      const allZones = dbZones.map(mapPrismaZone);

      const prod = await tx.product.findFirst({
        where: {
          sku: { equals: cleanSku, mode: 'insensitive' },
          isDeleted: false,
        },
      });
      if (!prod) throw makeValidationError(`Product with SKU "${cleanSku}" was not found.`, 404);

      const fromZoneObj = findZoneForReference(input.fromZone, allZones, prod.branchId);
      const toZoneObj = findZoneForReference(input.toZone, allZones, prod.branchId);
      if (!fromZoneObj) throw makeValidationError(`Source zone "${input.fromZone}" does not exist.`);
      if (!toZoneObj) throw makeValidationError(`Destination zone "${input.toZone}" does not exist.`);
      if (fromZoneObj.id === toZoneObj.id) {
        throw makeValidationError('Source and destination storage zones must be different.');
      }

      const activeBatches = await tx.inventoryBatch.findMany({
        where: {
          sku: { equals: prod.sku, mode: 'insensitive' },
          remainingQuantity: { gt: 0 },
        },
        orderBy: [{ receivedDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });

      const totalActiveBatchRem = activeBatches.reduce((sum: number, b: any) => sum + Number(b.remainingQuantity || 0), 0);
      const unbatchedRemainder = Math.max(0, Number(prod.stock || 0) - totalActiveBatchRem);
      const prodPrimaryZone = findZoneForReference(prod.warehouseZone, allZones, prod.branchId);

      // Materialize legacy unbatched product stock into a real InventoryBatch so partial transfers split cleanly
      if (unbatchedRemainder > 0 && prodPrimaryZone?.id === fromZoneObj.id) {
        const legacyBatchNo =
          (prod.batchNo || '').trim() ||
          `BAT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
        const materialized = await tx.inventoryBatch.create({
          data: {
            id: `bat-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
            sku: prod.sku,
            batchNo: legacyBatchNo,
            receivedDate: new Date().toISOString().slice(0, 10),
            costPrice: Number(prod.cost) || 0,
            sellingPrice: Number(prod.price) || 0,
            totalQuantity: unbatchedRemainder,
            remainingQuantity: unbatchedRemainder,
            warehouseZone: fromZoneObj.code,
            warehouseId: fromZoneObj.id,
            warehouseName: fromZoneObj.name,
            rackId: prod.rackId || null,
            rackName: prod.rackName || null,
            rackCode: prod.rackCode || null,
            status: unbatchedRemainder > 5 ? 'in_stock' : 'low_stock',
            branchId: prod.branchId || fromZoneObj.branchId || null,
            branchName: prod.branchName || fromZoneObj.branchName || null,
          },
        });
        activeBatches.push(materialized);
      }

      let sourceBatches = activeBatches.filter((b: any) => {
        const resolved = findZoneForReference(
          b.warehouseZone || prod.warehouseZone,
          allZones,
          b.branchId || prod.branchId
        );
        return resolved?.id === fromZoneObj.id;
      });

      if (requestedBatchNo) {
        sourceBatches = sourceBatches.filter(
          (b: any) => (b.batchNo || '').trim().toLowerCase() === requestedBatchNo.toLowerCase()
        );
      }

      const availableSourceQty = sourceBatches.reduce(
        (sum: number, b: any) => sum + Number(b.remainingQuantity || 0),
        0
      );

      if (availableSourceQty < qty) {
        const batchHint = requestedBatchNo ? ` (batch ${requestedBatchNo})` : '';
        throw makeValidationError(
          `Insufficient stock in ${fromZoneObj.code}${batchHint}. Available: ${availableSourceQty}, requested: ${qty}.`
        );
      }

      // 1. Deduct only requested qty from source zone batches
      let remainingToMove = qty;
      const deductedChunks: Array<{ batch: any; qty: number }> = [];

      for (const src of sourceBatches) {
        if (remainingToMove <= 0) break;
        const take = Math.min(remainingToMove, Number(src.remainingQuantity));
        if (take <= 0) continue;

        const newRem = Number(src.remainingQuantity) - take;
        const newStatus = newRem === 0 ? 'out_of_stock' : newRem <= 5 ? 'low_stock' : 'in_stock';

        await tx.inventoryBatch.update({
          where: { id: src.id },
          data: {
            remainingQuantity: newRem,
            status: newStatus,
            warehouseZone: fromZoneObj.code,
            warehouseId: src.warehouseId || fromZoneObj.id,
            warehouseName: src.warehouseName || fromZoneObj.name,
          },
        });

        deductedChunks.push({ batch: src, qty: take });
        remainingToMove -= take;
      }

      // 2. Credit destination zone batch allocation (scoped strictly to target batch + toZoneObj.code)
      const allSkuBatches = await tx.inventoryBatch.findMany({
        where: { sku: { equals: prod.sku, mode: 'insensitive' } },
      });

      for (const chunk of deductedChunks) {
        const targetBatchNo = chunk.batch.batchNo;
        const existingDest = allSkuBatches.find((b: any) => {
          if ((b.batchNo || '').trim().toLowerCase() !== (targetBatchNo || '').trim().toLowerCase()) {
            return false;
          }
          if (!b.warehouseZone) return false;
          const bZone = findZoneForReference(b.warehouseZone, allZones, b.branchId || prod.branchId);
          return bZone?.id === toZoneObj.id;
        });

        if (existingDest) {
          const updatedRem = Number(existingDest.remainingQuantity || 0) + chunk.qty;
          const updatedTotal = Math.max(updatedRem, Number(existingDest.totalQuantity || 0) + chunk.qty);
          await tx.inventoryBatch.update({
            where: { id: existingDest.id },
            data: {
              remainingQuantity: updatedRem,
              totalQuantity: updatedTotal,
              warehouseZone: toZoneObj.code,
              warehouseId: existingDest.warehouseId || toZoneObj.id,
              warehouseName: existingDest.warehouseName || toZoneObj.name,
              status: updatedRem > 5 ? 'in_stock' : 'low_stock',
            },
          });
        } else {
          await tx.inventoryBatch.create({
            data: {
              id: `bat-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
              sku: prod.sku,
              batchNo: targetBatchNo,
              receivedDate: chunk.batch.receivedDate || new Date().toISOString().slice(0, 10),
              edition: chunk.batch.edition || null,
              costPrice: Number(chunk.batch.costPrice ?? prod.cost ?? 0),
              sellingPrice: Number(chunk.batch.sellingPrice ?? prod.price ?? 0),
              totalQuantity: chunk.qty,
              remainingQuantity: chunk.qty,
              warehouseZone: toZoneObj.code,
              warehouseId: toZoneObj.id,
              warehouseName: toZoneObj.name,
              status: chunk.qty > 5 ? 'in_stock' : 'low_stock',
              grnNumber: chunk.batch.grnNumber || null,
              branchId: prod.branchId || toZoneObj.branchId || null,
              branchName: prod.branchName || toZoneObj.branchName || null,
            },
          });
        }
      }

      // Check how much remains in fromZone across all batches for this SKU after deduction
      const postBatches = await tx.inventoryBatch.findMany({
        where: { sku: { equals: prod.sku, mode: 'insensitive' }, remainingQuantity: { gt: 0 } },
      });
      const remainingInFromZone = postBatches
        .filter((b: any) => {
          const resolved = findZoneForReference(b.warehouseZone || prod.warehouseZone, allZones, b.branchId || prod.branchId);
          return resolved?.id === fromZoneObj.id;
        })
        .reduce((sum: number, b: any) => sum + Number(b.remainingQuantity || 0), 0);

      // Update primary product.warehouseZone only to canonicalize or shift if source zone is now empty
      if (prodPrimaryZone?.id === fromZoneObj.id && remainingInFromZone === 0) {
        await tx.product.update({
          where: { id: prod.id },
          data: {
            warehouseZone: toZoneObj.code,
            warehouseId: toZoneObj.id,
            warehouseName: toZoneObj.name,
            rackId: null,
            rackName: null,
            rackCode: null,
            lastUpdated: new Date(),
          },
        });
      }

      const refNo = `TR-${Date.now().toString().slice(-6)}`;
      const batchSummary =
        requestedBatchNo ||
        deductedChunks.map(c => c.batch.batchNo).filter(Boolean).join(', ') ||
        prod.batchNo ||
        null;
      const fromRackLabel =
        deductedChunks.map(c => c.batch.rackName).find(Boolean) || prod.rackName || null;

      const movBranchId =
        !isGlobalBranchFilter(input.branchId)
          ? input.branchId
          : prod.branchId || toZoneObj.branchId || fromZoneObj.branchId || null;
      const movBranchName =
        (!isGlobalBranchFilter(input.branchId) && input.branchName)
          ? input.branchName
          : prod.branchName || toZoneObj.branchName || fromZoneObj.branchName || null;

      const dbMov = await tx.stockMovement.create({
        data: {
          id: `mov-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          type: 'zone_transfer',
          sku: prod.sku,
          productName: prod.name,
          qtyDelta: qty,
          fromZone: fromZoneObj.code,
          toZone: toZoneObj.code,
          warehouseId: toZoneObj.id,
          warehouseName: toZoneObj.name,
          fromRackName: fromRackLabel,
          branchId: movBranchId,
          branchName: movBranchName,
          timestamp: new Date(),
          operator: input.operator || 'Store Operator',
          referenceNo: refNo,
          batchNo: batchSummary,
        },
      });

      await tx.auditLog.create({
        data: {
          id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          staffName: input.operator || 'Store Operator',
          role: input.operatorRole || 'Store Staff',
          branch: movBranchName || 'All Branches',
          branchId: movBranchId,
          action: 'Stock Zone Transfer',
          module: 'Inventory',
          referenceNo: refNo,
          details: `Transferred ${qty} unit(s) of ${prod.name} (${prod.sku}) from ${fromZoneObj.name} (${fromZoneObj.code}) to ${toZoneObj.name} (${toZoneObj.code})${batchSummary ? ` [Batch: ${batchSummary}]` : ''}`,
          timestamp: new Date(),
        },
      });

      const movement: StockMovement = {
        id: dbMov.id,
        type: dbMov.type as any,
        sku: dbMov.sku,
        productName: dbMov.productName,
        qtyDelta: dbMov.qtyDelta,
        fromZone: dbMov.fromZone || undefined,
        toZone: dbMov.toZone || undefined,
        warehouseId: dbMov.warehouseId || undefined,
        warehouseName: dbMov.warehouseName || undefined,
        fromRackName: dbMov.fromRackName || undefined,
        branchId: dbMov.branchId || undefined,
        branchName: dbMov.branchName || undefined,
        timestamp: dbMov.timestamp.toISOString(),
        operator: dbMov.operator || '',
        referenceNo: dbMov.referenceNo || '',
        batchNo: dbMov.batchNo || undefined,
      };

      return {
        movement,
        fromZoneCode: fromZoneObj.code,
        toZoneCode: toZoneObj.code,
        transferredQty: qty,
      };
    });
  } catch (error) {
    handlePrismaError('transferZoneStockService', error);
  }
}

export interface AdjustBatchStockInput {
  sku: string;
  zone: string;
  qtyDelta: number;
  reason?: string;
  batchNo?: string;
  operator?: string;
  operatorRole?: string;
  branchId?: string;
  branchName?: string;
}

export async function adjustBatchStockService(input: AdjustBatchStockInput): Promise<{
  movement: StockMovement;
  zoneCode: string;
  newStock: number;
}> {
  const cleanSku = (input.sku || '').trim();
  const qtyDelta = Math.trunc(Number(input.qtyDelta));
  const requestedBatchNo = (input.batchNo || '').trim();

  if (!cleanSku) throw makeValidationError('Product SKU is required.');
  if (!input.zone?.trim()) throw makeValidationError('Storage zone is required.');
  if (!Number.isFinite(qtyDelta) || qtyDelta === 0) {
    throw makeValidationError('Adjustment quantity delta must be a non-zero integer.');
  }

  try {
    const db = requireDatabase();
    await ensureBatchSchema(db);

    return await db.$transaction(async tx => {
      const dbZones = await tx.warehouseZone.findMany({ orderBy: { code: 'asc' } });
      const allZones = dbZones.map(mapPrismaZone);

      const prod = await tx.product.findFirst({
        where: {
          sku: { equals: cleanSku, mode: 'insensitive' },
          isDeleted: false,
        },
      });
      if (!prod) throw makeValidationError(`Product with SKU "${cleanSku}" was not found.`, 404);

      const zoneObj = findZoneForReference(input.zone, allZones, prod.branchId);
      if (!zoneObj) throw makeValidationError(`Storage zone "${input.zone}" does not exist.`);

      const activeBatches = await tx.inventoryBatch.findMany({
        where: {
          sku: { equals: prod.sku, mode: 'insensitive' },
          remainingQuantity: { gt: 0 },
        },
        orderBy: [{ receivedDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });

      const totalActiveBatchRem = activeBatches.reduce((sum: number, b: any) => sum + Number(b.remainingQuantity || 0), 0);
      const unbatchedRemainder = Math.max(0, Number(prod.stock || 0) - totalActiveBatchRem);
      const prodPrimaryZone = findZoneForReference(prod.warehouseZone, allZones, prod.branchId);

      let usedBatchNo = requestedBatchNo || prod.batchNo || undefined;
      let touchedLocation: { rackId?: string | null; rackName?: string | null; rackCode?: string | null } = {
        rackId: prod.rackId,
        rackName: prod.rackName,
        rackCode: prod.rackCode,
      };

      if (qtyDelta < 0) {
        const absDelta = Math.abs(qtyDelta);
        if (unbatchedRemainder > 0 && prodPrimaryZone?.id === zoneObj.id) {
          const legacyBatchNo =
            (prod.batchNo || '').trim() ||
            `BAT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
          const materialized = await tx.inventoryBatch.create({
            data: {
              id: `bat-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
              sku: prod.sku,
              batchNo: legacyBatchNo,
              receivedDate: new Date().toISOString().slice(0, 10),
              costPrice: Number(prod.cost) || 0,
              sellingPrice: Number(prod.price) || 0,
              totalQuantity: unbatchedRemainder,
              remainingQuantity: unbatchedRemainder,
              warehouseZone: zoneObj.code,
              warehouseId: zoneObj.id,
              warehouseName: zoneObj.name,
              rackId: prod.rackId || null,
              rackName: prod.rackName || null,
              rackCode: prod.rackCode || null,
              status: unbatchedRemainder > 5 ? 'in_stock' : 'low_stock',
              branchId: prod.branchId || zoneObj.branchId || null,
              branchName: prod.branchName || zoneObj.branchName || null,
            },
          });
          activeBatches.push(materialized);
        }

        let zoneBatches = activeBatches.filter((b: any) => {
          const resolved = findZoneForReference(b.warehouseZone || prod.warehouseZone, allZones, b.branchId || prod.branchId);
          return resolved?.id === zoneObj.id;
        });

        if (requestedBatchNo) {
          zoneBatches = zoneBatches.filter(
            (b: any) => (b.batchNo || '').trim().toLowerCase() === requestedBatchNo.toLowerCase()
          );
        }

        const availableInZone = zoneBatches.reduce((sum: number, b: any) => sum + Number(b.remainingQuantity || 0), 0);
        if (availableInZone < absDelta || Number(prod.stock || 0) < absDelta) {
          throw makeValidationError(
            `Insufficient stock in ${zoneObj.code} for deduction. Available: ${Math.min(availableInZone, Number(prod.stock || 0))}, requested: ${absDelta}.`
          );
        }

        let remToDeduct = absDelta;
        const touchedBatches: string[] = [];
        for (const zb of zoneBatches) {
          if (remToDeduct <= 0) break;
          const take = Math.min(remToDeduct, Number(zb.remainingQuantity));
          if (take <= 0) continue;
          const newRem = Number(zb.remainingQuantity) - take;
          await tx.inventoryBatch.update({
            where: { id: zb.id },
            data: {
              remainingQuantity: newRem,
              warehouseZone: zoneObj.code,
              warehouseId: zb.warehouseId || zoneObj.id,
              warehouseName: zb.warehouseName || zoneObj.name,
              status: newRem === 0 ? 'out_of_stock' : newRem <= 5 ? 'low_stock' : 'in_stock',
            },
          });
          if (zb.batchNo) touchedBatches.push(zb.batchNo);
          if (!touchedLocation.rackId && zb.rackId) {
            touchedLocation = { rackId: zb.rackId, rackName: zb.rackName, rackCode: zb.rackCode };
          }
          remToDeduct -= take;
        }
        if (touchedBatches.length > 0) usedBatchNo = touchedBatches.join(', ');
      } else {
        // Positive stock adjustment into zoneObj.code
        const allSkuBatches = await tx.inventoryBatch.findMany({
          where: { sku: { equals: prod.sku, mode: 'insensitive' } },
          orderBy: [{ receivedDate: 'desc' }, { createdAt: 'desc' }],
        });

        const matchingBatch = allSkuBatches.find((b: any) => {
          const bZone = b.warehouseZone
            ? findZoneForReference(b.warehouseZone, allZones, b.branchId || prod.branchId)
            : prodPrimaryZone;
          if (bZone?.id !== zoneObj.id) return false;
          if (requestedBatchNo) {
            return (b.batchNo || '').trim().toLowerCase() === requestedBatchNo.toLowerCase();
          }
          return true;
        });

        if (matchingBatch) {
          const newRem = Number(matchingBatch.remainingQuantity || 0) + qtyDelta;
          const newTotal = Math.max(newRem, Number(matchingBatch.totalQuantity || 0) + qtyDelta);
          await tx.inventoryBatch.update({
            where: { id: matchingBatch.id },
            data: {
              remainingQuantity: newRem,
              totalQuantity: newTotal,
              warehouseZone: zoneObj.code,
              warehouseId: matchingBatch.warehouseId || zoneObj.id,
              warehouseName: matchingBatch.warehouseName || zoneObj.name,
              status: newRem > 5 ? 'in_stock' : 'low_stock',
            },
          });
          usedBatchNo = matchingBatch.batchNo;
          touchedLocation = {
            rackId: matchingBatch.rackId || prod.rackId,
            rackName: matchingBatch.rackName || prod.rackName,
            rackCode: matchingBatch.rackCode || prod.rackCode,
          };
        } else {
          const newBatchNo =
            requestedBatchNo ||
            prod.batchNo ||
            `BAT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
          await tx.inventoryBatch.create({
            data: {
              id: `bat-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
              sku: prod.sku,
              batchNo: newBatchNo,
              receivedDate: new Date().toISOString().slice(0, 10),
              costPrice: Number(prod.cost) || 0,
              sellingPrice: Number(prod.price) || 0,
              totalQuantity: qtyDelta,
              remainingQuantity: qtyDelta,
              warehouseZone: zoneObj.code,
              warehouseId: zoneObj.id,
              warehouseName: zoneObj.name,
              rackId: prod.rackId || null,
              rackName: prod.rackName || null,
              rackCode: prod.rackCode || null,
              status: qtyDelta > 5 ? 'in_stock' : 'low_stock',
              branchId: prod.branchId || zoneObj.branchId || null,
              branchName: prod.branchName || zoneObj.branchName || null,
            },
          });
          usedBatchNo = newBatchNo;
        }
      }

      const newStock = Math.max(0, Number(prod.stock || 0) + qtyDelta);
      const newStatus = newStock === 0 ? 'out_of_stock' : newStock <= (prod.minStock || 5) ? 'low_stock' : 'in_stock';
      await tx.product.update({
        where: { id: prod.id },
        data: {
          stock: newStock,
          status: newStatus,
          ...(prod.stock <= 0 && qtyDelta > 0
            ? {
                warehouseZone: zoneObj.code,
                warehouseId: zoneObj.id,
                warehouseName: zoneObj.name,
              }
            : {}),
          lastUpdated: new Date(),
        },
      });

      const refNo = (input.reason || '').trim() || `ADJ-${Date.now().toString().slice(-6)}`;
      const movBranchId =
        !isGlobalBranchFilter(input.branchId)
          ? input.branchId
          : prod.branchId || zoneObj.branchId || null;
      const movBranchName =
        (!isGlobalBranchFilter(input.branchId) && input.branchName)
          ? input.branchName
          : prod.branchName || zoneObj.branchName || null;

      const dbMov = await tx.stockMovement.create({
        data: {
          id: `mov-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          type: 'shrinkage_adjustment',
          sku: prod.sku,
          productName: prod.name,
          qtyDelta,
          fromZone: qtyDelta < 0 ? zoneObj.code : null,
          toZone: qtyDelta > 0 ? zoneObj.code : null,
          warehouseId: zoneObj.id,
          warehouseName: zoneObj.name,
          rackId: touchedLocation.rackId || null,
          rackName: touchedLocation.rackName || null,
          rackCode: touchedLocation.rackCode || null,
          fromRackName: qtyDelta < 0 ? (touchedLocation.rackName || null) : null,
          toRackName: qtyDelta > 0 ? (touchedLocation.rackName || null) : null,
          branchId: movBranchId,
          branchName: movBranchName,
          timestamp: new Date(),
          operator: input.operator || 'Store Operator',
          referenceNo: refNo,
          batchNo: usedBatchNo || null,
        },
      });

      await tx.auditLog.create({
        data: {
          id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          staffName: input.operator || 'Store Operator',
          role: input.operatorRole || 'Store Staff',
          branch: movBranchName || 'All Branches',
          branchId: movBranchId,
          action: 'Stock Adjustment',
          module: 'Inventory',
          referenceNo: refNo,
          details: `Adjusted ${prod.name} (${prod.sku}) by ${qtyDelta > 0 ? `+${qtyDelta}` : qtyDelta} unit(s) in ${zoneObj.name} (${zoneObj.code})${touchedLocation.rackName ? ` / Rack ${touchedLocation.rackName}` : ''}. Reason: ${refNo}`,
          timestamp: new Date(),
        },
      });

      return {
        movement: {
          id: dbMov.id,
          type: dbMov.type as any,
          sku: dbMov.sku,
          productName: dbMov.productName,
          qtyDelta: dbMov.qtyDelta,
          fromZone: dbMov.fromZone || undefined,
          toZone: dbMov.toZone || undefined,
          warehouseId: dbMov.warehouseId || undefined,
          warehouseName: dbMov.warehouseName || undefined,
          rackId: dbMov.rackId || undefined,
          rackName: dbMov.rackName || undefined,
          rackCode: dbMov.rackCode || undefined,
          fromRackName: dbMov.fromRackName || undefined,
          toRackName: dbMov.toRackName || undefined,
          branchId: dbMov.branchId || undefined,
          branchName: dbMov.branchName || undefined,
          timestamp: dbMov.timestamp.toISOString(),
          operator: dbMov.operator || '',
          referenceNo: dbMov.referenceNo || '',
          batchNo: dbMov.batchNo || undefined,
        },
        zoneCode: zoneObj.code,
        newStock,
      };
    });
  } catch (error) {
    handlePrismaError('adjustBatchStockService', error);
  }
}

export async function updateBatchPricingService(
  id: string,
  updates: { sellingPrice?: number; costPrice?: number; edition?: string; operator?: string; operatorRole?: string }
): Promise<InventoryBatch | null> {
  if (!id || !id.trim()) {
    throw makeValidationError('Batch ID is required.');
  }

  const nextSelling =
    updates.sellingPrice !== undefined ? Number(updates.sellingPrice) : undefined;
  const nextCost =
    updates.costPrice !== undefined ? Number(updates.costPrice) : undefined;

  if (nextSelling !== undefined && (!Number.isFinite(nextSelling) || nextSelling < 0)) {
    throw makeValidationError('Selling price must be a non-negative number.');
  }
  if (nextCost !== undefined && (!Number.isFinite(nextCost) || nextCost < 0)) {
    throw makeValidationError('Cost price must be a non-negative number.');
  }

  try {
    const db = requireDatabase();
    await ensureBatchSchema(db);

    const updatedBatch = await db.$transaction(async tx => {
      const existing = await tx.inventoryBatch.findUnique({ where: { id } });
      if (!existing) return null;

      const saved = await tx.inventoryBatch.update({
        where: { id },
        data: {
          ...(nextSelling !== undefined ? { sellingPrice: nextSelling } : {}),
          ...(nextCost !== undefined ? { costPrice: nextCost } : {}),
          ...(updates.edition !== undefined ? { edition: updates.edition.trim() || null } : {}),
        },
      });

      // Sync linked barcode print labels for this batch
      await tx.barcodeRecord.updateMany({
        where: {
          OR: [
            { batchId: saved.id },
            {
              sku: { equals: saved.sku, mode: 'insensitive' },
              batchNo: saved.batchNo,
            },
          ],
        },
        data: {
          ...(nextSelling !== undefined ? { sellingPrice: nextSelling } : {}),
          ...(nextCost !== undefined ? { purchaseCost: nextCost } : {}),
        },
      });

      // If this batch is the current active FIFO batch (or latest batch when all depleted), sync Product master price/cost
      const activeFifo = await tx.inventoryBatch.findFirst({
        where: {
          sku: { equals: saved.sku, mode: 'insensitive' },
          remainingQuantity: { gt: 0 },
        },
        orderBy: [{ receivedDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
      const fallbackLatest = !activeFifo
        ? await tx.inventoryBatch.findFirst({
            where: { sku: { equals: saved.sku, mode: 'insensitive' } },
            orderBy: [{ receivedDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
          })
        : null;

      const authoritativeBatch = activeFifo || fallbackLatest;
      if (authoritativeBatch && authoritativeBatch.id === saved.id) {
        await tx.product.updateMany({
          where: { sku: { equals: saved.sku, mode: 'insensitive' } },
          data: {
            ...(nextSelling !== undefined ? { price: nextSelling } : {}),
            ...(nextCost !== undefined ? { cost: nextCost } : {}),
            batchNo: saved.batchNo,
            lastUpdated: new Date(),
          },
        });
      }

      await tx.auditLog.create({
        data: {
          id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          staffName: updates.operator || 'Administrator',
          role: updates.operatorRole || 'Admin',
          branch: saved.branchName || 'All Branches',
          branchId: saved.branchId || null,
          action: 'Batch Pricing Updated',
          module: 'Inventory',
          referenceNo: saved.batchNo,
          details: `Updated batch ${saved.batchNo} (${saved.sku}) pricing${nextSelling !== undefined ? ` • Sell: ₹${nextSelling}` : ''}${nextCost !== undefined ? ` • Cost: ₹${nextCost}` : ''}.`,
          timestamp: new Date(),
        },
      });

      return saved;
    }, { maxWait: 10000, timeout: 30000 });

    return updatedBatch ? mapBatchRecord(updatedBatch) : null;
  } catch (error) {
    handlePrismaError('updateBatchPricingService', error);
  }
}
