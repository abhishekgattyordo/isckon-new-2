import { requireDatabase, handlePrismaError } from '../prisma';
import { POSOrder } from '../../types';
import { deductBatchesInTransaction } from './batchService';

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

export async function getOrders(branchId?: string): Promise<POSOrder[]> {
  try {
    const db = requireDatabase();
    const whereClause: any = {};
    if (branchId && branchId !== '*') {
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

export async function createOrder(orderData: any): Promise<POSOrder> {
  const newOrder: POSOrder = {
    ...orderData,
    id: orderData.id || `ord-${Date.now()}`,
    orderNumber: orderData.orderNumber || `#AR-${Math.floor(1000 + Math.random() * 9000)}`,
    timestamp: orderData.timestamp || 'Just now',
  };

  try {
    const db = requireDatabase();
    const dbOrder = await db.$transaction(async tx => {
      if (newOrder.items && Array.isArray(newOrder.items)) {
        for (const cartItem of newOrder.items) {
          const prod = await tx.product.findFirst({
            where: {
              OR: [
                { id: cartItem.product?.id },
                { sku: cartItem.product?.sku },
              ],
            },
          });
          if (prod && prod.stock < Number(cartItem.quantity)) {
            const err: any = new Error(
              `Insufficient stock for ${prod.name || prod.sku}. Available: ${prod.stock}, requested: ${cartItem.quantity}`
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
          branchId: newOrder.branchId,
          branchName: newOrder.branchName,
          customerPhone: newOrder.customerPhone,
          customerName: newOrder.customerName,
          salesTag: newOrder.salesTag,
          upiId: newOrder.upiId,
          stallId: (newOrder as any).stallId,
          stallName: (newOrder as any).stallName,
          eventId: (newOrder as any).eventId,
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

      if (newOrder.items && Array.isArray(newOrder.items)) {
        const batchDeductionItems = newOrder.items.map(item => ({
          sku: item.product.sku,
          quantity: Number(item.quantity),
          batchId: item.batchId || undefined,
        }));
        await deductBatchesInTransaction(tx, batchDeductionItems);

        for (const cartItem of newOrder.items) {
          const prod = await tx.product.findFirst({
            where: {
              OR: [
                { id: cartItem.product?.id },
                { sku: cartItem.product?.sku },
              ],
            },
          });
          if (prod) {
            const newStock = Math.max(0, prod.stock - Number(cartItem.quantity));
            await tx.product.update({
              where: { id: prod.id },
              data: {
                stock: newStock,
                status: newStock === 0 ? 'out_of_stock' : newStock <= (prod.minStock || 5) ? 'low_stock' : 'in_stock',
                lastUpdated: new Date(),
              },
            });
          }
        }
      }

      return createdOrder;
    });

    return mapOrder(dbOrder);
  } catch (error) {
    handlePrismaError('createOrder', error);
  }
}
