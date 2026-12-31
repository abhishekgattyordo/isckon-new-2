import { requireDatabase, isDbUnreachableError, handlePrismaError } from '../prisma';
import { Product } from '../../types';
import { generateEan13Barcode } from '../barcodeUtils';
import { getEventAllocations } from './eventService';
import { archiveToRecycleBin, ensureRecycleBinSchema } from './recycleArchive';
import { ensureBatchSchema, isGlobalBranchFilter, buildBranchMatchFilter } from './batchService';
import {
  mapPrismaZone,
  ensureLocationColumnsSchema,
  resolveAndValidateWarehouseRackInTx,
} from './zoneService';
import { findZoneForReference } from '../warehouseUtils';

export async function ensureProductSchema(client?: any): Promise<void> {
  await ensureLocationColumnsSchema(client);
}

export interface ProductQueryOptions {
  includeDeleted?: boolean;
  branchId?: string;
  search?: string;
  page?: number;
  limit?: number;
  userId?: string;
  userEmail?: string;
  userRole?: string;
  stallId?: string;
  eventId?: string;
}

function normalizeTags(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapPrismaProduct(
  p: any,
  batchInfo?: {
    price?: number;
    batchNo: string;
    warehouseId?: string;
    warehouseName?: string;
    rackId?: string;
    rackName?: string;
    rackCode?: string;
  },
  fallbackZone?: { id?: string; name?: string }
): Product {
  const bId = p.branchId || (
    p.sku?.startsWith('MGL-') || p.warehouseZone?.includes('Mangalore') ? 'branch-mangalore' :
    p.sku?.startsWith('BLR-') || p.warehouseZone?.includes('Bangalore') ? 'branch-bangalore' :
    p.sku?.startsWith('VRN-') || p.warehouseZone?.includes('Vrindavan') ? 'branch-vrindavan-store' :
    p.sku?.startsWith('BOM-') || p.warehouseZone?.includes('Mumbai') ? 'branch-mumbai-juhu' :
    p.sku?.startsWith('DEL-') || p.warehouseZone?.includes('Delhi') ? 'branch-delhi-glory' :
    ''
  );
  const bName = p.branchName || (
    bId === 'branch-mangalore' ? 'Mangalore ISKCON Jagannath Mandir' :
    bId === 'branch-bangalore' ? 'Bangalore ISKCON Sri Radha Krishna Temple' :
    bId === 'branch-vrindavan-store' ? 'Vrindavan Krishna Balaram Mandir' :
    bId === 'branch-mumbai-juhu' ? 'Mumbai Juhu Hare Krishna Land' :
    bId === 'branch-delhi-glory' ? 'Delhi Glory of India Centre' :
    ''
  );

  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    category: p.category,
    subcategory: p.subcategory || undefined,
    unit: p.unit || 'PCS',
    price: (p.price !== undefined && p.price !== null && Number(p.price) > 0) ? Number(p.price) : (batchInfo?.price ? Number(batchInfo.price) : 0),
    cost: Number(p.cost),
    taxRate: p.taxRate !== undefined && p.taxRate !== null ? Number(p.taxRate) : undefined,
    hsnCode: p.hsnCode || undefined,
    stock: p.stock,
    minStock: p.minStock,
    warehouseZone: p.warehouseZone,
    warehouseId: p.warehouseId || batchInfo?.warehouseId || fallbackZone?.id || undefined,
    warehouseName: p.warehouseName || batchInfo?.warehouseName || fallbackZone?.name || undefined,
    rackId: p.rackId || batchInfo?.rackId || undefined,
    rackName: p.rackName || batchInfo?.rackName || undefined,
    rackCode: p.rackCode || batchInfo?.rackCode || undefined,
    batchNo: batchInfo ? batchInfo.batchNo : (p.batchNo || ''),
    barcode: p.barcode || '',
    imageUrl: p.imageUrl || '',
    status: p.status as any,
    lastUpdated: p.lastUpdated ? p.lastUpdated.toISOString() : new Date().toISOString(),
    supplier: p.supplier || '',
    supplierId: p.supplierId || undefined,
    rating: Number(p.rating || 5),
    description: p.description || undefined,
    tags: normalizeTags(p.tags),
    branchId: bId,
    branchName: bName,
    isDeleted: Boolean(p.isDeleted),
    deletedAt: p.deletedAt ? p.deletedAt.toISOString() : undefined,
    deletedBy: p.deletedBy || undefined,
  };
}

async function filterByStallManifest(
  prods: Product[],
  opts: { userId?: string; userEmail?: string; userRole?: string; stallId?: string; eventId?: string }
): Promise<Product[]> {
  const { userId, userEmail, userRole, stallId, eventId } = opts;
  if (!userId && !userEmail && !stallId && !eventId) {
    return prods;
  }

  let effectiveRole = userRole;
  const db = requireDatabase();
  if (!effectiveRole && (userId || userEmail)) {
    const cleanEmail = (userEmail || '').trim().toLowerCase();
    const dbUser = await db.user.findFirst({
      where: {
        isDeleted: false,
        ...(userId ? { id: userId } : { email: { equals: cleanEmail, mode: 'insensitive' } }),
      },
      select: { role: true },
    });
    effectiveRole = dbUser?.role;
  }

  const normRole = (effectiveRole || '').toLowerCase().trim();
  const isAdmin =
    normRole === 'super admin' ||
    normRole === 'administrator' ||
    normRole === 'system admin' ||
    normRole === 'branch admin' ||
    normRole === 'store manager';
  const isEventStaff =
    normRole === 'event staff / stall manager' ||
    normRole === 'event staff' ||
    normRole === 'stall manager' ||
    normRole.includes('event staff') ||
    normRole.includes('stall manager');

  if ((isAdmin || !isEventStaff) && !stallId) {
    return prods;
  }

  const targetAllocations = await getEventAllocations(
    eventId,
    { userId, email: userEmail, role: effectiveRole },
    undefined,
    stallId
  );

  if (stallId || isEventStaff) {
    if (!targetAllocations || targetAllocations.length === 0) {
      return [];
    }

    const prodBySku = new Map<string, Product>();
    for (const p of prods) {
      if (p.sku) prodBySku.set(p.sku.trim().toUpperCase(), p);
    }

    const result: Product[] = [];
    const seenSkus = new Set<string>();

    for (const alloc of targetAllocations) {
      const remaining = Math.max(
        0,
        Number(alloc.allocatedQty) - Number(alloc.soldQty || 0) - Number(alloc.damagedQty || 0) - Number(alloc.returnedQty || 0)
      );
      if (remaining <= 0) continue;

      const normSku = (alloc.sku || '').trim().toUpperCase();
      if (!normSku || seenSkus.has(normSku)) continue;
      seenSkus.add(normSku);

      const base = prodBySku.get(normSku);
      if (base) {
        result.push({
          ...base,
          stock: remaining,
          warehouseZone: alloc.stallName ? `Stall: ${alloc.stallName}` : base.warehouseZone,
          price: alloc.price && Number(alloc.price) > 0 ? Number(alloc.price) : base.price,
          stallAllocation: {
            stallId: alloc.stallId,
            stallName: alloc.stallName,
            allocatedQty: Number(alloc.allocatedQty),
            soldQty: Number(alloc.soldQty || 0),
            remainingQty: remaining,
          },
        });
      } else {
        result.push({
          id: `alloc-prod-${alloc.id}`,
          sku: alloc.sku,
          name: alloc.productName,
          category: alloc.category || 'Books',
          price: Number(alloc.price || 0),
          cost: 0,
          taxRate: alloc.taxRate,
          stock: remaining,
          minStock: 0,
          warehouseZone: alloc.stallName ? `Stall: ${alloc.stallName}` : 'Event Stall',
          batchNo: '',
          barcode: alloc.productBarcode || '',
          imageUrl: alloc.productImageUrl || '',
          status: remaining > 0 ? 'in_stock' : 'out_of_stock',
          lastUpdated: new Date().toISOString(),
          supplier: '',
          rating: 5,
          stallAllocation: {
            stallId: alloc.stallId,
            stallName: alloc.stallName,
            allocatedQty: Number(alloc.allocatedQty),
            soldQty: Number(alloc.soldQty || 0),
            remainingQty: remaining,
          },
        });
      }
    }

    return result;
  }

  return prods;
}

export async function getProducts(
  includeDeletedOrOpts: boolean | ProductQueryOptions = false,
  branchIdArg?: string
): Promise<any> {
  let includeDeleted = false;
  let branchId: string | undefined;
  let search: string | undefined;
  let page = 1;
  let limit = 1000;
  let isPaginatedRequest = false;
  let userId: string | undefined;
  let userEmail: string | undefined;
  let userRole: string | undefined;
  let stallId: string | undefined;
  let eventId: string | undefined;

  if (typeof includeDeletedOrOpts === 'object' && includeDeletedOrOpts !== null) {
    includeDeleted = includeDeletedOrOpts.includeDeleted ?? false;
    branchId = includeDeletedOrOpts.branchId;
    search = includeDeletedOrOpts.search;
    page = includeDeletedOrOpts.page ?? 1;
    limit = includeDeletedOrOpts.limit ?? 20;
    isPaginatedRequest = true;
    userId = includeDeletedOrOpts.userId;
    userEmail = includeDeletedOrOpts.userEmail;
    userRole = includeDeletedOrOpts.userRole;
    stallId = includeDeletedOrOpts.stallId;
    eventId = includeDeletedOrOpts.eventId;
  } else {
    includeDeleted = Boolean(includeDeletedOrOpts);
    branchId = branchIdArg;
  }

  try {
    const db = requireDatabase();
    await ensureProductSchema(db);
    await ensureBatchSchema(db);

    const dbZones = await db.warehouseZone.findMany({ orderBy: { code: 'asc' } });
    const allZones = dbZones.map(mapPrismaZone);

    const normQueryRole = (userRole || '').toLowerCase().trim();
    const isStallScopedQuery = Boolean(
      stallId ||
      eventId ||
      normQueryRole.includes('event staff') ||
      normQueryRole.includes('stall manager')
    );
    const whereClause: any = {};
    if (!includeDeleted) {
      whereClause.isDeleted = false;
    }

    const isBranchScoped = !isStallScopedQuery && !isGlobalBranchFilter(branchId);
    const branchBatchMatch = isBranchScoped ? buildBranchMatchFilter(branchId) : [];

    const branchBatchSkusSet = new Set<string>();
    const skuTotalRemainingMap = new Map<string, number>();
    const fifoPriceMap = new Map<
      string,
      {
        batchNo: string;
        price?: number;
        warehouseId?: string;
        warehouseName?: string;
        rackId?: string;
        rackName?: string;
        rackCode?: string;
      }
    >();

    if (isBranchScoped) {
      const [branchAllBatches, branchActiveBatches] = await Promise.all([
        db.inventoryBatch.findMany({
          where: { OR: branchBatchMatch },
          select: { sku: true },
        }),
        db.inventoryBatch.findMany({
          where: {
            remainingQuantity: { gt: 0 },
            OR: [...branchBatchMatch, { branchId: null }],
          },
          orderBy: [{ receivedDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        }),
      ]);

      for (const bb of branchAllBatches) {
        if (bb.sku) branchBatchSkusSet.add(bb.sku.trim());
      }

      for (const b of branchActiveBatches) {
        if (b.branchId === null) {
          // Only count null-branchId batches if they weren't explicitly excluded below during product mapping
          continue;
        }
        const normSku = (b.sku || '').trim().toUpperCase();
        skuTotalRemainingMap.set(normSku, (skuTotalRemainingMap.get(normSku) || 0) + Number(b.remainingQuantity || 0));
        if (!fifoPriceMap.has(normSku)) {
          const bZone = b.warehouseZone ? findZoneForReference(b.warehouseZone, allZones, b.branchId) : undefined;
          fifoPriceMap.set(normSku, {
            batchNo: b.batchNo,
            price: Number(b.sellingPrice || 0),
            warehouseId: b.warehouseId || bZone?.id,
            warehouseName: b.warehouseName || bZone?.name,
            rackId: b.rackId || undefined,
            rackName: b.rackName || undefined,
            rackCode: b.rackCode || undefined,
          });
        }
      }

      // Include legacy null-branchId batches only for products whose branch matches the requested branch
      const nullBatches = branchActiveBatches.filter(b => b.branchId === null);
      if (nullBatches.length > 0) {
        const nullSkus = Array.from(new Set(nullBatches.map(b => b.sku).filter(Boolean)));
        const matchingProds = await db.product.findMany({
          where: {
            isDeleted: false,
            sku: { in: nullSkus, mode: 'insensitive' },
            OR: [...branchBatchMatch, { branchId: 'all-branches' }],
          },
          select: { sku: true },
        });
        const allowedNullSkus = new Set(matchingProds.map(p => p.sku.trim().toUpperCase()));
        for (const b of nullBatches) {
          const normSku = (b.sku || '').trim().toUpperCase();
          if (!allowedNullSkus.has(normSku)) continue;
          skuTotalRemainingMap.set(normSku, (skuTotalRemainingMap.get(normSku) || 0) + Number(b.remainingQuantity || 0));
          if (!fifoPriceMap.has(normSku)) {
            const bZone = b.warehouseZone ? findZoneForReference(b.warehouseZone, allZones, b.branchId) : undefined;
            fifoPriceMap.set(normSku, {
              batchNo: b.batchNo,
              price: Number(b.sellingPrice || 0),
              warehouseId: b.warehouseId || bZone?.id,
              warehouseName: b.warehouseName || bZone?.name,
              rackId: b.rackId || undefined,
              rackName: b.rackName || undefined,
              rackCode: b.rackCode || undefined,
            });
          }
        }
      }
    } else {
      const activeBatches = await db.inventoryBatch.findMany({
        where: { remainingQuantity: { gt: 0 } },
        orderBy: [{ receivedDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
      for (const b of activeBatches) {
        const normSku = (b.sku || '').trim().toUpperCase();
        skuTotalRemainingMap.set(normSku, (skuTotalRemainingMap.get(normSku) || 0) + Number(b.remainingQuantity || 0));
        if (!fifoPriceMap.has(normSku)) {
          const bZone = b.warehouseZone ? findZoneForReference(b.warehouseZone, allZones, b.branchId) : undefined;
          fifoPriceMap.set(normSku, {
            batchNo: b.batchNo,
            price: Number(b.sellingPrice || 0),
            warehouseId: b.warehouseId || bZone?.id,
            warehouseName: b.warehouseName || bZone?.name,
            rackId: b.rackId || undefined,
            rackName: b.rackName || undefined,
            rackCode: b.rackCode || undefined,
          });
        }
      }
    }

    if (isBranchScoped) {
      const branchBatchSkus = Array.from(branchBatchSkusSet);
      whereClause.OR = [
        ...branchBatchMatch,
        { branchId: 'all-branches' },
        ...(branchBatchSkus.length > 0 ? [{ sku: { in: branchBatchSkus, mode: 'insensitive' } }] : []),
      ];
    }

    if (search && search.trim()) {
      const q = search.trim();
      const searchOr = [
        { sku: { contains: q, mode: 'insensitive' } },
        { name: { contains: q, mode: 'insensitive' } },
        { category: { contains: q, mode: 'insensitive' } },
        { barcode: { contains: q, mode: 'insensitive' } },
      ];
      if (whereClause.OR) {
        whereClause.AND = [{ OR: whereClause.OR }, { OR: searchOr }];
        delete whereClause.OR;
      } else {
        whereClause.OR = searchOr;
      }
    }

    const totalCount = await db.product.count({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
    });

    const skip = (page - 1) * limit;
    const dbProducts = await db.product.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      orderBy: { lastUpdated: 'desc' },
      skip: isPaginatedRequest && !isStallScopedQuery ? skip : undefined,
      take: isPaginatedRequest && !isStallScopedQuery ? limit : undefined,
    });

    const mapped: Product[] = dbProducts.map(p => {
      const normSku = (p.sku || '').trim().toUpperCase();
      const activeStock = skuTotalRemainingMap.get(normSku) || 0;
      const bInfo = fifoPriceMap.get(normSku);
      const fallbackZone = findZoneForReference(p.warehouseZone, allZones, p.branchId);
      const updatedP = {
        ...p,
        stock: activeStock,
        price: bInfo?.price && bInfo.price > 0 ? bInfo.price : p.price,
        status: activeStock > 0 ? (activeStock <= (p.minStock || 5) ? 'low_stock' : 'in_stock') : 'out_of_stock',
      };
      return mapPrismaProduct(updatedP, bInfo, fallbackZone);
    });

    const filtered = await filterByStallManifest(mapped, { userId, userEmail, userRole, stallId, eventId });

    const finalTotal = isPaginatedRequest ? (isStallScopedQuery ? filtered.length : totalCount) : filtered.length;
    const totalPages = Math.ceil(finalTotal / limit) || 1;
    const resultProds = isPaginatedRequest && isStallScopedQuery ? filtered.slice((page - 1) * limit, page * limit) : filtered;

    if (isPaginatedRequest) {
      return {
        products: resultProds,
        totalCount: finalTotal,
        page,
        limit,
        totalPages,
      };
    }
    return filtered;
  } catch (error) {
    handlePrismaError('getProducts', error);
  }
}

export async function getDeletedProducts(): Promise<Product[]> {
  try {
    const db = requireDatabase();
    await ensureProductSchema();
    const dbProducts = await db.product.findMany({
      where: { isDeleted: true },
      orderBy: { deletedAt: 'desc' },
    });

    return dbProducts.map(p => ({
      ...mapPrismaProduct(p),
      isDeleted: true,
      deletedAt: p.deletedAt ? p.deletedAt.toISOString() : new Date().toISOString(),
    }));
  } catch (error) {
    handlePrismaError('getDeletedProducts', error);
  }
}

export async function createProduct(prodData: Omit<Product, 'id' | 'lastUpdated'>): Promise<Product> {
  const autoBarcode = prodData.barcode && prodData.barcode.trim() !== ''
    ? prodData.barcode.trim()
    : generateEan13Barcode('890', prodData.sku);

  const initialStock = prodData.stock !== undefined ? Number(prodData.stock) : 0;
  const minStock = prodData.minStock !== undefined ? Number(prodData.minStock) : 0;

  let computedStatus: any = 'in_stock';
  if (prodData.status && (prodData.status as string) !== 'Pending Stock Receipt') {
    computedStatus = prodData.status;
  } else if (initialStock === 0) {
    computedStatus = 'out_of_stock';
  } else if (initialStock <= minStock) {
    computedStatus = 'low_stock';
  }

  const batchTag = prodData.batchNo && prodData.batchNo.trim() !== ''
    ? prodData.batchNo.trim()
    : `BAT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

  const productId = `prod-${Date.now()}`;
  const rawBranchId = !isGlobalBranchFilter(prodData.branchId) ? prodData.branchId : undefined;
  const rawBranchName = !isGlobalBranchFilter(prodData.branchId) ? prodData.branchName : undefined;
  const tags = Array.isArray(prodData.tags) ? prodData.tags.map(String) : [];

  try {
    const db = requireDatabase();
    await ensureProductSchema(db);
    await ensureBatchSchema(db);

    const dbProd = await db.$transaction(async tx => {
      const location = await resolveAndValidateWarehouseRackInTx(tx, {
        warehouseId: prodData.warehouseId,
        warehouseZone: prodData.warehouseZone,
        rackId: prodData.rackId,
        branchId: rawBranchId,
        requireRack: Boolean(prodData.warehouseId || prodData.rackId),
        requireRackEvenIfEmpty: Boolean(prodData.warehouseId),
      });

      const canonicalZone = location.warehouseCode;

      let branchId =
        rawBranchId ||
        (location.warehouseBranchId && !isGlobalBranchFilter(location.warehouseBranchId)
          ? location.warehouseBranchId
          : '');
      let branchName = rawBranchName || location.warehouseBranchName || '';
      if (!branchId) {
        const defaultBranch = await tx.branch.findFirst({
          where: { status: 'active' },
          orderBy: [{ isMain: 'desc' }, { createdAt: 'asc' }],
          select: { id: true, name: true },
        });
        if (defaultBranch) {
          branchId = defaultBranch.id;
          branchName = defaultBranch.name;
        }
      }

      const created = await tx.product.create({
        data: {
          id: productId,
          sku: prodData.sku,
          name: prodData.name,
          category: prodData.category,
          subcategory: prodData.subcategory || null,
          unit: prodData.unit || 'PCS',
          price: Number(prodData.price),
          cost: Number(prodData.cost),
          taxRate: prodData.taxRate !== undefined ? Number(prodData.taxRate) : 5,
          hsnCode: prodData.hsnCode || null,
          stock: initialStock,
          minStock,
          warehouseZone: canonicalZone,
          warehouseId: location.warehouseId || null,
          warehouseName: location.warehouseName || null,
          rackId: location.rackId || null,
          rackName: location.rackName || null,
          rackCode: location.rackCode || null,
          batchNo: batchTag,
          barcode: autoBarcode,
          imageUrl: prodData.imageUrl,
          status: computedStatus,
          supplier: prodData.supplier,
          supplierId: prodData.supplierId || null,
          rating: Number(prodData.rating || 5),
          description: prodData.description,
          tags,
          branchId: branchId || null,
          branchName: branchName || null,
          isDeleted: false,
        },
      });

      const batchId = `batch-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      await tx.inventoryBatch.create({
        data: {
          id: batchId,
          sku: prodData.sku,
          batchNo: batchTag,
          receivedDate: new Date().toISOString().slice(0, 10),
          costPrice: Number(prodData.cost) || 0,
          sellingPrice: Number(prodData.price) || 0,
          totalQuantity: initialStock,
          remainingQuantity: initialStock,
          warehouseZone: canonicalZone,
          warehouseId: location.warehouseId || null,
          warehouseName: location.warehouseName || null,
          rackId: location.rackId || null,
          rackName: location.rackName || null,
          rackCode: location.rackCode || null,
          status: initialStock > 0 ? 'in_stock' : 'out_of_stock',
          branchId: branchId || null,
          branchName: branchName || null,
          createdAt: new Date(),
        },
      });

      if (initialStock > 0) {
        await tx.stockMovement.create({
          data: {
            id: `mov-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            type: 'inward_grn',
            sku: prodData.sku,
            productName: prodData.name,
            qtyDelta: initialStock,
            toZone: canonicalZone,
            warehouseId: location.warehouseId || null,
            warehouseName: location.warehouseName || null,
            rackId: location.rackId || null,
            rackName: location.rackName || null,
            rackCode: location.rackCode || null,
            toRackName: location.rackName || null,
            branchId: branchId || null,
            branchName: branchName || null,
            timestamp: new Date(),
            operator: 'Catalog Setup',
            referenceNo: 'OPENING-STOCK',
            batchNo: batchTag,
          },
        });
      }

      if (autoBarcode) {
        await tx.barcodeRecord.create({
          data: {
            id: `bar-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            sku: prodData.sku,
            productName: prodData.name,
            barcodeValue: autoBarcode,
            batchNo: batchTag,
            batchId,
            format: 'code128',
            template: 'retail_tag_1x2',
            generatedAt: new Date().toISOString(),
            printCount: 24,
            purchaseCost: Number(prodData.cost) || null,
            sellingPrice: Number(prodData.price) || null,
          },
        });
      }

      return created;
    }, { maxWait: 10000, timeout: 30000 });

    return mapPrismaProduct(dbProd);
  } catch (error) {
    handlePrismaError('createProduct', error);
  }
}

export async function updateProductService(
  id: string,
  updates: Partial<Product> & { syncActiveBatchPrice?: boolean }
): Promise<Product | null> {
  try {
    const db = requireDatabase();
    await ensureProductSchema(db);
    await ensureBatchSchema(db);

    const existing = await db.product.findUnique({ where: { id } });
    if (!existing) return null;

    const locationUpdated =
      updates.warehouseId !== undefined ||
      updates.warehouseZone !== undefined ||
      updates.rackId !== undefined;

    const updated = await db.$transaction(async tx => {
      let resolvedLocation: Awaited<ReturnType<typeof resolveAndValidateWarehouseRackInTx>> | undefined;
      if (locationUpdated) {
        const nextWarehouseId =
          updates.warehouseId !== undefined ? updates.warehouseId : existing.warehouseId;
        const nextWarehouseZone =
          updates.warehouseZone !== undefined ? updates.warehouseZone : existing.warehouseZone;
        const nextRackId =
          updates.rackId !== undefined
            ? updates.rackId
            : updates.warehouseId && updates.warehouseId !== existing.warehouseId
            ? undefined
            : existing.rackId;

        resolvedLocation = await resolveAndValidateWarehouseRackInTx(tx, {
          warehouseId: nextWarehouseId,
          warehouseZone: nextWarehouseZone,
          rackId: nextRackId,
          branchId: updates.branchId || existing.branchId,
          requireRack: Boolean(updates.warehouseId),
          requireRackEvenIfEmpty: Boolean(updates.warehouseId),
        });
      }

      const saved = await tx.product.update({
        where: { id },
        data: {
          sku: updates.sku,
          name: updates.name,
          category: updates.category,
          subcategory: updates.subcategory,
          unit: updates.unit,
          price: updates.price !== undefined ? Number(updates.price) : undefined,
          cost: updates.cost !== undefined ? Number(updates.cost) : undefined,
          taxRate: updates.taxRate !== undefined ? Number(updates.taxRate) : undefined,
          hsnCode: updates.hsnCode,
          stock: updates.stock !== undefined ? Number(updates.stock) : undefined,
          minStock: updates.minStock !== undefined ? Number(updates.minStock) : undefined,
          warehouseZone: resolvedLocation ? resolvedLocation.warehouseCode : undefined,
          warehouseId: resolvedLocation ? (resolvedLocation.warehouseId || null) : undefined,
          warehouseName: resolvedLocation ? (resolvedLocation.warehouseName || null) : undefined,
          rackId: resolvedLocation ? (resolvedLocation.rackId || null) : undefined,
          rackName: resolvedLocation ? (resolvedLocation.rackName || null) : undefined,
          rackCode: resolvedLocation ? (resolvedLocation.rackCode || null) : undefined,
          batchNo: updates.batchNo,
          barcode: updates.barcode,
          imageUrl: updates.imageUrl,
          status: updates.status,
          supplier: updates.supplier,
          supplierId: updates.supplierId,
          rating: updates.rating !== undefined ? Number(updates.rating) : undefined,
          description: updates.description,
          tags: updates.tags !== undefined ? (Array.isArray(updates.tags) ? updates.tags.map(String) : []) : undefined,
          branchId: updates.branchId && !isGlobalBranchFilter(updates.branchId) ? updates.branchId : undefined,
          branchName: updates.branchId && !isGlobalBranchFilter(updates.branchId) ? updates.branchName : undefined,
          isDeleted: updates.isDeleted,
          deletedAt: updates.deletedAt ? new Date(updates.deletedAt) : updates.deletedAt === null ? null : undefined,
          deletedBy: updates.deletedBy,
          lastUpdated: new Date(),
        },
      });

      if (resolvedLocation) {
        // Fill any batches for this SKU that don't yet have an explicit rackId/warehouseId
        await tx.inventoryBatch.updateMany({
          where: {
            sku: { equals: saved.sku, mode: 'insensitive' },
            OR: [{ warehouseZone: null }, { warehouseId: null }, { rackId: null }],
          },
          data: {
            warehouseZone: resolvedLocation.warehouseCode,
            warehouseId: resolvedLocation.warehouseId || null,
            warehouseName: resolvedLocation.warehouseName || null,
            ...(resolvedLocation.rackId
              ? {
                  rackId: resolvedLocation.rackId,
                  rackName: resolvedLocation.rackName || null,
                  rackCode: resolvedLocation.rackCode || null,
                }
              : {}),
          },
        });

        // If user explicitly reassigned warehouse/rack on product edit and product has a single batch (or matching prior location), keep it synced
        const skuBatches = await tx.inventoryBatch.findMany({
          where: { sku: { equals: saved.sku, mode: 'insensitive' } },
          select: { id: true, rackId: true, warehouseId: true },
        });
        if (skuBatches.length === 1) {
          await tx.inventoryBatch.update({
            where: { id: skuBatches[0].id },
            data: {
              warehouseZone: resolvedLocation.warehouseCode,
              warehouseId: resolvedLocation.warehouseId || null,
              warehouseName: resolvedLocation.warehouseName || null,
              rackId: resolvedLocation.rackId || null,
              rackName: resolvedLocation.rackName || null,
              rackCode: resolvedLocation.rackCode || null,
            },
          });
        }
      }

      if (
        updates.syncActiveBatchPrice &&
        (updates.price !== undefined || updates.cost !== undefined)
      ) {
        const activeFifoBatch =
          (await tx.inventoryBatch.findFirst({
            where: {
              sku: { equals: saved.sku, mode: 'insensitive' },
              remainingQuantity: { gt: 0 },
            },
            orderBy: [{ receivedDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
          })) ||
          (await tx.inventoryBatch.findFirst({
            where: { sku: { equals: saved.sku, mode: 'insensitive' } },
            orderBy: [{ receivedDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
          }));

        if (activeFifoBatch) {
          await tx.inventoryBatch.update({
            where: { id: activeFifoBatch.id },
            data: {
              ...(updates.price !== undefined ? { sellingPrice: Number(updates.price) } : {}),
              ...(updates.cost !== undefined ? { costPrice: Number(updates.cost) } : {}),
            },
          });
          await tx.barcodeRecord.updateMany({
            where: {
              OR: [
                { batchId: activeFifoBatch.id },
                {
                  sku: { equals: saved.sku, mode: 'insensitive' },
                  batchNo: activeFifoBatch.batchNo,
                },
              ],
            },
            data: {
              ...(updates.price !== undefined ? { sellingPrice: Number(updates.price) } : {}),
              ...(updates.cost !== undefined ? { purchaseCost: Number(updates.cost) } : {}),
            },
          });
        }
      }

      return saved;
    }, { maxWait: 10000, timeout: 30000 });

    return mapPrismaProduct(updated);
  } catch (error) {
    handlePrismaError('updateProductService', error);
  }
}

export async function softDeleteProductService(id: string, deletedBy = 'System User'): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.product.findUnique({ where: { id } });
      if (!existing) return false;

      const now = new Date();
      await archiveToRecycleBin(tx, {
        entityType: 'product',
        entityId: existing.id,
        entityName: existing.name,
        deletedData: {
          ...mapPrismaProduct(existing),
          isDeleted: true,
          deletedAt: now.toISOString(),
          deletedBy,
        },
        deletedBy,
        deletedAt: now,
      });

      await tx.product.update({
        where: { id },
        data: {
          isDeleted: true,
          deletedAt: now,
          deletedBy,
          lastUpdated: now,
        },
      });
      return true;
    });
  } catch (error) {
    handlePrismaError('softDeleteProductService', error);
  }
}

export async function restoreProductService(id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.product.findUnique({ where: { id } });
      if (!existing) return false;

      await tx.product.update({
        where: { id },
        data: {
          isDeleted: false,
          deletedAt: null,
          deletedBy: null,
          lastUpdated: new Date(),
        },
      });

      await tx.recycleBin.deleteMany({
        where: { entityType: 'product', entityId: id },
      });
      return true;
    });
  } catch (error) {
    handlePrismaError('restoreProductService', error);
  }
}

export async function permanentDeleteProductService(id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.product.findUnique({ where: { id } });
      const binEntry = await tx.recycleBin.findFirst({
        where: { entityType: 'product', entityId: id },
      });
      if (!existing && !binEntry) return false;

      if (existing) {
        await tx.inventoryBatch.deleteMany({
          where: { sku: { equals: existing.sku, mode: 'insensitive' } },
        });
        await tx.barcodeRecord.deleteMany({
          where: { sku: { equals: existing.sku, mode: 'insensitive' } },
        });
        await tx.product.delete({ where: { id } });
      }
      await tx.recycleBin.deleteMany({
        where: { entityType: 'product', entityId: id },
      });
      return true;
    }, { maxWait: 10000, timeout: 30000 });
  } catch (error) {
    handlePrismaError('permanentDeleteProductService', error);
  }
}

export const deleteProductService = softDeleteProductService;
