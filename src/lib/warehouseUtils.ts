import { Product, WarehouseZone, InventoryBatch } from '../types';

/**
 * Extracts base zone identifier before any dash, colon, or slash.
 * Supports em-dash (—), en-dash (–), hyphen (-), colon (:), slash (/).
 */
export function getZoneBaseTitle(zoneNameOrCode?: string | null): string {
  if (!zoneNameOrCode) return '';
  const clean = zoneNameOrCode.trim();
  const parts = clean.split(/[—–\-\:\/]/);
  return (parts[0] || '').trim().toLowerCase();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isGlobalBranch(branchId?: string | null): boolean {
  return !branchId || branchId === '*' || branchId === 'all' || branchId === 'all-branches' || branchId === 'branch-all';
}

function branchMatchesIfBothSpecified(
  productBranchId?: string | null,
  zoneBranchId?: string | null
): boolean {
  if (isGlobalBranch(productBranchId) || isGlobalBranch(zoneBranchId)) {
    return true;
  }
  return productBranchId === zoneBranchId;
}

/**
 * Resolves a raw zone reference (zone id, zone code like "ZC-03", display string like "ZC-03 • Zone C...",
 * or zone name) to AT MOST ONE matching WarehouseZone in `zones`.
 *
 * Priority order prevents duplicate counting when two zones share the same title (e.g. ZB-02 and ZB-03)
 * and guarantees exact code/id references (like ZC-03) always take precedence over fuzzy name matches.
 */
export function findZoneForReference(
  zoneRef: string | null | undefined,
  zones: WarehouseZone[],
  productBranchId?: string | null
): WarehouseZone | undefined {
  if (!Array.isArray(zones) || zones.length === 0) return undefined;

  const raw = (zoneRef || '').trim();
  if (!raw) {
    // Only auto-assign unassigned products if the facility has a single zone
    if (zones.length === 1) return zones[0];
    return undefined;
  }

  const pLower = raw.toLowerCase();

  // 1. Exact zone.id match (globally unique)
  const byId = zones.find(z => (z.id || '').trim().toLowerCase() === pLower);
  if (byId) return byId;

  // 2. Exact zone.code match (globally unique, e.g. "ZC-03", "ZB-02", "ZONE-001")
  const byCode = zones.find(z => (z.code || '').trim().toLowerCase() === pLower);
  if (byCode) return byCode;

  // 3. Embedded/prefixed code token match (e.g. "ZC-03 • Zone C — General Literature Storage")
  const byCodeToken = zones.find(z => {
    const zCode = (z.code || '').trim().toLowerCase();
    if (!zCode) return false;
    const tokenRegex = new RegExp(`(^|[^a-z0-9])${escapeRegExp(zCode)}([^a-z0-9]|$)`, 'i');
    return tokenRegex.test(raw);
  });
  if (byCodeToken) return byCodeToken;

  // 4. Exact zone.name match (prefer same branch if both have branchIds; return single match only)
  const nameMatches = zones.filter(z => (z.name || '').trim().toLowerCase() === pLower);
  if (nameMatches.length > 0) {
    const branchExact = nameMatches.find(z => branchMatchesIfBothSpecified(productBranchId, z.branchId));
    return branchExact || nameMatches[0];
  }

  // 5. Legacy base-title match (e.g. "Zone B" matching "Zone B — General Literature Storage")
  const pBase = getZoneBaseTitle(raw);
  if (pBase) {
    const baseMatches = zones.filter(z => {
      const zBase = getZoneBaseTitle(z.name);
      return Boolean(zBase && (zBase === pBase || pLower.includes(zBase)));
    });
    if (baseMatches.length > 0) {
      const branchExact = baseMatches.find(z => branchMatchesIfBothSpecified(productBranchId, z.branchId));
      return branchExact || baseMatches[0];
    }
  }

  // 6. Legacy "Zone <Letter>" matching code letter (e.g. "Zone C" -> "ZC-03")
  const zoneLetterMatch = zones.filter(z => {
    const codeMatch = (z.code || '').match(/Z([A-Z])/i);
    if (!codeMatch) return false;
    const letter = codeMatch[1].toLowerCase();
    return (
      pLower === `zone ${letter}` ||
      pLower.startsWith(`zone ${letter} `) ||
      pLower.startsWith(`zone ${letter}-`) ||
      pLower.startsWith(`zone ${letter}—`) ||
      pLower.startsWith(`zone ${letter}–`)
    );
  });
  if (zoneLetterMatch.length > 0) {
    const branchExact = zoneLetterMatch.find(z => branchMatchesIfBothSpecified(productBranchId, z.branchId));
    return branchExact || zoneLetterMatch[0];
  }

  // 7. Single-zone facility fallback
  if (zones.length === 1) {
    return zones[0];
  }

  return undefined;
}

/**
 * Determines whether a product or inventory item belongs to a specific WarehouseZone.
 * When `branchZones` is provided, resolves product/batch allocations deterministically
 * so stock units are never double-counted across zones with similar titles.
 */
export function isProductInZone(
  product: { warehouseZone?: string | null; branchId?: string | null; sku?: string | null },
  zone: WarehouseZone,
  branchZones: WarehouseZone[] = [],
  batches: InventoryBatch[] = []
): boolean {
  if (!product || !zone) return false;

  const normSku = (product.sku || '').trim().toUpperCase();
  if (normSku && Array.isArray(batches) && batches.length > 0 && Array.isArray(branchZones) && branchZones.length > 0) {
    const skuBatches = batches.filter(
      b => (b.sku || '').trim().toUpperCase() === normSku && Number(b.remainingQuantity) > 0
    );
    if (skuBatches.length > 0) {
      const hasBatchInZone = skuBatches.some(b => {
        const ref = b.warehouseZone || product.warehouseZone;
        const resolved = findZoneForReference(ref, branchZones, b.branchId || product.branchId);
        return resolved?.id === zone.id;
      });
      if (hasBatchInZone) return true;
    }
  }

  if (Array.isArray(branchZones) && branchZones.length > 0) {
    const resolved = findZoneForReference(product.warehouseZone, branchZones, product.branchId);
    return resolved?.id === zone.id;
  }

  const pZoneRaw = (product.warehouseZone || '').trim();
  if (!pZoneRaw) return false;

  const pLower = pZoneRaw.toLowerCase();
  const zIdLower = (zone.id || '').trim().toLowerCase();
  const zCodeLower = (zone.code || '').trim().toLowerCase();
  const zNameLower = (zone.name || '').trim().toLowerCase();

  if (pLower === zIdLower || pLower === zCodeLower || pLower === zNameLower) {
    return true;
  }

  if (zCodeLower) {
    const tokenRegex = new RegExp(`(^|[^a-z0-9])${escapeRegExp(zCodeLower)}([^a-z0-9]|$)`, 'i');
    if (tokenRegex.test(pZoneRaw)) return true;
  }

  return false;
}

/**
 * Computes exact per-zone unit quantities for all non-deleted products using batch-level
 * warehouse allocations when batches exist, falling back to product.stock & warehouseZone.
 */
function buildZoneUnitBreakdown(
  products: Product[],
  branchZones: WarehouseZone[],
  batches: InventoryBatch[] = []
): {
  unitsByZoneId: Map<string, number>;
  productsByZoneId: Map<string, Product[]>;
  productZoneQtyMap: Map<string, Map<string, number>>;
} {
  const unitsByZoneId = new Map<string, number>();
  const productsByZoneId = new Map<string, Product[]>();
  const productZoneQtyMap = new Map<string, Map<string, number>>();

  const addZoneQty = (zoneId: string, prod: Product, qty: number) => {
    const safeQty = Math.max(0, Number(qty) || 0);
    unitsByZoneId.set(zoneId, (unitsByZoneId.get(zoneId) || 0) + safeQty);

    let list = productsByZoneId.get(zoneId);
    if (!list) {
      list = [];
      productsByZoneId.set(zoneId, list);
    }
    if (!list.some(p => p.id === prod.id)) {
      list.push(prod);
    }

    let zMap = productZoneQtyMap.get(zoneId);
    if (!zMap) {
      zMap = new Map<string, number>();
      productZoneQtyMap.set(zoneId, zMap);
    }
    zMap.set(prod.id, (zMap.get(prod.id) || 0) + safeQty);
  };

  // Group active batches by normalized SKU
  const batchesBySku = new Map<string, InventoryBatch[]>();
  for (const b of batches || []) {
    const rem = Math.max(0, Number(b.remainingQuantity) || 0);
    if (!b.sku || rem <= 0) continue;
    const normSku = b.sku.trim().toUpperCase();
    const list = batchesBySku.get(normSku) || [];
    list.push(b);
    batchesBySku.set(normSku, list);
  }

  for (const prod of products || []) {
    if (!prod || prod.isDeleted) continue;
    const normSku = (prod.sku || '').trim().toUpperCase();
    const skuBatches = batchesBySku.get(normSku) || [];
    const prodStock = Math.max(0, Number(prod.stock) || 0);

    if (skuBatches.length > 0) {
      let totalBatchRem = 0;
      for (const b of skuBatches) {
        const rem = Math.max(0, Number(b.remainingQuantity) || 0);
        totalBatchRem += rem;
        const resolved = findZoneForReference(
          b.warehouseZone || prod.warehouseZone,
          branchZones,
          b.branchId || prod.branchId
        );
        if (resolved) {
          addZoneQty(resolved.id, prod, rem);
        }
      }

      // Attribute any unbatched remainder to the product's primary zone
      const unbatchedRemainder = Math.max(0, prodStock - totalBatchRem);
      if (unbatchedRemainder > 0) {
        const resolvedPrimary = findZoneForReference(prod.warehouseZone, branchZones, prod.branchId);
        if (resolvedPrimary) {
          addZoneQty(resolvedPrimary.id, prod, unbatchedRemainder);
        }
      }
    } else {
      const resolved = findZoneForReference(prod.warehouseZone, branchZones, prod.branchId);
      if (resolved) {
        addZoneQty(resolved.id, prod, prodStock);
      }
    }
  }

  return { unitsByZoneId, productsByZoneId, productZoneQtyMap };
}

/**
 * Returns the quantity of a specific product stored inside `zone` (batch-aware).
 */
export function getProductStockInZone(
  product: Product,
  zone: WarehouseZone,
  branchZones: WarehouseZone[] = [],
  batches: InventoryBatch[] = []
): number {
  if (!product || !zone || branchZones.length === 0) {
    return Math.max(0, Number(product?.stock) || 0);
  }
  const { productZoneQtyMap } = buildZoneUnitBreakdown([product], branchZones, batches);
  return productZoneQtyMap.get(zone.id)?.get(product.id) ?? 0;
}

/**
 * Calculates occupied slots, active SKU count, and capacity percentage for a zone.
 * Formula: Capacity Percentage = Math.round((Total Occupied Slots / Zone Capacity Limit) * 100)
 */
export function calculateZoneStats(
  zone: WarehouseZone,
  products: Product[],
  branchZones: WarehouseZone[] = [],
  batches: InventoryBatch[] = []
) {
  const effectiveZones = branchZones.length > 0 ? branchZones : [zone];
  const { unitsByZoneId, productsByZoneId, productZoneQtyMap } = buildZoneUnitBreakdown(
    products,
    effectiveZones,
    batches
  );

  const assignedProducts = productsByZoneId.get(zone.id) || [];
  const occupiedSlots = unitsByZoneId.get(zone.id) || 0;
  const skuCount = assignedProducts.length;
  const capacityLimit = Math.max(1, Number(zone.capacity) || 1000);
  const capacityPercent = Math.min(100, Math.round((occupiedSlots / capacityLimit) * 100));

  return {
    assignedProducts,
    productZoneQuantities: productZoneQtyMap.get(zone.id) || new Map<string, number>(),
    occupiedSlots,
    skuCount,
    capacityLimit,
    capacityPercent,
  };
}

/**
 * Computes consistent per-zone stats and overall facility capacity/occupancy metrics
 * so summary cards and zone table rows always stay in exact sync.
 */
export function calculateOverallOccupancy(
  zones: WarehouseZone[],
  products: Product[],
  batches: InventoryBatch[] = []
): {
  byZoneId: Record<string, { productCount: number; totalUnits: number; occupancyPercent: number }>;
  totalCapacity: number;
  totalUnitsStored: number;
  overallOccupancyPercent: number;
} {
  const byZoneId: Record<string, { productCount: number; totalUnits: number; occupancyPercent: number }> = {};
  const { unitsByZoneId, productsByZoneId } = buildZoneUnitBreakdown(products, zones, batches);

  for (const zone of zones) {
    const totalUnits = unitsByZoneId.get(zone.id) || 0;
    const productCount = (productsByZoneId.get(zone.id) || []).length;
    const capacityLimit = Math.max(1, Number(zone.capacity) || 1000);
    const occupancyPercent = Math.min(100, Math.round((totalUnits / capacityLimit) * 100));
    byZoneId[zone.id] = {
      productCount,
      totalUnits,
      occupancyPercent,
    };
  }

  const totalCapacity = zones.reduce((sum, z) => sum + Math.max(0, Number(z.capacity) || 0), 0);
  const totalUnitsStored = Object.values(byZoneId).reduce((sum, s) => sum + s.totalUnits, 0);
  const overallOccupancyPercent = totalCapacity > 0
    ? Math.min(100, Math.round((totalUnitsStored / totalCapacity) * 100))
    : 0;

  return {
    byZoneId,
    totalCapacity,
    totalUnitsStored,
    overallOccupancyPercent,
  };
}

/**
 * Returns the oldest active inventory batch with remainingQuantity > 0 for a given SKU (FIFO principle).
 * Uses receivedDate ascending with stable secondary sort on id/batchNo.
 */
export function getActiveBatch(sku: string, batches: InventoryBatch[]): InventoryBatch | undefined {
  const activeBatches = getAllActiveBatches(sku, batches);
  return activeBatches[0];
}

/**
 * Returns all active inventory batches with remainingQuantity > 0 for a given SKU in FIFO order.
 */
export function getAllActiveBatches(sku: string, batches: InventoryBatch[]): InventoryBatch[] {
  if (!sku || !batches || !Array.isArray(batches)) return [];
  const normSku = sku.trim().toUpperCase();
  return batches
    .filter(b => b.sku && b.sku.trim().toUpperCase() === normSku && Number(b.remainingQuantity) > 0)
    .sort((a, b) => {
      const dateA = a.receivedDate || '';
      const dateB = b.receivedDate || '';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      const cA = a.createdAt || '';
      const cB = b.createdAt || '';
      if (cA && cB && cA !== cB) return cA.localeCompare(cB);
      return (a.id || a.batchNo || '').localeCompare(b.id || b.batchNo || '');
    });
}

/**
 * Returns summary info about multi-batch queue for POS display.
 */
export function getMultiBatchInfo(sku: string, batches: InventoryBatch[]): {
  count: number;
  currentBatch?: InventoryBatch;
  nextBatch?: InventoryBatch;
  allBatches: InventoryBatch[];
} {
  const activeList = getAllActiveBatches(sku, batches);
  return {
    count: activeList.length,
    currentBatch: activeList[0],
    nextBatch: activeList[1],
    allBatches: activeList,
  };
}

/**
 * Centralized FIFO Price Resolver helper for components:
 * Returns the selling price of the oldest available inventory batch with remainingQuantity > 0.
 * Automatically shifts to the next batch when the older batch reaches 0.
 */
export function getActiveBatchPrice(sku: string, batches: InventoryBatch[], fallbackPrice = 0): number {
  const activeBatch = getActiveBatch(sku, batches);
  return activeBatch ? activeBatch.sellingPrice : fallbackPrice;
}

/**
 * Returns the effective selling price of a product based on FIFO oldest active batch pricing.
 */
export function getEffectiveProductPrice(product: { sku: string; price: number }, batches: InventoryBatch[]): number {
  return getActiveBatchPrice(product.sku, batches, product.price);
}

/**
 * Returns the effective batch number of a product based on FIFO oldest active batch.
 */
export function getEffectiveBatchNo(product: { sku: string; batchNo?: string | null }, batches: InventoryBatch[]): string {
  const activeBatch = getActiveBatch(product.sku, batches);
  return activeBatch ? activeBatch.batchNo : (product.batchNo || '');
}

/**
 * Allocates a requested quantity across available FIFO batches (oldest first).
 * If quantity spans across batches (e.g. 7 units when Batch A has 5 units @ ₹500 and Batch B has 10 units @ ₹799),
 * splits the allocations cleanly across the batches.
 */
export function allocateFifoCartItems(
  product: Product,
  totalQuantity: number,
  batches: InventoryBatch[]
): {
  batchId?: string;
  batchNumber?: string;
  quantity: number;
  costPrice?: number;
  sellingPrice: number;
  batchProduct: Product;
}[] {
  if (!product || totalQuantity <= 0) return [];
  const normSku = (product.sku || '').trim().toUpperCase();
  const activeBatches = batches
    .filter(b => b.sku && b.sku.trim().toUpperCase() === normSku && Number(b.remainingQuantity) > 0)
    .sort((a, b) => {
      const dateA = a.receivedDate || '';
      const dateB = b.receivedDate || '';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      const cA = a.createdAt || '';
      const cB = b.createdAt || '';
      if (cA && cB && cA !== cB) return cA.localeCompare(cB);
      return (a.id || a.batchNo || '').localeCompare(b.id || b.batchNo || '');
    });

  if (activeBatches.length === 0) {
    return [{
      batchNumber: product.batchNo || undefined,
      quantity: totalQuantity,
      costPrice: product.cost,
      sellingPrice: product.price,
      batchProduct: { ...product }
    }];
  }

  const result: {
    batchId?: string;
    batchNumber?: string;
    quantity: number;
    costPrice?: number;
    sellingPrice: number;
    batchProduct: Product;
  }[] = [];

  let remaining = totalQuantity;
  for (const b of activeBatches) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, b.remainingQuantity);
    if (take > 0) {
      result.push({
        batchId: b.id,
        batchNumber: b.batchNo,
        quantity: take,
        costPrice: b.costPrice,
        sellingPrice: b.sellingPrice,
        batchProduct: {
          ...product,
          price: b.sellingPrice,
          cost: b.costPrice,
          batchNo: b.batchNo
        }
      });
      remaining -= take;
    }
  }

  if (remaining > 0) {
    const lastBatch = activeBatches[activeBatches.length - 1];
    result.push({
      batchId: lastBatch ? lastBatch.id : undefined,
      batchNumber: lastBatch ? lastBatch.batchNo : product.batchNo || undefined,
      quantity: remaining,
      costPrice: lastBatch ? lastBatch.costPrice : product.cost,
      sellingPrice: lastBatch ? lastBatch.sellingPrice : product.price,
      batchProduct: {
        ...product,
        price: lastBatch ? lastBatch.sellingPrice : product.price,
        cost: lastBatch ? lastBatch.costPrice : product.cost,
        batchNo: lastBatch ? lastBatch.batchNo : product.batchNo
      }
    });
  }

  return result;
}
