import { requireDatabase, handlePrismaError } from '../prisma';
import { InventoryBatch } from '../../types';

export async function getBatches(includeOutOfStock = true, branchId?: string): Promise<InventoryBatch[]> {
  try {
    const db = requireDatabase();
    const whereClause: any = {};
    if (!includeOutOfStock) {
      whereClause.remainingQuantity = { gt: 0 };
    }
    if (branchId && branchId !== '*') {
      whereClause.OR = [
        { branchId },
        { branchId: branchId === 'branch-bangalore' ? 'BLR-05' : branchId === 'BLR-05' ? 'branch-bangalore' : branchId },
        { branchId: branchId === 'branch-mangalore' ? 'IXE-06' : branchId === 'IXE-06' ? 'branch-mangalore' : branchId },
      ];
    }

    const dbBatches = await db.inventoryBatch.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      orderBy: [
        { receivedDate: 'asc' },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });

    return dbBatches.map(b => ({
      id: b.id,
      sku: b.sku,
      batchNo: b.batchNo,
      receivedDate: b.receivedDate,
      edition: b.edition || undefined,
      costPrice: Number(b.costPrice),
      sellingPrice: Number(b.sellingPrice),
      totalQuantity: b.totalQuantity,
      remainingQuantity: b.remainingQuantity,
      status: b.status as any,
      grnNumber: b.grnNumber || undefined,
      branchId: b.branchId || undefined,
      branchName: b.branchName || undefined,
      createdAt: b.createdAt ? b.createdAt.toISOString() : undefined,
    }));
  } catch (error) {
    handlePrismaError('getBatches', error);
  }
}

export async function getActiveBatchesForSku(sku: string): Promise<InventoryBatch[]> {
  if (!sku) return [];
  const normSku = sku.trim().toUpperCase();

  try {
    const db = requireDatabase();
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

    return dbBatches.map(b => ({
      id: b.id,
      sku: b.sku,
      batchNo: b.batchNo,
      receivedDate: b.receivedDate,
      edition: b.edition || undefined,
      costPrice: Number(b.costPrice),
      sellingPrice: Number(b.sellingPrice),
      totalQuantity: b.totalQuantity,
      remainingQuantity: b.remainingQuantity,
      status: b.status as any,
      grnNumber: b.grnNumber || undefined,
      branchId: b.branchId || undefined,
      branchName: b.branchName || undefined,
      createdAt: b.createdAt ? b.createdAt.toISOString() : undefined,
    }));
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

export async function deductBatchesInTransaction(
  tx: any,
  items: { sku: string; quantity: number; batchId?: string }[]
): Promise<void> {
  for (const item of items) {
    let remainingToDeduct = item.quantity;
    const normSku = (item.sku || '').trim().toUpperCase();

    if (item.batchId) {
      const specificBatch = await tx.inventoryBatch.findUnique({
        where: { id: item.batchId },
      });
      if (specificBatch && specificBatch.remainingQuantity > 0) {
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
      const activeBatches = await tx.inventoryBatch.findMany({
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

      for (const batch of activeBatches) {
        if (remainingToDeduct <= 0) break;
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
}
