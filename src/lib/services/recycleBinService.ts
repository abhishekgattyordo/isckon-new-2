import { RecycleBinItem, RecycleItemType } from '../../types';
import { handlePrismaError, requireDatabase } from '../prisma';
import { archiveToRecycleBin, ensureRecycleBinSchema, sanitizeSnapshotForClient } from './recycleArchive';
import {
  getDeletedProducts,
  restoreProductService,
  permanentDeleteProductService,
} from './productService';
import {
  getDeletedUsers,
  restoreUserService,
  permanentDeleteUserService,
} from './userService';
import {
  getDeletedInwardNotes,
  restoreInwardNoteService,
  permanentDeleteInwardNoteService,
} from './inwardService';
import {
  getDeletedEvents,
  restoreEventService,
  permanentDeleteEventService,
} from './eventService';
import { allocateNextZoneCode, ensureZoneSchema, ensureRackSchema } from './zoneService';
import { ensureSupplierSchema, generateNextSupplierCode } from './supplierService';
import { restoreOrderService, permanentDeleteOrderService } from './orderService';

function formatRecycleItemFromRow(row: any): RecycleBinItem {
  const type = (row.entityType || 'product') as RecycleItemType;
  const raw = sanitizeSnapshotForClient(type, row.deletedData || {});
  const deletedAt = row.deletedAt
    ? row.deletedAt instanceof Date
      ? row.deletedAt.toISOString()
      : String(row.deletedAt)
    : new Date().toISOString();

  let codeOrSku = row.entityId;
  let categoryOrRole = type.toUpperCase();
  let details = '';

  switch (type) {
    case 'warehouse':
      codeOrSku = raw.code || row.entityId;
      categoryOrRole = raw.warehouseName || 'Warehouse Facility';
      details = `Storage Type: ${String(raw.tempType || 'ambient').toUpperCase()} | Capacity: ${Number(raw.capacity || 1000).toLocaleString()} slots | Supervisor: ${raw.manager || 'Store Manager'}`;
      break;
    case 'product':
      codeOrSku = raw.sku || row.entityId;
      categoryOrRole = raw.category || 'Catalog Product';
      details = `Stock: ${raw.stock ?? 0} units | Price: ₹${Number(raw.price || 0).toFixed(2)} | Zone: ${raw.warehouseZone || '—'}`;
      break;
    case 'supplier':
      codeOrSku = raw.code || row.entityId;
      categoryOrRole = raw.category || 'Vendor';
      details = `Contact: ${raw.contactPerson || '—'} | Phone: ${raw.phone || '—'} | Terms: ${raw.paymentTerms || 'Net 30'}`;
      break;
    case 'category':
      codeOrSku = row.entityId;
      categoryOrRole = 'Catalog Category';
      details = raw.description || `Category: ${row.entityName}`;
      break;
    case 'branch':
      codeOrSku = raw.code || row.entityId;
      categoryOrRole = `${raw.city || 'Branch'}, ${raw.state || ''}`.replace(/,\s*$/, '');
      details = `Location: ${raw.location || '—'} | Manager: ${raw.managerName || '—'}`;
      break;
    case 'sales_tag':
      codeOrSku = row.entityId;
      categoryOrRole = raw.category || 'POS Tag';
      details = `Discount: ${Number(raw.discount || 0)}%`;
      break;
    case 'user':
      codeOrSku = raw.email || row.entityId;
      categoryOrRole = raw.role || 'Staff';
      details = `Branch: ${raw.branch || 'Mayapur HQ'} | Shift: ${raw.shift || 'General'}`;
      break;
    case 'inward':
      codeOrSku = raw.grnNumber || row.entityId;
      categoryOrRole = raw.vendorName || 'Vendor';
      details = `Vendor: ${raw.vendorName || '—'} | Total Value: ₹${Number(raw.totalValue || 0).toLocaleString()} | Items: ${Array.isArray(raw.items) ? raw.items.length : 0}`;
      break;
    case 'event':
      codeOrSku = String(raw.type || 'EVENT').toUpperCase();
      categoryOrRole = String(raw.status || 'ACTIVE').toUpperCase();
      details = `Location: ${raw.stallLocation || 'Temple Stall'} | Target: ₹${Number(raw.targetRevenue || 0).toLocaleString()}`;
      break;
    case 'order':
      codeOrSku = raw.orderNumber || row.entityId;
      categoryOrRole = String(raw.paymentMethod || 'POS').toUpperCase();
      details = `Total: ₹${Number(raw.total || 0).toFixed(2)} | Cashier: ${raw.cashierName || 'Cashier'}`;
      break;
  }

  return {
    id: row.entityId,
    recycleBinId: row.id,
    type,
    name: row.entityName,
    codeOrSku,
    categoryOrRole,
    deletedAt,
    deletedBy: row.deletedBy || 'System User',
    details,
    originalData: raw,
  };
}

async function syncOrphanedSoftDeletedRecords(): Promise<void> {
  const db = requireDatabase();
  const [existingEntries, deletedProducts, deletedUsers, deletedInward, deletedEvents, deletedOrders] =
    await Promise.all([
      db.recycleBin.findMany({ select: { entityType: true, entityId: true } }),
      getDeletedProducts(),
      getDeletedUsers(),
      getDeletedInwardNotes(),
      getDeletedEvents(),
      db.pOSOrder.findMany({ where: { isDeleted: true }, include: { items: true } }),
    ]);

  const existingKeys = new Set(existingEntries.map(e => `${e.entityType}:${e.entityId}`));
  const missing: Array<{
    entityType: RecycleItemType;
    entityId: string;
    entityName: string;
    deletedData: any;
    deletedBy: string;
    deletedAt: Date;
  }> = [];

  for (const p of deletedProducts) {
    if (!existingKeys.has(`product:${p.id}`)) {
      missing.push({
        entityType: 'product',
        entityId: p.id,
        entityName: p.name,
        deletedData: p,
        deletedBy: p.deletedBy || 'Staff Member',
        deletedAt: p.deletedAt ? new Date(p.deletedAt) : new Date(),
      });
    }
  }

  for (const u of deletedUsers) {
    if (!existingKeys.has(`user:${u.id}`)) {
      missing.push({
        entityType: 'user',
        entityId: u.id,
        entityName: u.name,
        deletedData: u,
        deletedBy: u.deletedBy || 'Administrator',
        deletedAt: u.deletedAt ? new Date(u.deletedAt) : new Date(),
      });
    }
  }

  for (const n of deletedInward) {
    if (!existingKeys.has(`inward:${n.id}`)) {
      missing.push({
        entityType: 'inward',
        entityId: n.id,
        entityName: `GRN Note ${n.grnNumber}`,
        deletedData: n,
        deletedBy: n.deletedBy || n.receivedBy || 'Warehouse Staff',
        deletedAt: n.deletedAt ? new Date(n.deletedAt) : new Date(),
      });
    }
  }

  for (const e of deletedEvents) {
    if (!existingKeys.has(`event:${e.id}`)) {
      missing.push({
        entityType: 'event',
        entityId: e.id,
        entityName: e.name || 'Untitled Event',
        deletedData: e,
        deletedBy: e.deletedBy || e.managerName || 'Festival Admin',
        deletedAt: e.deletedAt ? new Date(e.deletedAt) : new Date(),
      });
    }
  }

  for (const o of deletedOrders) {
    if (!existingKeys.has(`order:${o.id}`)) {
      missing.push({
        entityType: 'order',
        entityId: o.id,
        entityName: `Order ${o.orderNumber}`,
        deletedData: o,
        deletedBy: o.deletedBy || o.cashierName || 'POS Cashier',
        deletedAt: o.deletedAt || new Date(),
      });
    }
  }

  if (missing.length > 0) {
    await db.$transaction(async tx => {
      for (const item of missing) {
        await archiveToRecycleBin(tx, item);
      }
    });
  }
}

export async function getAllRecycleBinItems(
  branchId?: string,
  actor?: { userId?: string; email?: string; role?: string }
): Promise<RecycleBinItem[]> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);
    await syncOrphanedSoftDeletedRecords();

    const roleLower = (actor?.role || '').toLowerCase().trim();
    const isAdmin =
      roleLower === 'super admin' ||
      roleLower === 'administrator' ||
      roleLower === 'system admin';

    const whereClause: any = {};
    if (!isAdmin && branchId && branchId !== '*' && branchId !== 'all-branches') {
      whereClause.OR = [
        { branchId },
        { branchId: branchId === 'branch-bangalore' ? 'BLR-05' : branchId === 'BLR-05' ? 'branch-bangalore' : branchId },
        { branchId: branchId === 'branch-mangalore' ? 'IXE-06' : branchId === 'IXE-06' ? 'branch-mangalore' : branchId },
        // Also fallback to checking inside JSONB deletedData for legacy records
        { branchId: null },
      ];
    } else if (isAdmin && branchId && branchId !== '*' && branchId !== 'all-branches') {
      whereClause.OR = [
        { branchId },
        { branchId: branchId === 'branch-bangalore' ? 'BLR-05' : branchId === 'BLR-05' ? 'branch-bangalore' : branchId },
        { branchId: branchId === 'branch-mangalore' ? 'IXE-06' : branchId === 'IXE-06' ? 'branch-mangalore' : branchId },
      ];
    }

    const rows = await db.recycleBin.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      orderBy: { deletedAt: 'desc' },
    });

    const filtered = rows.filter((r: any) => {
      if (isAdmin && (!branchId || branchId === '*' || branchId === 'all-branches')) return true;
      if (!r.branchId) {
        // Check JSONB deletedData branchId if top-level branchId is missing
        const data = (r.deletedData || {}) as any;
        const bId = data.branchId || data.branch_id;
        if (!bId) return true; // Show legacy unassigned records
        return bId === branchId || bId === (branchId === 'branch-bangalore' ? 'BLR-05' : branchId === 'BLR-05' ? 'branch-bangalore' : branchId);
      }
      return r.branchId === branchId || r.branchId === (branchId === 'branch-bangalore' ? 'BLR-05' : branchId === 'BLR-05' ? 'branch-bangalore' : branchId);
    });

    return filtered.map(formatRecycleItemFromRow);
  } catch (error) {
    handlePrismaError('getAllRecycleBinItems', error);
  }
}

async function restoreWarehouseFromSnapshot(id: string): Promise<boolean> {
  const db = requireDatabase();
  await ensureZoneSchema();
  await ensureRackSchema(db);

  return db.$transaction(async tx => {
    const entry = await tx.recycleBin.findFirst({
      where: {
        OR: [
          { entityType: 'warehouse', entityId: id },
          { id, entityType: 'warehouse' },
        ],
      },
    });
    if (!entry) return false;

    const data = (entry.deletedData || {}) as Record<string, any>;
    const existingById = await tx.warehouseZone.findUnique({ where: { id: entry.entityId } });
    const targetId = existingById
      ? `zone-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
      : entry.entityId;

    let restoreCode = String(data.code || '').trim().toUpperCase();
    const existingByCode = restoreCode
      ? await tx.warehouseZone.findFirst({
          where: { code: { equals: restoreCode, mode: 'insensitive' } },
        })
      : null;

    if (!restoreCode || existingByCode) {
      restoreCode = await allocateNextZoneCode(tx);
    }

    await tx.warehouseZone.create({
      data: {
        id: targetId,
        code: restoreCode,
        name: String(data.name || entry.entityName || 'Restored Storage Zone'),
        description: data.description || null,
        capacityLimit: Number(data.capacityLimit ?? data.capacity ?? 1000) || 1000,
        currentOccupancyPercent: Number(data.currentOccupancyPercent ?? data.currentOccupancy ?? 0) || 0,
        managerInCharge: data.managerInCharge || data.manager || 'Store Manager',
        securityLevel: data.securityLevel || (data.tempType === 'secure_cage' ? 'High' : 'Standard'),
        warehouseName: data.warehouseName || null,
        tempType: data.tempType || 'ambient',
        aislesCount: data.aislesCount != null ? Number(data.aislesCount) : 4,
        shelvesPerAisle: data.shelvesPerAisle != null ? Number(data.shelvesPerAisle) : 4,
        location: data.location || null,
        branchId: data.branchId || null,
        branchName: data.branchName || null,
      },
    });

    if (Array.isArray(data.racks) && data.racks.length > 0) {
      const seenCodes = new Set<string>();
      const racksToRestore = data.racks
        .map((r: any, idx: number) => {
          const code = String(r?.code || '').trim().toUpperCase();
          const name = String(r?.name || '').trim();
          if (!code || !name || seenCodes.has(code)) return null;
          seenCodes.add(code);
          return {
            id: `rack-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 7)}`,
            warehouseId: targetId,
            name,
            code,
            description: r?.description ? String(r.description).trim() || null : null,
          };
        })
        .filter((x: any): x is NonNullable<typeof x> => Boolean(x));

      if (racksToRestore.length > 0) {
        await tx.warehouseRack.createMany({ data: racksToRestore });
      }
    }

    await tx.recycleBin.delete({ where: { id: entry.id } });
    return true;
  });
}

async function restoreSupplierFromSnapshot(id: string): Promise<boolean> {
  const db = requireDatabase();
  await ensureSupplierSchema();

  return db.$transaction(async tx => {
    const entry = await tx.recycleBin.findFirst({
      where: {
        OR: [
          { entityType: 'supplier', entityId: id },
          { id, entityType: 'supplier' },
        ],
      },
    });
    if (!entry) return false;

    const data = (entry.deletedData || {}) as Record<string, any>;
    const existingById = await tx.supplier.findUnique({ where: { id: entry.entityId } });
    const targetId = existingById
      ? `sup-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
      : entry.entityId;

    let restoreCode = String(data.code || '').trim().toUpperCase();
    const existingByCode = restoreCode
      ? await tx.supplier.findFirst({
          where: { code: { equals: restoreCode, mode: 'insensitive' } },
        })
      : null;
    if (!restoreCode || existingByCode) {
      const all = await tx.supplier.findMany({ select: { code: true } });
      restoreCode = generateNextSupplierCode(all);
    }

    await tx.supplier.create({
      data: {
        id: targetId,
        code: restoreCode,
        name: String(data.name || entry.entityName),
        category: data.category || 'General Merchandise',
        contactPerson: data.contactPerson || '',
        phone: data.phone || '',
        email: data.email || '',
        address: data.address || null,
        city: data.city || null,
        state: data.state || null,
        pincode: data.pincode || null,
        gstin: data.gstin || null,
        pan: data.pan || null,
        paymentTerms: data.paymentTerms || 'Net 30',
        rating: Number(data.rating ?? 5) || 5,
        status: data.status === 'inactive' ? 'inactive' : 'active',
        bankName: data.bankName || null,
        bankAccountNo: data.bankAccountNo || null,
        bankIfsc: data.bankIfsc || null,
        notes: data.notes || null,
        branchId: data.branchId || null,
        branchName: data.branchName || null,
        createdAt: data.createdAt ? new Date(data.createdAt) : new Date(),
      },
    });

    await tx.recycleBin.delete({ where: { id: entry.id } });
    return true;
  });
}

async function restoreBranchFromSnapshot(id: string): Promise<boolean> {
  const db = requireDatabase();

  return db.$transaction(async tx => {
    const entry = await tx.recycleBin.findFirst({
      where: {
        OR: [
          { entityType: 'branch', entityId: id },
          { id, entityType: 'branch' },
        ],
      },
    });
    if (!entry) return false;

    const data = (entry.deletedData || {}) as Record<string, any>;
    const existingById = await tx.branch.findUnique({ where: { id: entry.entityId } });
    const targetId = existingById
      ? `branch-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
      : entry.entityId;

    let restoreCode = String(data.code || `BR-${Date.now().toString().slice(-4)}`).trim().toUpperCase();
    const existingByCode = await tx.branch.findFirst({
      where: { code: { equals: restoreCode, mode: 'insensitive' } },
    });
    if (existingByCode) {
      restoreCode = `${restoreCode}-${Date.now().toString().slice(-3)}`;
    }

    await tx.branch.create({
      data: {
        id: targetId,
        code: restoreCode,
        name: String(data.name || entry.entityName),
        location: String(data.location || data.city || 'Main Temple Campus'),
        city: String(data.city || 'Mayapur'),
        state: String(data.state || 'West Bengal'),
        phone: data.phone || null,
        email: data.email || null,
        isMain: Boolean(data.isMain),
        status: data.status === 'inactive' ? 'inactive' : 'active',
        managerName: data.managerName || null,
      },
    });

    await tx.recycleBin.delete({ where: { id: entry.id } });
    return true;
  });
}

async function restoreCategoryFromSnapshot(id: string): Promise<boolean> {
  const db = requireDatabase();

  return db.$transaction(async tx => {
    const entry = await tx.recycleBin.findFirst({
      where: {
        OR: [
          { entityType: 'category', entityId: id },
          { id, entityType: 'category' },
        ],
      },
    });
    if (!entry) return false;

    const data = (entry.deletedData || {}) as Record<string, any>;
    const name = String(data.name || entry.entityName).trim();
    const duplicateName = await tx.category.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
    if (duplicateName) {
      const err: any = new Error(`Category "${duplicateName.name}" already exists in the active catalog.`);
      err.status = 409;
      throw err;
    }

    const existingById = await tx.category.findUnique({ where: { id: entry.entityId } });
    const targetId = existingById
      ? `cat-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
      : entry.entityId;

    await tx.category.create({
      data: {
        id: targetId,
        name,
        description: data.description || null,
        branchId: data.branchId || null,
        branchName: data.branchName || null,
      },
    });

    await tx.recycleBin.delete({ where: { id: entry.id } });
    return true;
  });
}

async function restoreSalesTagFromSnapshot(id: string): Promise<boolean> {
  const db = requireDatabase();

  return db.$transaction(async tx => {
    const entry = await tx.recycleBin.findFirst({
      where: {
        OR: [
          { entityType: 'sales_tag', entityId: id },
          { id, entityType: 'sales_tag' },
        ],
      },
    });
    if (!entry) return false;

    const data = (entry.deletedData || {}) as Record<string, any>;
    const name = String(data.name || entry.entityName).trim();
    const duplicateName = await tx.salesTag.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
    if (duplicateName) {
      const err: any = new Error(`Sales tag "${duplicateName.name}" already exists in the active system.`);
      err.status = 409;
      throw err;
    }

    const existingById = await tx.salesTag.findUnique({ where: { id: entry.entityId } });
    const targetId = existingById
      ? `tag-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
      : entry.entityId;

    await tx.salesTag.create({
      data: {
        id: targetId,
        name,
        discount: Number(data.discount ?? 0) || 0,
        badgeColor: data.badgeColor || null,
        category: data.category || null,
        isDefault: Boolean(data.isDefault),
      },
    });

    await tx.recycleBin.delete({ where: { id: entry.id } });
    return true;
  });
}

export async function restoreRecycleItemService(type: RecycleItemType, id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    switch (type) {
      case 'warehouse':
        return restoreWarehouseFromSnapshot(id);
      case 'supplier':
        return restoreSupplierFromSnapshot(id);
      case 'branch':
        return restoreBranchFromSnapshot(id);
      case 'category':
        return restoreCategoryFromSnapshot(id);
      case 'sales_tag':
        return restoreSalesTagFromSnapshot(id);
      case 'product':
        return restoreProductService(id);
      case 'user':
        return restoreUserService(id);
      case 'inward':
        return restoreInwardNoteService(id);
      case 'event':
        return restoreEventService(id);
      case 'order':
        return restoreOrderService(id);
      default:
        return false;
    }
  } catch (error) {
    handlePrismaError('restoreRecycleItemService', error);
  }
}

export async function permanentDeleteRecycleItemService(type: RecycleItemType, id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    switch (type) {
      case 'product':
        return permanentDeleteProductService(id);
      case 'user':
        return permanentDeleteUserService(id);
      case 'inward':
        return permanentDeleteInwardNoteService(id);
      case 'event':
        return permanentDeleteEventService(id);
      case 'order':
        return permanentDeleteOrderService(id);
      case 'warehouse':
      case 'supplier':
      case 'branch':
      case 'category':
      case 'sales_tag': {
        const res = await db.recycleBin.deleteMany({
          where: {
            OR: [
              { entityType: type, entityId: id },
              { id, entityType: type },
            ],
          },
        });
        return res.count > 0;
      }
      default:
        return false;
    }
  } catch (error) {
    handlePrismaError('permanentDeleteRecycleItemService', error);
  }
}

export async function emptyRecycleBinService(type?: RecycleItemType): Promise<{ success: boolean; count: number }> {
  try {
    const allItems = await getAllRecycleBinItems();
    const targetItems = type ? allItems.filter(i => i.type === type) : allItems;

    let count = 0;
    for (const item of targetItems) {
      const deleted = await permanentDeleteRecycleItemService(item.type, item.id);
      if (deleted) count++;
    }

    return { success: true, count };
  } catch (error) {
    handlePrismaError('emptyRecycleBinService', error);
  }
}
