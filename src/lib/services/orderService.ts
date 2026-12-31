import { requireDatabase, handlePrismaError } from '../prisma';
import { POSOrder } from '../../types';
import { deductBatchesInTransaction, isGlobalBranchFilter, buildBranchMatchFilter } from './batchService';
import { archiveToRecycleBin, ensureRecycleBinSchema } from './recycleArchive';
import { ensureLocationColumnsSchema } from './zoneService';

function mapOrder(o: any): POSOrder {
  return {
    ...o,
    paymentMethod: o.paymentMethod as any,
    branchId: o.branchId || undefined,
    branchName: o.branchName || undefined,
    items: (o.items || []).map((i: any) => ({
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
  } as unknown as POSOrder;
}

export async function getOrders(
  branchId?: string,
  actor?: { userId?: string; email?: string; role?: string }
): Promise<POSOrder[]> {
  try {
    const db = requireDatabase();
    const roleLower = (actor?.role || '').toLowerCase().trim();
    const isAdmin =
      roleLower === 'super admin' ||
      roleLower === 'administrator' ||
      roleLower === 'system admin' ||
      roleLower === 'branch admin' ||
      roleLower === 'store manager';
    const isEventStaff =
      roleLower === 'event staff / stall manager' ||
      roleLower === 'event staff' ||
      roleLower === 'stall manager' ||
      roleLower.includes('event staff') ||
      roleLower.includes('stall manager');

    const whereClause: any = { isDeleted: false };

    if (actor && isEventStaff && !isAdmin) {
      const stallOr: any[] = [];
      if (actor.userId) stallOr.push({ managerId: actor.userId });
      if (actor.email) stallOr.push({ managerEmail: { equals: actor.email.trim(), mode: 'insensitive' } });
      if (stallOr.length === 0) return [];
      const ownedStalls = await db.eventStall.findMany({
        where: { OR: stallOr },
        select: { id: true },
      });
      const stallIds = ownedStalls.map(s => s.id);
      if (stallIds.length === 0) return [];
      whereClause.stallId = { in: stallIds };
    } else if (!isGlobalBranchFilter(branchId)) {
      whereClause.OR = [
        { branchId },
        { branchId: branchId === 'branch-bangalore' ? 'BLR-05' : branchId === 'BLR-05' ? 'branch-bangalore' : branchId },
        { branchId: branchId === 'branch-mangalore' ? 'IXE-06' : branchId === 'IXE-06' ? 'branch-mangalore' : branchId },
      ];
    }

    const dbOrders = await db.pOSOrder.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      include: { items: true },
      orderBy: { orderNumber: 'desc' },
    });

    return dbOrders.map(mapOrder);
  } catch (error) {
    handlePrismaError('getOrders', error);
  }
}

export async function createOrder(
  orderData: any,
  actor?: { userId?: string; email?: string; role?: string }
): Promise<POSOrder> {
  const newOrder: POSOrder = {
    ...orderData,
    id: orderData.id || `ord-${Date.now()}`,
    orderNumber: orderData.orderNumber || `#AR-${Math.floor(1000 + Math.random() * 9000)}`,
    timestamp: orderData.timestamp || 'Just now',
  };

  const stallId = typeof (newOrder as any).stallId === 'string' && (newOrder as any).stallId.trim()
    ? (newOrder as any).stallId.trim()
    : undefined;
  const eventId = typeof (newOrder as any).eventId === 'string' && (newOrder as any).eventId.trim()
    ? (newOrder as any).eventId.trim()
    : undefined;
  const isStallOrder = Boolean(stallId || eventId);

  try {
    const db = requireDatabase();
    await ensureLocationColumnsSchema(db);
    const dbOrder = await db.$transaction(async tx => {
      if (isStallOrder) {
        let targetEventId = eventId;
        if (stallId && !targetEventId) {
          const stallRow = await tx.eventStall.findUnique({
            where: { id: stallId },
            select: { eventId: true, managerId: true, managerEmail: true },
          });
          if (stallRow) targetEventId = stallRow.eventId;
        }

        const actorRoleLower = (actor?.role || '').toLowerCase().trim();
        const isActorAdmin =
          actorRoleLower === 'super admin' ||
          actorRoleLower === 'administrator' ||
          actorRoleLower === 'system admin' ||
          actorRoleLower === 'branch admin' ||
          actorRoleLower === 'store manager';

        let authorizedStallIds: string[] = [];
        if (actor && !isActorAdmin) {
          const actorEmail = (actor.email || '').trim().toLowerCase();
          const stallOr: any[] = [];
          if (actor.userId) stallOr.push({ managerId: actor.userId });
          if (actorEmail) stallOr.push({ managerEmail: { equals: actorEmail, mode: 'insensitive' } });
          if (stallOr.length === 0) {
            const err: any = new Error('Forbidden: Stall assignment could not be verified.');
            err.status = 403;
            throw err;
          }
          const ownedStalls = await tx.eventStall.findMany({
            where: {
              ...(targetEventId ? { eventId: targetEventId } : {}),
              OR: stallOr,
            },
            select: { id: true },
          });
          authorizedStallIds = ownedStalls.map(s => s.id);
          if (stallId && !authorizedStallIds.includes(stallId)) {
            const err: any = new Error('Forbidden: You are not assigned to this stall.');
            err.status = 403;
            throw err;
          }
        }

        let booksQty = 0;
        let booksRev = 0;
        let giftsQty = 0;
        let giftsRev = 0;
        const txItems: any[] = [];

        if (newOrder.items && Array.isArray(newOrder.items)) {
          for (const cartItem of newOrder.items) {
            const qty = Math.max(0, Number(cartItem.quantity || 0));
            const sku = (cartItem.product?.sku || '').trim();
            if (qty <= 0 || !sku) continue;

            const allocWhere: any = {
              ...(targetEventId ? { eventId: targetEventId } : {}),
              ...(stallId ? { stallId } : {}),
              sku: { equals: sku, mode: 'insensitive' },
            };
            if (!stallId && actor && !isActorAdmin) {
              allocWhere.stallId = { in: authorizedStallIds };
            }

            const alloc = await tx.eventAllocation.findFirst({
              where: allocWhere,
              orderBy: { createdAt: 'asc' },
            });

            if (!alloc) {
              const err: any = new Error(
                `Product "${cartItem.product?.name || sku}" is not allocated to this stall.`
              );
              err.status = 400;
              throw err;
            }

            const remaining = Math.max(
              0,
              Number(alloc.allocatedQty) -
                Number(alloc.soldQty || 0) -
                Number(alloc.damagedQty || 0) -
                Number(alloc.returnedQty || 0)
            );
            if (remaining < qty) {
              const err: any = new Error(
                `Insufficient stall stock for ${alloc.productName || alloc.sku}. Available: ${remaining}, requested: ${qty}`
              );
              err.status = 400;
              throw err;
            }

            await tx.eventAllocation.update({
              where: { id: alloc.id },
              data: { soldQty: { increment: qty } },
            });

            const unitPrice = Number(cartItem.sellingPrice ?? cartItem.product?.price ?? alloc.price ?? 0);
            const discPct = Number(cartItem.discountPercent || 0);
            const lineTotal = unitPrice * qty * (1 - discPct / 100);
            const catLower = (alloc.category || cartItem.product?.category || '').toLowerCase();
            if (catLower.includes('book') || catLower.includes('scripture')) {
              booksQty += qty;
              booksRev += lineTotal;
            } else {
              giftsQty += qty;
              giftsRev += lineTotal;
            }

            txItems.push({
              sku: alloc.sku,
              name: cartItem.product?.name || alloc.productName,
              quantity: qty,
              price: unitPrice,
              discountPercent: discPct,
              total: lineTotal,
            });
          }
        }

        const createdOrder = await tx.pOSOrder.create({
          data: {
            id: newOrder.id,
            orderNumber: newOrder.orderNumber,
            subtotal: Number(newOrder.subtotal),
            discountAmount: Number(newOrder.discountAmount || 0),
            taxAmount: Number(newOrder.taxAmount || 0),
            total: Number(newOrder.total),
            paymentMethod: newOrder.paymentMethod,
            timestamp: newOrder.timestamp,
            cashierName: newOrder.cashierName,
            branchId: newOrder.branchId,
            branchName: newOrder.branchName,
            customerPhone: newOrder.customerPhone,
            customerName: newOrder.customerName,
            salesTag: newOrder.salesTag,
            upiId: newOrder.upiId,
            stallId,
            stallName: (newOrder as any).stallName,
            eventId: targetEventId,
            items: {
              create: (newOrder.items || []).map(item => ({
                productId: item.product.id,
                productSku: item.product.sku,
                productName: item.product.name,
                productCategory: item.product.category,
                productPrice: Number(item.sellingPrice ?? item.product.price),
                quantity: Number(item.quantity),
                discountPercent: Number(item.discountPercent || 0),
                customNote: item.customNote,
              })),
            },
          },
          include: { items: true },
        });

        if (targetEventId) {
          const existingEvtTx = await tx.eventTransaction.findFirst({
            where: { eventId: targetEventId, orderNumber: newOrder.orderNumber },
          });
          if (!existingEvtTx) {
            await tx.eventTransaction.create({
              data: {
                id: `etx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                eventId: targetEventId,
                orderNumber: newOrder.orderNumber,
                items: txItems as any,
                subtotal: Number(newOrder.subtotal),
                taxAmount: Number(newOrder.taxAmount || 0),
                discountAmount: Number(newOrder.discountAmount || 0),
                total: Number(newOrder.total),
                paymentMethod: newOrder.paymentMethod === 'card' ? 'cash' : newOrder.paymentMethod,
                timestamp: new Date(),
                cashierName: newOrder.cashierName || 'Stall Manager',
              },
            });

            await tx.salesEvent.update({
              where: { id: targetEventId },
              data: {
                currentRevenue: { increment: Number(newOrder.total || 0) },
                booksSoldQty: { increment: booksQty },
                booksSoldRevenue: { increment: booksRev },
                giftsSoldQty: { increment: giftsQty },
                giftsSoldRevenue: { increment: giftsRev },
              },
            });
          }
        }

        return createdOrder;
      }

      let effectiveOrderBranchId = (newOrder.branchId || '').trim();
      let effectiveOrderBranchName = (newOrder.branchName || '').trim();
      if (!effectiveOrderBranchId || effectiveOrderBranchId === 'all-branches') {
        const defaultBranch = await tx.branch.findFirst({
          where: { status: 'active' },
          orderBy: [{ isMain: 'desc' }, { name: 'asc' }],
          select: { id: true, name: true },
        });
        if (defaultBranch) {
          effectiveOrderBranchId = defaultBranch.id;
          if (!effectiveOrderBranchName) effectiveOrderBranchName = defaultBranch.name;
        } else {
          effectiveOrderBranchId = '';
        }
      }

      const branchFilters = effectiveOrderBranchId ? buildBranchMatchFilter(effectiveOrderBranchId) : [];

      // Standard central store order: validate and deduct central product & FIFO batch stock
      const resolvedProdByIndex = new Map<number, any>();
      const requestedQtyByProdId = new Map<string, number>();

      if (newOrder.items && Array.isArray(newOrder.items)) {
        for (let idx = 0; idx < newOrder.items.length; idx++) {
          const cartItem = newOrder.items[idx];
          const qty = Math.max(0, Number(cartItem.quantity || 0));
          const rawId = (cartItem.product?.id || '').trim();
          const rawSku = (cartItem.product?.sku || '').trim();

          const orFilters: any[] = [];
          if (rawId) orFilters.push({ id: rawId });
          if (rawSku) orFilters.push({ sku: { equals: rawSku, mode: 'insensitive' } });

          const prod = orFilters.length > 0
            ? await tx.product.findFirst({
                where: {
                  isDeleted: false,
                  OR: orFilters,
                },
              })
            : null;

          if (!prod) {
            const err: any = new Error(
              `Product "${cartItem.product?.name || rawSku || rawId}" was not found in central inventory.`
            );
            err.status = 404;
            throw err;
          }

          resolvedProdByIndex.set(idx, prod);
          const cumulativeRequested = (requestedQtyByProdId.get(prod.id) || 0) + qty;
          requestedQtyByProdId.set(prod.id, cumulativeRequested);

          const batchWhere: any = {
            sku: { equals: prod.sku, mode: 'insensitive' },
            remainingQuantity: { gt: 0 },
          };
          if (branchFilters.length > 0) {
            batchWhere.OR = [...branchFilters, { branchId: null }];
          }

          const activeBatchesCheck = await tx.inventoryBatch.findMany({
            where: batchWhere,
          });
          const trueAvailableStock = activeBatchesCheck.reduce((sum: number, b: any) => sum + Number(b.remainingQuantity || 0), 0);

          if (trueAvailableStock < cumulativeRequested) {
            const err: any = new Error(
              `Insufficient branch stock for ${prod.name || prod.sku}. Available: ${trueAvailableStock}, requested: ${cumulativeRequested}`
            );
            err.status = 400;
            throw err;
          }
        }
      }

      const createdOrder = await tx.pOSOrder.create({
        data: {
          id: newOrder.id,
          orderNumber: newOrder.orderNumber,
          subtotal: Number(newOrder.subtotal),
          discountAmount: Number(newOrder.discountAmount || 0),
          taxAmount: Number(newOrder.taxAmount || 0),
          total: Number(newOrder.total),
          paymentMethod: newOrder.paymentMethod,
          timestamp: newOrder.timestamp,
          cashierName: newOrder.cashierName,
          branchId: effectiveOrderBranchId || null,
          branchName: effectiveOrderBranchName || null,
          customerPhone: newOrder.customerPhone,
          customerName: newOrder.customerName,
          salesTag: newOrder.salesTag,
          upiId: newOrder.upiId,
          stallId: undefined,
          stallName: undefined,
          eventId: undefined,
          items: {
            create: (newOrder.items || []).map((item, idx) => {
              const resolved = resolvedProdByIndex.get(idx);
              return {
                productId: resolved?.id || item.product.id,
                productSku: resolved?.sku || item.product.sku,
                productName: item.product.name || resolved?.name || 'Item',
                productCategory: item.product.category || resolved?.category || 'General',
                productPrice: Number(item.sellingPrice ?? item.product.price),
                quantity: Number(item.quantity),
                discountPercent: Number(item.discountPercent || 0),
                customNote: item.customNote,
              };
            }),
          },
        },
        include: { items: true },
      });

      if (newOrder.items && Array.isArray(newOrder.items)) {
        const batchDeductionItems = newOrder.items.map((item, idx) => {
          const resolved = resolvedProdByIndex.get(idx);
          return {
            sku: resolved?.sku || item.product.sku,
            quantity: Number(item.quantity),
            batchId: item.batchId || undefined,
          };
        });
        const deductedLocations = await deductBatchesInTransaction(
          tx,
          batchDeductionItems,
          effectiveOrderBranchId
        );

        for (let idx = 0; idx < newOrder.items.length; idx++) {
          const cartItem = newOrder.items[idx];
          const prod = resolvedProdByIndex.get(idx);
          if (!prod) continue;

          const qty = Math.max(0, Number(cartItem.quantity || 0));
          const loc = deductedLocations.get((prod.sku || '').trim().toUpperCase());

          const postBatches = await tx.inventoryBatch.findMany({
            where: {
              sku: { equals: prod.sku, mode: 'insensitive' },
              remainingQuantity: { gt: 0 },
            },
          });
          const trueStock = postBatches.reduce((sum: number, b: any) => sum + Number(b.remainingQuantity || 0), 0);

          await tx.product.update({
            where: { id: prod.id },
            data: {
              stock: trueStock,
              status: trueStock === 0 ? 'out_of_stock' : trueStock <= (prod.minStock || 5) ? 'low_stock' : 'in_stock',
              lastUpdated: new Date(),
            },
          });

          if (qty > 0) {
            await tx.stockMovement.create({
              data: {
                id: `mov-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 8)}`,
                sku: prod.sku,
                productName: prod.name,
                type: 'pos_sale',
                qtyDelta: -qty,
                fromZone: prod.warehouseZone || undefined,
                warehouseId: loc?.warehouseId || prod.warehouseId || null,
                warehouseName: loc?.warehouseName || prod.warehouseName || null,
                rackId: loc?.rackId || prod.rackId || null,
                rackName: loc?.rackName || prod.rackName || null,
                rackCode: loc?.rackCode || prod.rackCode || null,
                fromRackName: loc?.rackName || prod.rackName || null,
                operator: newOrder.cashierName || 'Cashier',
                referenceNo: newOrder.orderNumber,
                batchNo: loc?.batchNo || prod.batchNo || undefined,
                branchId: prod.branchId || effectiveOrderBranchId || null,
                branchName: prod.branchName || effectiveOrderBranchName || null,
              },
            });
          }
        }
      }

      return createdOrder;
    }, { maxWait: 10000, timeout: 30000 });

    return mapOrder(dbOrder);
  } catch (error) {
    handlePrismaError('createOrder', error);
  }
}

export async function softDeleteOrderService(id: string, deletedBy = 'System User'): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.pOSOrder.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!existing) return false;

      const now = new Date();
      await archiveToRecycleBin(tx, {
        entityType: 'order',
        entityId: existing.id,
        entityName: `Order ${existing.orderNumber}`,
        deletedData: mapOrder({ ...existing, isDeleted: true, deletedAt: now, deletedBy }),
        deletedBy,
        deletedAt: now,
      });

      await tx.pOSOrder.update({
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
    handlePrismaError('softDeleteOrderService', error);
  }
}

export async function restoreOrderService(id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.pOSOrder.findUnique({ where: { id } });
      if (!existing) return false;

      await tx.pOSOrder.update({
        where: { id },
        data: {
          isDeleted: false,
          deletedAt: null,
          deletedBy: null,
        },
      });

      await tx.recycleBin.deleteMany({
        where: { entityType: 'order', entityId: id },
      });
      return true;
    });
  } catch (error) {
    handlePrismaError('restoreOrderService', error);
  }
}

export async function permanentDeleteOrderService(id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.pOSOrder.findUnique({ where: { id } });
      const binEntry = await tx.recycleBin.findFirst({
        where: { entityType: 'order', entityId: id },
      });
      if (!existing && !binEntry) return false;

      if (existing) {
        await tx.pOSOrder.delete({ where: { id } });
      }
      await tx.recycleBin.deleteMany({
        where: { entityType: 'order', entityId: id },
      });
      return true;
    });
  } catch (error) {
    handlePrismaError('permanentDeleteOrderService', error);
  }
}
