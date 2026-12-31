import { requireDatabase, handlePrismaError, isDbUnreachableError } from '../prisma';
import {
  BranchTransfer,
  BranchTransferItem,
  BranchTransferLog,
  BranchTransferStatus,
} from '../../types';
import {
  SessionPayload,
  isSuperAdminRole,
  isBranchAdminRole,
  isWarehouseManagerOrAdminRole,
  isEventStaffRole,
} from '../serverAuth';
import {
  buildBranchMatchFilter,
  expandBranchAliases,
  isGlobalBranchFilter,
} from './batchService';
import { mapPrismaZone, ensureLocationColumnsSchema } from './zoneService';
import { findZoneForReference } from '../warehouseUtils';

const TRANSFER_SEQUENCE_KEY = 'branch_transfer';
const TX_OPTS = { maxWait: 10000, timeout: 30000 };

let branchTransferSchemaEnsured = false;
let branchTransferSchemaPromise: Promise<void> | null = null;

export class BranchTransferError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'BranchTransferError';
    this.status = status;
  }
}

export interface TransferActor {
  userId: string;
  name: string;
  email: string;
  role: string;
  isSuper: boolean;
  canAccess: boolean;
  assignedBranchIds: string[];
  assignedBranchAliases: string[];
}

export async function ensureBranchTransferSchema(client?: any): Promise<void> {
  if (branchTransferSchemaEnsured) return;
  if (branchTransferSchemaPromise) return branchTransferSchemaPromise;

  branchTransferSchemaPromise = (async () => {
    const db = client || requireDatabase();
    try {
      await ensureLocationColumnsSchema(db);
      await db.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS branch_transfers (
          id TEXT PRIMARY KEY,
          transfer_number TEXT UNIQUE NOT NULL,
          source_branch_id TEXT NOT NULL,
          source_branch_name TEXT NOT NULL,
          destination_branch_id TEXT NOT NULL,
          destination_branch_name TEXT NOT NULL,
          transfer_date TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'Pending',
          remarks TEXT,
          rejection_reason TEXT,
          total_products INTEGER NOT NULL DEFAULT 0,
          total_quantity INTEGER NOT NULL DEFAULT 0,
          total_dispatched_qty INTEGER NOT NULL DEFAULT 0,
          total_received_qty INTEGER NOT NULL DEFAULT 0,
          created_by_id TEXT,
          created_by_name TEXT NOT NULL,
          created_by_role TEXT,
          approved_by_id TEXT,
          approved_by_name TEXT,
          approved_at TIMESTAMPTZ,
          rejected_by_id TEXT,
          rejected_by_name TEXT,
          rejected_at TIMESTAMPTZ,
          dispatched_by_id TEXT,
          dispatched_by_name TEXT,
          dispatched_at TIMESTAMPTZ,
          received_by_id TEXT,
          received_by_name TEXT,
          received_at TIMESTAMPTZ,
          cancelled_by_id TEXT,
          cancelled_by_name TEXT,
          cancelled_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);

      await db.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS branch_transfer_items (
          id TEXT PRIMARY KEY,
          transfer_id TEXT NOT NULL REFERENCES branch_transfers(id) ON DELETE CASCADE,
          product_id TEXT NOT NULL,
          sku TEXT NOT NULL,
          product_name TEXT NOT NULL,
          category TEXT,
          unit TEXT DEFAULT 'PCS',
          source_batch_id TEXT NOT NULL,
          batch_no TEXT NOT NULL,
          source_zone TEXT,
          grn_number TEXT,
          available_qty INTEGER NOT NULL,
          transfer_qty INTEGER NOT NULL,
          dispatched_qty INTEGER NOT NULL DEFAULT 0,
          received_qty INTEGER NOT NULL DEFAULT 0,
          cost_price DOUBLE PRECISION NOT NULL DEFAULT 0,
          selling_price DOUBLE PRECISION NOT NULL DEFAULT 0,
          destination_batch_id TEXT,
          destination_zone TEXT,
          remarks TEXT
        )
      `);

      await db.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS branch_transfer_logs (
          id TEXT PRIMARY KEY,
          transfer_id TEXT NOT NULL REFERENCES branch_transfers(id) ON DELETE CASCADE,
          action TEXT NOT NULL,
          from_status TEXT,
          to_status TEXT NOT NULL,
          actor_id TEXT,
          actor_name TEXT NOT NULL,
          actor_role TEXT,
          actor_branch_id TEXT,
          notes TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);

      await db.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS branch_transfers_src_status_idx ON branch_transfers(source_branch_id, status)`
      ).catch(() => {});
      await db.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS branch_transfers_dest_status_idx ON branch_transfers(destination_branch_id, status)`
      ).catch(() => {});
      await db.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS branch_transfers_date_idx ON branch_transfers(transfer_date)`
      ).catch(() => {});
      await db.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS branch_transfer_items_transfer_id_idx ON branch_transfer_items(transfer_id)`
      ).catch(() => {});
      await db.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS branch_transfer_items_sku_idx ON branch_transfer_items(sku)`
      ).catch(() => {});
      await db.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS branch_transfer_logs_transfer_created_idx ON branch_transfer_logs(transfer_id, created_at)`
      ).catch(() => {});

      branchTransferSchemaEnsured = true;
    } catch (err) {
      branchTransferSchemaPromise = null;
      if (isDbUnreachableError(err)) {
        handlePrismaError('ensureBranchTransferSchema', err);
      }
      throw err;
    }
  })();

  return branchTransferSchemaPromise;
}

function toIso(val: any): string | undefined {
  if (!val) return undefined;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function mapTransferItem(item: any): BranchTransferItem {
  return {
    id: item.id,
    transferId: item.transferId,
    productId: item.productId,
    sku: item.sku,
    productName: item.productName,
    category: item.category || undefined,
    unit: item.unit || 'PCS',
    sourceBatchId: item.sourceBatchId,
    batchNo: item.batchNo,
    sourceZone: item.sourceZone || undefined,
    grnNumber: item.grnNumber || undefined,
    availableQty: Number(item.availableQty || 0),
    transferQty: Number(item.transferQty || 0),
    dispatchedQty: Number(item.dispatchedQty || 0),
    receivedQty: Number(item.receivedQty || 0),
    costPrice: Number(item.costPrice || 0),
    sellingPrice: Number(item.sellingPrice || 0),
    destinationBatchId: item.destinationBatchId || undefined,
    destinationZone: item.destinationZone || undefined,
    remarks: item.remarks || undefined,
  };
}

function mapTransferLog(log: any): BranchTransferLog {
  return {
    id: log.id,
    transferId: log.transferId,
    action: log.action,
    fromStatus: log.fromStatus || undefined,
    toStatus: log.toStatus,
    actorId: log.actorId || undefined,
    actorName: log.actorName,
    actorRole: log.actorRole || undefined,
    actorBranchId: log.actorBranchId || undefined,
    notes: log.notes || undefined,
    createdAt: toIso(log.createdAt) || new Date().toISOString(),
  };
}

function mapTransfer(row: any): BranchTransfer {
  return {
    id: row.id,
    transferNumber: row.transferNumber,
    sourceBranchId: row.sourceBranchId,
    sourceBranchName: row.sourceBranchName,
    destinationBranchId: row.destinationBranchId,
    destinationBranchName: row.destinationBranchName,
    transferDate: row.transferDate,
    status: row.status as BranchTransferStatus,
    remarks: row.remarks || undefined,
    rejectionReason: row.rejectionReason || undefined,
    totalProducts: Number(row.totalProducts || 0),
    totalQuantity: Number(row.totalQuantity || 0),
    totalDispatchedQty: Number(row.totalDispatchedQty || 0),
    totalReceivedQty: Number(row.totalReceivedQty || 0),
    createdById: row.createdById || undefined,
    createdByName: row.createdByName,
    createdByRole: row.createdByRole || undefined,
    approvedById: row.approvedById || undefined,
    approvedByName: row.approvedByName || undefined,
    approvedAt: toIso(row.approvedAt),
    rejectedById: row.rejectedById || undefined,
    rejectedByName: row.rejectedByName || undefined,
    rejectedAt: toIso(row.rejectedAt),
    dispatchedById: row.dispatchedById || undefined,
    dispatchedByName: row.dispatchedByName || undefined,
    dispatchedAt: toIso(row.dispatchedAt),
    receivedById: row.receivedById || undefined,
    receivedByName: row.receivedByName || undefined,
    receivedAt: toIso(row.receivedAt),
    cancelledById: row.cancelledById || undefined,
    cancelledByName: row.cancelledByName || undefined,
    cancelledAt: toIso(row.cancelledAt),
    createdAt: toIso(row.createdAt) || new Date().toISOString(),
    updatedAt: toIso(row.updatedAt) || new Date().toISOString(),
    items: Array.isArray(row.items) ? row.items.map(mapTransferItem) : [],
    logs: Array.isArray(row.logs) ? row.logs.map(mapTransferLog) : [],
  };
}

export async function resolveTransferActor(session: SessionPayload): Promise<TransferActor> {
  const db = requireDatabase();
  const dbUser =
    (session.userId
      ? await db.user.findUnique({ where: { id: session.userId } })
      : null) ||
    (session.email
      ? await db.user.findFirst({
          where: { email: { equals: session.email.trim(), mode: 'insensitive' }, isDeleted: false },
        })
      : null);

  if (!dbUser || dbUser.isDeleted || !dbUser.isActive) {
    throw new BranchTransferError('Account is inactive or unauthorized.', 403);
  }

  const isSuper = isSuperAdminRole(dbUser.role);
  const perms = Array.isArray(dbUser.permissions) ? dbUser.permissions : [];
  const hasExplicitPerm = perms.includes('branch_transfer');
  const canAccess =
    isSuper ||
    (!isEventStaffRole(dbUser.role) &&
      (isWarehouseManagerOrAdminRole(dbUser.role) || hasExplicitPerm));

  if (!canAccess) {
    throw new BranchTransferError(
      'Forbidden: Your role does not have permission to access Branch Product Transfers.',
      403
    );
  }

  const branches = await db.branch.findMany({
    where: { status: 'active' },
    select: { id: true, code: true, name: true, city: true },
  });

  const directIds = new Set<string>();
  const addBranchCandidate = (candidate?: string | null) => {
    const clean = (candidate || '').trim();
    if (!clean || isGlobalBranchFilter(clean)) return;
    const matched = branches.find(
      b =>
        b.id.toLowerCase() === clean.toLowerCase() ||
        b.code.toLowerCase() === clean.toLowerCase() ||
        b.name.toLowerCase() === clean.toLowerCase()
    );
    if (matched) {
      directIds.add(matched.id);
    } else {
      directIds.add(clean);
    }
  };

  addBranchCandidate(dbUser.branchId);
  if (Array.isArray(dbUser.accessibleBranchIds)) {
    for (const ab of dbUser.accessibleBranchIds) {
      addBranchCandidate(ab);
    }
  }

  // Fallback fuzzy match using user.branch label if branchId is empty
  if (directIds.size === 0 && dbUser.branch && !dbUser.branch.toLowerCase().includes('all')) {
    const clean = dbUser.branch.toLowerCase().replace(/[^a-z0-9]/g, '');
    const fuzzy = branches.find(b => {
      const bName = b.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const bCity = b.city.toLowerCase().replace(/[^a-z0-9]/g, '');
      const bCode = b.code.toLowerCase().replace(/[^a-z0-9]/g, '');
      return bName.includes(clean) || clean.includes(bName) || bCity.includes(clean) || clean.includes(bCode);
    });
    if (fuzzy) directIds.add(fuzzy.id);
  }

  const assignedBranchIds = Array.from(directIds);
  const aliasSet = new Set<string>();
  for (const id of assignedBranchIds) {
    for (const a of expandBranchAliases(id)) {
      aliasSet.add(a);
    }
    aliasSet.add(id);
    const matchedBranch = branches.find(b => b.id === id);
    if (matchedBranch?.code) {
      aliasSet.add(matchedBranch.code);
    }
  }

  return {
    userId: dbUser.id,
    name: dbUser.name,
    email: dbUser.email,
    role: dbUser.role,
    isSuper,
    canAccess,
    assignedBranchIds,
    assignedBranchAliases: Array.from(aliasSet),
  };
}

export function actorMatchesBranch(actor: TransferActor, branchId?: string | null): boolean {
  if (actor.isSuper) return true;
  const raw = (branchId || '').trim();
  if (!raw) return false;
  const targetAliases = expandBranchAliases(raw).map(a => a.toLowerCase());
  const actorAliases = new Set(actor.assignedBranchAliases.map(a => a.toLowerCase()));
  return targetAliases.some(a => actorAliases.has(a));
}

function extractTransferSequence(code?: string | null): number {
  if (!code) return 0;
  const m = String(code).trim().match(/^TRF-(\d+)$/i);
  if (!m) return 0;
  const parsed = parseInt(m[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function formatTransferNumber(num: number): string {
  const safeNum = Math.max(1, Math.floor(num));
  return `TRF-${String(safeNum).padStart(3, '0')}`;
}

async function getMaxObservedTransferNumber(client: any): Promise<number> {
  const [seqRow, existingTransfers] = await Promise.all([
    client.codeSequence.findUnique({ where: { key: TRANSFER_SEQUENCE_KEY } }).catch(() => null),
    client.branchTransfer.findMany({ select: { transferNumber: true } }).catch(() => []),
  ]);

  let maxNum = Number(seqRow?.lastNumber || 0);
  for (const row of existingTransfers) {
    const n = extractTransferSequence(row.transferNumber);
    if (n > maxNum) maxNum = n;
  }
  return maxNum;
}

export async function getNextTransferNumberPreview(): Promise<string> {
  try {
    const db = requireDatabase();
    await ensureBranchTransferSchema(db);
    const maxNum = await getMaxObservedTransferNumber(db);
    return formatTransferNumber(maxNum + 1);
  } catch (error) {
    handlePrismaError('getNextTransferNumberPreview', error);
  }
}

async function allocateNextTransferNumber(tx: any): Promise<string> {
  const maxObserved = await getMaxObservedTransferNumber(tx);
  const seq = await tx.codeSequence.upsert({
    where: { key: TRANSFER_SEQUENCE_KEY },
    create: { key: TRANSFER_SEQUENCE_KEY, lastNumber: maxObserved + 1 },
    update: { lastNumber: maxObserved + 1 },
  });
  const nextVal = Math.max(Number(seq.lastNumber || 0), maxObserved + 1);
  return formatTransferNumber(nextVal);
}

export async function getSourceBranchBatchesService(
  actor: TransferActor,
  branchId: string
): Promise<{
  branchId: string;
  batches: Array<{
    batchId: string;
    batchNo: string;
    productId: string;
    sku: string;
    productName: string;
    category: string;
    unit: string;
    availableQty: number;
    costPrice: number;
    sellingPrice: number;
    warehouseZone: string;
    receivedDate: string;
    grnNumber?: string;
    edition?: string;
  }>;
}> {
  const cleanBranchId = (branchId || '').trim();
  if (!cleanBranchId || isGlobalBranchFilter(cleanBranchId)) {
    throw new BranchTransferError('Please select a specific source branch.', 400);
  }
  if (!actorMatchesBranch(actor, cleanBranchId)) {
    throw new BranchTransferError(
      'Forbidden: Branch Admins can only inspect inventory from their own assigned branch.',
      403
    );
  }

  try {
    const db = requireDatabase();
    await ensureBranchTransferSchema(db);

    const branchMatch = buildBranchMatchFilter(cleanBranchId);
    const [activeBatches, branchNullProducts] = await Promise.all([
      db.inventoryBatch.findMany({
        where: {
          remainingQuantity: { gt: 0 },
          OR: [...branchMatch, { branchId: null }],
        },
        orderBy: [{ receivedDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
      db.product.findMany({
        where: { isDeleted: false },
        select: {
          id: true,
          sku: true,
          name: true,
          category: true,
          unit: true,
          branchId: true,
          warehouseZone: true,
          price: true,
          cost: true,
        },
      }),
    ]);

    const prodByNormSku = new Map<string, any>();
    for (const p of branchNullProducts) {
      if (p.sku) prodByNormSku.set(p.sku.trim().toUpperCase(), p);
    }

    const branchAliasesLower = new Set(expandBranchAliases(cleanBranchId).map(a => a.toLowerCase()));
    const result: Array<{
      batchId: string;
      batchNo: string;
      productId: string;
      sku: string;
      productName: string;
      category: string;
      unit: string;
      availableQty: number;
      costPrice: number;
      sellingPrice: number;
      warehouseZone: string;
      receivedDate: string;
      grnNumber?: string;
      edition?: string;
    }> = [];

    for (const b of activeBatches) {
      const normSku = (b.sku || '').trim().toUpperCase();
      const prod = prodByNormSku.get(normSku);
      if (!prod) continue;

      // Include batch if its branchId matches cleanBranchId, OR it is a legacy null-branchId batch on a product belonging to cleanBranchId
      const bBranchLower = (b.branchId || '').trim().toLowerCase();
      const pBranchLower = (prod.branchId || '').trim().toLowerCase();
      const matchesExplicit = Boolean(bBranchLower && branchAliasesLower.has(bBranchLower));
      const matchesLegacyNull = !bBranchLower && Boolean(pBranchLower && branchAliasesLower.has(pBranchLower));

      if (!matchesExplicit && !matchesLegacyNull) continue;

      result.push({
        batchId: b.id,
        batchNo: b.batchNo,
        productId: prod.id,
        sku: prod.sku,
        productName: prod.name,
        category: prod.category || 'General Merchandise',
        unit: prod.unit || 'PCS',
        availableQty: Number(b.remainingQuantity || 0),
        costPrice: Number(b.costPrice ?? prod.cost ?? 0),
        sellingPrice: Number(b.sellingPrice ?? prod.price ?? 0),
        warehouseZone: b.warehouseZone || prod.warehouseZone || 'Main Warehouse',
        receivedDate: b.receivedDate || '',
        grnNumber: b.grnNumber || undefined,
        edition: b.edition || undefined,
      });
    }

    return { branchId: cleanBranchId, batches: result };
  } catch (error) {
    handlePrismaError('getSourceBranchBatchesService', error);
  }
}

export interface TransferQueryFilters {
  search?: string;
  sourceBranchId?: string;
  destinationBranchId?: string;
  branchId?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export async function getBranchTransfersService(
  actor: TransferActor,
  filters: TransferQueryFilters = {}
): Promise<{
  transfers: BranchTransfer[];
  totalCount: number;
  page: number;
  limit: number;
  totalPages: number;
  summaryCounts: Record<string, number>;
}> {
  try {
    const db = requireDatabase();
    await ensureBranchTransferSchema(db);

    const andConditions: any[] = [];

    // Strict RBAC scope for non-Super Admin: only transfers involving actor's assigned branches
    if (!actor.isSuper) {
      if (actor.assignedBranchAliases.length === 0) {
        return {
          transfers: [],
          totalCount: 0,
          page: 1,
          limit: filters.limit || 15,
          totalPages: 1,
          summaryCounts: {
            total: 0,
            Pending: 0,
            Approved: 0,
            Dispatched: 0,
            'Partially Received': 0,
            Received: 0,
            Rejected: 0,
            Cancelled: 0,
          },
        };
      }
      andConditions.push({
        OR: [
          { sourceBranchId: { in: actor.assignedBranchAliases } },
          { destinationBranchId: { in: actor.assignedBranchAliases } },
        ],
      });
    }

    // Active workspace branch filter (if not global)
    if (filters.branchId && !isGlobalBranchFilter(filters.branchId)) {
      const aliases = expandBranchAliases(filters.branchId);
      if (aliases.length > 0) {
        andConditions.push({
          OR: [
            { sourceBranchId: { in: aliases } },
            { destinationBranchId: { in: aliases } },
          ],
        });
      }
    }

    // Compute RBAC-scoped KPI summary counts (before table search/status pagination filters)
    const scopeWhere = andConditions.length > 0 ? { AND: andConditions } : {};
    const statusGrouped = await db.branchTransfer.groupBy({
      by: ['status'],
      where: scopeWhere,
      _count: { _all: true },
    });

    const summaryCounts: Record<string, number> = {
      total: 0,
      Pending: 0,
      Approved: 0,
      Dispatched: 0,
      'Partially Received': 0,
      Received: 0,
      Rejected: 0,
      Cancelled: 0,
    };
    for (const row of statusGrouped) {
      const count = Number(row._count?._all || 0);
      summaryCounts[row.status] = count;
      summaryCounts.total += count;
    }

    if (filters.sourceBranchId && !isGlobalBranchFilter(filters.sourceBranchId)) {
      andConditions.push({ sourceBranchId: { in: expandBranchAliases(filters.sourceBranchId) } });
    }
    if (filters.destinationBranchId && !isGlobalBranchFilter(filters.destinationBranchId)) {
      andConditions.push({ destinationBranchId: { in: expandBranchAliases(filters.destinationBranchId) } });
    }
    if (filters.status && filters.status !== 'all') {
      andConditions.push({ status: filters.status });
    }
    if (filters.dateFrom) {
      andConditions.push({ transferDate: { gte: filters.dateFrom } });
    }
    if (filters.dateTo) {
      andConditions.push({ transferDate: { lte: filters.dateTo } });
    }
    if (filters.search && filters.search.trim()) {
      const q = filters.search.trim();
      andConditions.push({
        OR: [
          { transferNumber: { contains: q, mode: 'insensitive' } },
          { sourceBranchName: { contains: q, mode: 'insensitive' } },
          { destinationBranchName: { contains: q, mode: 'insensitive' } },
          { createdByName: { contains: q, mode: 'insensitive' } },
          { remarks: { contains: q, mode: 'insensitive' } },
          {
            items: {
              some: {
                OR: [
                  { sku: { contains: q, mode: 'insensitive' } },
                  { productName: { contains: q, mode: 'insensitive' } },
                  { batchNo: { contains: q, mode: 'insensitive' } },
                ],
              },
            },
          },
        ],
      });
    }

    const where = andConditions.length > 0 ? { AND: andConditions } : {};
    const page = Math.max(1, Number(filters.page || 1));
    const limit = Math.min(100, Math.max(1, Number(filters.limit || 15)));
    const skip = (page - 1) * limit;

    const [totalCount, rows] = await Promise.all([
      db.branchTransfer.count({ where }),
      db.branchTransfer.findMany({
        where,
        include: {
          items: { orderBy: { id: 'asc' } },
          logs: { orderBy: { createdAt: 'asc' } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    return {
      transfers: rows.map(mapTransfer),
      totalCount,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(totalCount / limit)),
      summaryCounts,
    };
  } catch (error) {
    handlePrismaError('getBranchTransfersService', error);
  }
}

export async function getBranchTransferByIdService(
  actor: TransferActor,
  id: string
): Promise<BranchTransfer> {
  try {
    const db = requireDatabase();
    await ensureBranchTransferSchema(db);

    const row = await db.branchTransfer.findUnique({
      where: { id },
      include: {
        items: { orderBy: { id: 'asc' } },
        logs: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!row) {
      throw new BranchTransferError('Branch transfer record not found.', 404);
    }
    if (
      !actor.isSuper &&
      !actorMatchesBranch(actor, row.sourceBranchId) &&
      !actorMatchesBranch(actor, row.destinationBranchId)
    ) {
      throw new BranchTransferError(
        'Forbidden: You do not have access to this branch transfer.',
        403
      );
    }
    return mapTransfer(row);
  } catch (error) {
    handlePrismaError('getBranchTransferByIdService', error);
  }
}

export interface CreateBranchTransferInput {
  sourceBranchId: string;
  destinationBranchId: string;
  transferDate: string;
  remarks?: string;
  items: Array<{
    productId?: string;
    sourceBatchId: string;
    transferQty: number;
    remarks?: string;
  }>;
}

export async function createBranchTransferService(
  actor: TransferActor,
  input: CreateBranchTransferInput
): Promise<BranchTransfer> {
  const sourceBranchId = (input.sourceBranchId || '').trim();
  const destinationBranchId = (input.destinationBranchId || '').trim();
  const transferDate = (input.transferDate || '').trim() || new Date().toISOString().slice(0, 10);
  const remarks = (input.remarks || '').trim() || null;

  if (!sourceBranchId || isGlobalBranchFilter(sourceBranchId)) {
    throw new BranchTransferError('Source branch is required.', 400);
  }
  if (!destinationBranchId || isGlobalBranchFilter(destinationBranchId)) {
    throw new BranchTransferError('Destination branch is required.', 400);
  }
  if (sourceBranchId === destinationBranchId) {
    throw new BranchTransferError('Source and destination branches must be different.', 400);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(transferDate)) {
    throw new BranchTransferError('Transfer date must be in YYYY-MM-DD format.', 400);
  }
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new BranchTransferError('At least one product batch line is required.', 400);
  }

  // Enforce Branch Admin restriction: can ONLY initiate from their own assigned branch
  if (!actor.isSuper && !actorMatchesBranch(actor, sourceBranchId)) {
    throw new BranchTransferError(
      'Forbidden: Branch Admins can only initiate transfers from their own assigned branch.',
      403
    );
  }

  const seenBatchIds = new Set<string>();
  const normalizedItems: Array<{ sourceBatchId: string; transferQty: number; remarks: string | null }> = [];
  for (let i = 0; i < input.items.length; i++) {
    const line = input.items[i];
    const sourceBatchId = (line?.sourceBatchId || '').trim();
    const transferQty = Math.floor(Number(line?.transferQty || 0));

    if (!sourceBatchId) {
      throw new BranchTransferError(`Line #${i + 1}: Inventory batch selection is required.`, 400);
    }
    if (seenBatchIds.has(sourceBatchId)) {
      throw new BranchTransferError(
        `Duplicate batch detected on line #${i + 1}. Combine quantities for the same batch into one row.`,
        400
      );
    }
    seenBatchIds.add(sourceBatchId);

    if (!Number.isFinite(transferQty) || transferQty < 1) {
      throw new BranchTransferError(
        `Line #${i + 1}: Transfer quantity must be a whole number of at least 1.`,
        400
      );
    }
    normalizedItems.push({
      sourceBatchId,
      transferQty,
      remarks: line?.remarks ? String(line.remarks).trim() || null : null,
    });
  }

  try {
    const db = requireDatabase();
    await ensureBranchTransferSchema(db);

    const created = await db.$transaction(async tx => {
      const [srcBranch, destBranch] = await Promise.all([
        tx.branch.findUnique({ where: { id: sourceBranchId } }),
        tx.branch.findUnique({ where: { id: destinationBranchId } }),
      ]);

      if (!srcBranch) {
        throw new BranchTransferError(`Source branch "${sourceBranchId}" not found.`, 404);
      }
      if (!destBranch) {
        throw new BranchTransferError(`Destination branch "${destinationBranchId}" not found.`, 404);
      }
      if (srcBranch.id === destBranch.id) {
        throw new BranchTransferError('Source and destination branches must be different.', 400);
      }

      const srcAliasesLower = new Set(expandBranchAliases(srcBranch.id).map(a => a.toLowerCase()));

      // Duplicate submission protection: check recent identical Pending transfer within last 2 minutes
      const recentWindow = new Date(Date.now() - 2 * 60 * 1000);
      const recentPendings = await tx.branchTransfer.findMany({
        where: {
          sourceBranchId: srcBranch.id,
          destinationBranchId: destBranch.id,
          transferDate,
          status: 'Pending',
          createdAt: { gte: recentWindow },
        },
        include: { items: true },
      });

      const incomingSignature = normalizedItems
        .map(it => `${it.sourceBatchId}:${it.transferQty}`)
        .sort()
        .join('|');

      for (const recent of recentPendings) {
        const existingSig = (recent.items || [])
          .map((it: any) => `${it.sourceBatchId}:${it.transferQty}`)
          .sort()
          .join('|');
        if (existingSig === incomingSignature) {
          throw new BranchTransferError(
            `Duplicate transfer detected: ${recent.transferNumber} already requests the exact same items and quantities.`,
            409
          );
        }
      }

      // Validate each batch belongs to source branch and has sufficient available stock
      const resolvedLines: Array<{
        id: string;
        productId: string;
        sku: string;
        productName: string;
        category: string;
        unit: string;
        sourceBatchId: string;
        batchNo: string;
        sourceZone: string;
        grnNumber: string | null;
        availableQty: number;
        transferQty: number;
        costPrice: number;
        sellingPrice: number;
        remarks: string | null;
      }> = [];

      let totalQuantity = 0;

      for (let i = 0; i < normalizedItems.length; i++) {
        const line = normalizedItems[i];
        const batch = await tx.inventoryBatch.findUnique({
          where: { id: line.sourceBatchId },
        });
        if (!batch) {
          throw new BranchTransferError(`Selected inventory batch (${line.sourceBatchId}) was not found.`, 404);
        }

        const prod = await tx.product.findFirst({
          where: {
            sku: { equals: batch.sku, mode: 'insensitive' },
            isDeleted: false,
          },
        });
        if (!prod) {
          throw new BranchTransferError(`Product for batch ${batch.batchNo} (${batch.sku}) was not found.`, 404);
        }

        const bBranchLower = (batch.branchId || '').trim().toLowerCase();
        const pBranchLower = (prod.branchId || '').trim().toLowerCase();
        const batchInSource =
          (bBranchLower && srcAliasesLower.has(bBranchLower)) ||
          (!bBranchLower && pBranchLower && srcAliasesLower.has(pBranchLower));

        if (!batchInSource) {
          throw new BranchTransferError(
            `Batch ${batch.batchNo} (${prod.sku}) does not belong to source branch "${srcBranch.name}".`,
            400
          );
        }

        const available = Number(batch.remainingQuantity || 0);
        if (available < line.transferQty) {
          throw new BranchTransferError(
            `Insufficient stock for ${prod.name} (Batch ${batch.batchNo}). Available at ${srcBranch.name}: ${available}, requested: ${line.transferQty}.`,
            400
          );
        }

        totalQuantity += line.transferQty;
        resolvedLines.push({
          id: `bti-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 7)}`,
          productId: prod.id,
          sku: prod.sku,
          productName: prod.name,
          category: prod.category || 'General Merchandise',
          unit: prod.unit || 'PCS',
          sourceBatchId: batch.id,
          batchNo: batch.batchNo,
          sourceZone: batch.warehouseZone || prod.warehouseZone || 'Main Warehouse',
          grnNumber: batch.grnNumber || null,
          availableQty: available,
          transferQty: line.transferQty,
          costPrice: Number(batch.costPrice ?? prod.cost ?? 0),
          sellingPrice: Number(batch.sellingPrice ?? prod.price ?? 0),
          remarks: line.remarks,
        });
      }

      const transferNumber = await allocateNextTransferNumber(tx);
      const transferId = `trf-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

      const createdRow = await tx.branchTransfer.create({
        data: {
          id: transferId,
          transferNumber,
          sourceBranchId: srcBranch.id,
          sourceBranchName: srcBranch.name,
          destinationBranchId: destBranch.id,
          destinationBranchName: destBranch.name,
          transferDate,
          status: 'Pending',
          remarks,
          totalProducts: resolvedLines.length,
          totalQuantity,
          totalDispatchedQty: 0,
          totalReceivedQty: 0,
          createdById: actor.userId,
          createdByName: actor.name,
          createdByRole: actor.role,
          items: {
            create: resolvedLines,
          },
          logs: {
            create: [
              {
                id: `btl-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                action: 'Created Transfer Request',
                fromStatus: null,
                toStatus: 'Pending',
                actorId: actor.userId,
                actorName: actor.name,
                actorRole: actor.role,
                actorBranchId: actor.assignedBranchIds[0] || srcBranch.id,
                notes: `Created ${transferNumber} from ${srcBranch.name} to ${destBranch.name} (${resolvedLines.length} item(s), ${totalQuantity} units).${remarks ? ` Remarks: ${remarks}` : ''}`,
              },
            ],
          },
        },
        include: {
          items: { orderBy: { id: 'asc' } },
          logs: { orderBy: { createdAt: 'asc' } },
        },
      });

      await tx.auditLog.create({
        data: {
          id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          userId: actor.userId,
          staffName: actor.name,
          role: actor.role,
          branch: srcBranch.name,
          branchId: srcBranch.id,
          action: 'Branch Transfer Requested',
          module: 'Inventory',
          referenceNo: transferNumber,
          details: `Created inter-branch transfer ${transferNumber} (${srcBranch.name} -> ${destBranch.name}) for ${resolvedLines.length} SKU(s), ${totalQuantity} total units.`,
          timestamp: new Date(),
        },
      });

      return createdRow;
    }, TX_OPTS);

    return mapTransfer(created);
  } catch (error) {
    handlePrismaError('createBranchTransferService', error);
  }
}

export interface TransitionBranchTransferInput {
  id: string;
  action: 'approve' | 'reject' | 'dispatch' | 'receive' | 'cancel';
  reason?: string;
  notes?: string;
  destinationZone?: string;
  receivedItems?: Array<{
    itemId: string;
    receiveQty: number;
    destinationZone?: string;
  }>;
}

async function recalculateProductGlobalStockInTx(tx: any, sku: string) {
  const prod = await tx.product.findFirst({
    where: { sku: { equals: sku, mode: 'insensitive' }, isDeleted: false },
  });
  if (!prod) return;
  const activeBatches = await tx.inventoryBatch.findMany({
    where: { sku: { equals: prod.sku, mode: 'insensitive' }, remainingQuantity: { gt: 0 } },
  });
  const totalStock = activeBatches.reduce((sum: number, b: any) => sum + Number(b.remainingQuantity || 0), 0);
  await tx.product.update({
    where: { id: prod.id },
    data: {
      stock: totalStock,
      status: totalStock === 0 ? 'out_of_stock' : totalStock <= (prod.minStock || 5) ? 'low_stock' : 'in_stock',
      lastUpdated: new Date(),
    },
  });
}

export async function transitionBranchTransferService(
  actor: TransferActor,
  input: TransitionBranchTransferInput
): Promise<BranchTransfer> {
  const id = (input.id || '').trim();
  const action = input.action;
  if (!id) throw new BranchTransferError('Transfer ID is required.', 400);
  if (!['approve', 'reject', 'dispatch', 'receive', 'cancel'].includes(action)) {
    throw new BranchTransferError('Invalid transfer workflow action.', 400);
  }

  try {
    const db = requireDatabase();
    await ensureBranchTransferSchema(db);

    const updated = await db.$transaction(async tx => {
      const transfer = await tx.branchTransfer.findUnique({
        where: { id },
        include: {
          items: { orderBy: { id: 'asc' } },
          logs: { orderBy: { createdAt: 'asc' } },
        },
      });
      if (!transfer) {
        throw new BranchTransferError('Branch transfer not found.', 404);
      }

      const controlsSource = actor.isSuper || actorMatchesBranch(actor, transfer.sourceBranchId);
      const controlsDestination = actor.isSuper || actorMatchesBranch(actor, transfer.destinationBranchId);

      if (!controlsSource && !controlsDestination) {
        throw new BranchTransferError('Forbidden: You do not have access to this branch transfer.', 403);
      }

      const now = new Date();
      const noteText = (input.notes || input.reason || '').trim() || null;

      if (action === 'approve') {
        if (!controlsSource) {
          throw new BranchTransferError(
            `Forbidden: Only Super Admin or ${transfer.sourceBranchName} administrators can approve outgoing transfers.`,
            403
          );
        }
        if (transfer.status !== 'Pending') {
          throw new BranchTransferError(`Cannot approve transfer in "${transfer.status}" status.`, 400);
        }

        // Verify source stock is still available before approval
        for (const item of transfer.items) {
          const batch = await tx.inventoryBatch.findUnique({ where: { id: item.sourceBatchId } });
          const rem = Number(batch?.remainingQuantity || 0);
          if (!batch || rem < item.transferQty) {
            throw new BranchTransferError(
              `Cannot approve: Batch ${item.batchNo} (${item.sku}) only has ${rem} units available, requested ${item.transferQty}.`,
              400
            );
          }
        }

        const saved = await tx.branchTransfer.update({
          where: { id: transfer.id },
          data: {
            status: 'Approved',
            approvedById: actor.userId,
            approvedByName: actor.name,
            approvedAt: now,
            logs: {
              create: {
                id: `btl-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                action: 'Approved Transfer',
                fromStatus: transfer.status,
                toStatus: 'Approved',
                actorId: actor.userId,
                actorName: actor.name,
                actorRole: actor.role,
                actorBranchId: actor.assignedBranchIds[0] || transfer.sourceBranchId,
                notes: noteText || `Approved for dispatch from ${transfer.sourceBranchName}.`,
              },
            },
          },
          include: { items: { orderBy: { id: 'asc' } }, logs: { orderBy: { createdAt: 'asc' } } },
        });

        await tx.auditLog.create({
          data: {
            id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            userId: actor.userId,
            staffName: actor.name,
            role: actor.role,
            branch: transfer.sourceBranchName,
            branchId: transfer.sourceBranchId,
            action: 'Branch Transfer Approved',
            module: 'Inventory',
            referenceNo: transfer.transferNumber,
            details: `Approved branch transfer ${transfer.transferNumber} (${transfer.sourceBranchName} -> ${transfer.destinationBranchName}).`,
            timestamp: now,
          },
        });

        return saved;
      }

      if (action === 'reject') {
        if (!controlsSource) {
          throw new BranchTransferError(
            `Forbidden: Only Super Admin or ${transfer.sourceBranchName} administrators can reject outgoing transfers.`,
            403
          );
        }
        if (transfer.status !== 'Pending') {
          throw new BranchTransferError(`Cannot reject transfer in "${transfer.status}" status.`, 400);
        }
        const reason = (input.reason || input.notes || '').trim();
        if (!reason) {
          throw new BranchTransferError('Rejection reason is required.', 400);
        }

        const saved = await tx.branchTransfer.update({
          where: { id: transfer.id },
          data: {
            status: 'Rejected',
            rejectedById: actor.userId,
            rejectedByName: actor.name,
            rejectedAt: now,
            rejectionReason: reason,
            logs: {
              create: {
                id: `btl-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                action: 'Rejected Transfer',
                fromStatus: transfer.status,
                toStatus: 'Rejected',
                actorId: actor.userId,
                actorName: actor.name,
                actorRole: actor.role,
                actorBranchId: actor.assignedBranchIds[0] || transfer.sourceBranchId,
                notes: reason,
              },
            },
          },
          include: { items: { orderBy: { id: 'asc' } }, logs: { orderBy: { createdAt: 'asc' } } },
        });

        await tx.auditLog.create({
          data: {
            id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            userId: actor.userId,
            staffName: actor.name,
            role: actor.role,
            branch: transfer.sourceBranchName,
            branchId: transfer.sourceBranchId,
            action: 'Branch Transfer Rejected',
            module: 'Inventory',
            referenceNo: transfer.transferNumber,
            details: `Rejected branch transfer ${transfer.transferNumber}. Reason: ${reason}`,
            timestamp: now,
          },
        });

        return saved;
      }

      if (action === 'cancel') {
        if (!controlsSource) {
          throw new BranchTransferError(
            `Forbidden: Only Super Admin or ${transfer.sourceBranchName} administrators can cancel this transfer.`,
            403
          );
        }
        if (transfer.status !== 'Pending' && transfer.status !== 'Approved') {
          throw new BranchTransferError(
            `Transfers in "${transfer.status}" status cannot be cancelled.`,
            400
          );
        }

        const saved = await tx.branchTransfer.update({
          where: { id: transfer.id },
          data: {
            status: 'Cancelled',
            cancelledById: actor.userId,
            cancelledByName: actor.name,
            cancelledAt: now,
            logs: {
              create: {
                id: `btl-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                action: 'Cancelled Transfer',
                fromStatus: transfer.status,
                toStatus: 'Cancelled',
                actorId: actor.userId,
                actorName: actor.name,
                actorRole: actor.role,
                actorBranchId: actor.assignedBranchIds[0] || transfer.sourceBranchId,
                notes: noteText || 'Transfer cancelled prior to dispatch.',
              },
            },
          },
          include: { items: { orderBy: { id: 'asc' } }, logs: { orderBy: { createdAt: 'asc' } } },
        });

        await tx.auditLog.create({
          data: {
            id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            userId: actor.userId,
            staffName: actor.name,
            role: actor.role,
            branch: transfer.sourceBranchName,
            branchId: transfer.sourceBranchId,
            action: 'Branch Transfer Cancelled',
            module: 'Inventory',
            referenceNo: transfer.transferNumber,
            details: `Cancelled branch transfer ${transfer.transferNumber}${noteText ? ` (${noteText})` : ''}.`,
            timestamp: now,
          },
        });

        return saved;
      }

      if (action === 'dispatch') {
        if (!controlsSource) {
          throw new BranchTransferError(
            `Forbidden: Only Super Admin or ${transfer.sourceBranchName} administrators can dispatch stock.`,
            403
          );
        }
        if (transfer.status !== 'Approved') {
          throw new BranchTransferError(
            `Transfer must be in "Approved" status before dispatch (current: "${transfer.status}").`,
            400
          );
        }

        const touchedSkus = new Set<string>();
        let totalDispatched = 0;

        for (let idx = 0; idx < transfer.items.length; idx++) {
          const item = transfer.items[idx];
          const qty = Number(item.transferQty || 0);
          if (qty <= 0) continue;

          // Atomic conditional decrement guarantees zero negative stock under concurrency
          const decResult = await tx.inventoryBatch.updateMany({
            where: {
              id: item.sourceBatchId,
              remainingQuantity: { gte: qty },
            },
            data: {
              remainingQuantity: { decrement: qty },
            },
          });

          if (decResult.count === 0) {
            const currentBatch = await tx.inventoryBatch.findUnique({
              where: { id: item.sourceBatchId },
            });
            const avail = Number(currentBatch?.remainingQuantity || 0);
            throw new BranchTransferError(
              `Insufficient stock on dispatch for ${item.productName} (Batch ${item.batchNo}). Available: ${avail}, requested: ${qty}. Negative stock is not allowed.`,
              409
            );
          }

          const updatedSourceBatch = await tx.inventoryBatch.findUnique({
            where: { id: item.sourceBatchId },
          });
          if (updatedSourceBatch) {
            const newRem = Number(updatedSourceBatch.remainingQuantity || 0);
            const nextBatchStatus = newRem === 0 ? 'out_of_stock' : newRem <= 5 ? 'low_stock' : 'in_stock';
            await tx.inventoryBatch.update({
              where: { id: updatedSourceBatch.id },
              data: { status: nextBatchStatus },
            });
          }

          await tx.branchTransferItem.update({
            where: { id: item.id },
            data: { dispatchedQty: qty },
          });

          totalDispatched += qty;
          touchedSkus.add(item.sku);

          await tx.stockMovement.create({
            data: {
              id: `mov-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 7)}`,
              type: 'branch_transfer_out',
              sku: item.sku,
              productName: item.productName,
              qtyDelta: -qty,
              fromZone: item.sourceZone || transfer.sourceBranchName,
              toZone: transfer.destinationBranchName,
              warehouseId: updatedSourceBatch?.warehouseId || null,
              warehouseName: updatedSourceBatch?.warehouseName || null,
              rackId: updatedSourceBatch?.rackId || null,
              rackName: updatedSourceBatch?.rackName || null,
              rackCode: updatedSourceBatch?.rackCode || null,
              fromRackName: updatedSourceBatch?.rackName || null,
              branchId: transfer.sourceBranchId,
              branchName: transfer.sourceBranchName,
              timestamp: now,
              operator: actor.name,
              referenceNo: transfer.transferNumber,
              batchNo: item.batchNo,
            },
          });
        }

        for (const sku of touchedSkus) {
          await recalculateProductGlobalStockInTx(tx, sku);
        }

        const saved = await tx.branchTransfer.update({
          where: { id: transfer.id },
          data: {
            status: 'Dispatched',
            totalDispatchedQty: totalDispatched,
            dispatchedById: actor.userId,
            dispatchedByName: actor.name,
            dispatchedAt: now,
            logs: {
              create: {
                id: `btl-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                action: 'Dispatched Stock',
                fromStatus: transfer.status,
                toStatus: 'Dispatched',
                actorId: actor.userId,
                actorName: actor.name,
                actorRole: actor.role,
                actorBranchId: actor.assignedBranchIds[0] || transfer.sourceBranchId,
                notes:
                  noteText ||
                  `Dispatched ${totalDispatched} unit(s) from ${transfer.sourceBranchName} to ${transfer.destinationBranchName}.`,
              },
            },
          },
          include: { items: { orderBy: { id: 'asc' } }, logs: { orderBy: { createdAt: 'asc' } } },
        });

        await tx.auditLog.create({
          data: {
            id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            userId: actor.userId,
            staffName: actor.name,
            role: actor.role,
            branch: transfer.sourceBranchName,
            branchId: transfer.sourceBranchId,
            action: 'Branch Transfer Dispatched',
            module: 'Inventory',
            referenceNo: transfer.transferNumber,
            details: `Dispatched ${totalDispatched} unit(s) for ${transfer.transferNumber} (${transfer.sourceBranchName} -> ${transfer.destinationBranchName}).`,
            timestamp: now,
          },
        });

        return saved;
      }

      // action === 'receive'
      if (!controlsDestination) {
        throw new BranchTransferError(
          `Forbidden: Only Super Admin or destination branch (${transfer.destinationBranchName}) administrators can confirm receipt.`,
          403
        );
      }
      if (transfer.status !== 'Dispatched' && transfer.status !== 'Partially Received') {
        throw new BranchTransferError(
          `Receipt can only be confirmed when transfer is Dispatched or Partially Received (current: "${transfer.status}").`,
          400
        );
      }

      const dbZones = await tx.warehouseZone.findMany({ orderBy: { code: 'asc' } });
      const allZones = dbZones.map(mapPrismaZone);
      const destAliasesLower = new Set(expandBranchAliases(transfer.destinationBranchId).map(a => a.toLowerCase()));
      const destZones = allZones.filter(z => z.branchId && destAliasesLower.has(z.branchId.toLowerCase()));

      const requestedDestZoneObj = input.destinationZone
        ? findZoneForReference(input.destinationZone, destZones.length > 0 ? destZones : allZones, transfer.destinationBranchId)
        : undefined;
      const defaultDestZone =
        requestedDestZoneObj?.code ||
        destZones[0]?.code ||
        'Main Warehouse';

      const receiveByItemId = new Map<string, { receiveQty: number; destinationZone?: string }>();
      if (Array.isArray(input.receivedItems) && input.receivedItems.length > 0) {
        for (const rItem of input.receivedItems) {
          const itemId = (rItem?.itemId || '').trim();
          if (!itemId) continue;
          const qty = Math.floor(Number(rItem.receiveQty || 0));
          if (!Number.isFinite(qty) || qty < 0) {
            throw new BranchTransferError('Received quantity must be a non-negative integer.', 400);
          }
          receiveByItemId.set(itemId, {
            receiveQty: qty,
            destinationZone: rItem.destinationZone ? String(rItem.destinationZone).trim() : undefined,
          });
        }
      } else {
        // Default: receive all remaining dispatched quantities across every line
        for (const item of transfer.items) {
          const remaining = Math.max(0, Number(item.dispatchedQty) - Number(item.receivedQty));
          receiveByItemId.set(item.id, { receiveQty: remaining });
        }
      }

      let newlyReceivedTotal = 0;
      const touchedSkus = new Set<string>();
      const receiptSummaries: string[] = [];

      const destBranchBatches = await tx.inventoryBatch.findMany({
        where: {
          OR: buildBranchMatchFilter(transfer.destinationBranchId),
        },
      });

      for (let idx = 0; idx < transfer.items.length; idx++) {
        const item = transfer.items[idx];
        const entry = receiveByItemId.get(item.id);
        const qtyNow = entry ? entry.receiveQty : 0;
        const maxRemaining = Math.max(0, Number(item.dispatchedQty) - Number(item.receivedQty));

        if (qtyNow > maxRemaining) {
          throw new BranchTransferError(
            `Cannot receive ${qtyNow} units for ${item.productName} (Batch ${item.batchNo}): only ${maxRemaining} dispatched unit(s) remain unreceived.`,
            400
          );
        }
        if (qtyNow <= 0) continue;

        const itemZoneObj = entry?.destinationZone
          ? findZoneForReference(entry.destinationZone, destZones.length > 0 ? destZones : allZones, transfer.destinationBranchId)
          : requestedDestZoneObj || destZones[0];
        const destZoneCode = itemZoneObj?.code || defaultDestZone;

        // Preserve existing destination batch metadata & pricing:
        // Only increment an existing batch if SKU, batchNo, branch, zone, costPrice, AND sellingPrice match!
        // Otherwise create a distinct destination InventoryBatch so destination branch's existing batch info is never overwritten.
        const matchingDestBatch = destBranchBatches.find((b: any) => {
          if ((b.sku || '').trim().toUpperCase() !== item.sku.trim().toUpperCase()) return false;
          if ((b.batchNo || '').trim().toLowerCase() !== item.batchNo.trim().toLowerCase()) return false;
          const sameCost = Math.abs(Number(b.costPrice || 0) - Number(item.costPrice || 0)) < 0.01;
          const sameSell = Math.abs(Number(b.sellingPrice || 0) - Number(item.sellingPrice || 0)) < 0.01;
          const sameZone = !b.warehouseZone || b.warehouseZone.trim().toLowerCase() === destZoneCode.trim().toLowerCase();
          return sameCost && sameSell && sameZone;
        });

        let destBatchId = item.destinationBatchId || null;

        if (matchingDestBatch) {
          const nextRem = Number(matchingDestBatch.remainingQuantity || 0) + qtyNow;
          const nextTot = Number(matchingDestBatch.totalQuantity || 0) + qtyNow;
          await tx.inventoryBatch.update({
            where: { id: matchingDestBatch.id },
            data: {
              remainingQuantity: nextRem,
              totalQuantity: nextTot,
              status: nextRem > 5 ? 'in_stock' : 'low_stock',
              warehouseZone: matchingDestBatch.warehouseZone || destZoneCode,
              warehouseId: matchingDestBatch.warehouseId || itemZoneObj?.id || null,
              warehouseName: matchingDestBatch.warehouseName || itemZoneObj?.name || null,
            },
          });
          matchingDestBatch.remainingQuantity = nextRem;
          matchingDestBatch.totalQuantity = nextTot;
          destBatchId = matchingDestBatch.id;
        } else {
          const newDestBatchId = `bat-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 8)}`;
          const createdDestBatch = await tx.inventoryBatch.create({
            data: {
              id: newDestBatchId,
              sku: item.sku,
              batchNo: item.batchNo,
              receivedDate: transfer.transferDate || now.toISOString().slice(0, 10),
              costPrice: Number(item.costPrice || 0),
              sellingPrice: Number(item.sellingPrice || 0),
              totalQuantity: qtyNow,
              remainingQuantity: qtyNow,
              warehouseZone: destZoneCode,
              warehouseId: itemZoneObj?.id || null,
              warehouseName: itemZoneObj?.name || null,
              status: qtyNow > 5 ? 'in_stock' : 'low_stock',
              grnNumber: item.grnNumber || transfer.transferNumber,
              branchId: transfer.destinationBranchId,
              branchName: transfer.destinationBranchName,
              createdAt: now,
            },
          });
          destBranchBatches.push(createdDestBatch);
          destBatchId = newDestBatchId;
        }

        await tx.branchTransferItem.update({
          where: { id: item.id },
          data: {
            receivedQty: Number(item.receivedQty || 0) + qtyNow,
            destinationBatchId: destBatchId,
            destinationZone: destZoneCode,
          },
        });

        newlyReceivedTotal += qtyNow;
        touchedSkus.add(item.sku);
        receiptSummaries.push(`${item.sku} [${item.batchNo}]: +${qtyNow}`);

        await tx.stockMovement.create({
          data: {
            id: `mov-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 7)}`,
            type: 'branch_transfer_in',
            sku: item.sku,
            productName: item.productName,
            qtyDelta: qtyNow,
            fromZone: item.sourceZone || transfer.sourceBranchName,
            toZone: destZoneCode,
            warehouseId: itemZoneObj?.id || null,
            warehouseName: itemZoneObj?.name || null,
            branchId: transfer.destinationBranchId,
            branchName: transfer.destinationBranchName,
            timestamp: now,
            operator: actor.name,
            referenceNo: transfer.transferNumber,
            batchNo: item.batchNo,
          },
        });
      }

      if (newlyReceivedTotal <= 0) {
        throw new BranchTransferError('Enter a received quantity greater than 0 for at least one item.', 400);
      }

      for (const sku of touchedSkus) {
        await recalculateProductGlobalStockInTx(tx, sku);
      }

      const refreshedItems = await tx.branchTransferItem.findMany({
        where: { transferId: transfer.id },
      });
      const totalReceivedNow = refreshedItems.reduce((sum: number, it: any) => sum + Number(it.receivedQty || 0), 0);
      const allFullyReceived = refreshedItems.every(
        (it: any) => Number(it.receivedQty || 0) >= Number(it.dispatchedQty || 0)
      );
      const nextStatus: BranchTransferStatus = allFullyReceived ? 'Received' : 'Partially Received';

      const saved = await tx.branchTransfer.update({
        where: { id: transfer.id },
        data: {
          status: nextStatus,
          totalReceivedQty: totalReceivedNow,
          receivedById: actor.userId,
          receivedByName: actor.name,
          receivedAt: now,
          logs: {
            create: {
              id: `btl-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
              action: allFullyReceived ? 'Confirmed Full Receipt' : 'Confirmed Partial Receipt',
              fromStatus: transfer.status,
              toStatus: nextStatus,
              actorId: actor.userId,
              actorName: actor.name,
              actorRole: actor.role,
              actorBranchId: actor.assignedBranchIds[0] || transfer.destinationBranchId,
              notes:
                (noteText ? `${noteText} • ` : '') +
                `Received ${newlyReceivedTotal} unit(s) at ${transfer.destinationBranchName} (${receiptSummaries.join(', ')}).`,
            },
          },
        },
        include: { items: { orderBy: { id: 'asc' } }, logs: { orderBy: { createdAt: 'asc' } } },
      });

      await tx.auditLog.create({
        data: {
          id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          userId: actor.userId,
          staffName: actor.name,
          role: actor.role,
          branch: transfer.destinationBranchName,
          branchId: transfer.destinationBranchId,
          action: allFullyReceived ? 'Branch Transfer Received' : 'Branch Transfer Partially Received',
          module: 'Inventory',
          referenceNo: transfer.transferNumber,
          details: `Received ${newlyReceivedTotal} unit(s) for ${transfer.transferNumber} at ${transfer.destinationBranchName} (${receiptSummaries.join(', ')}).`,
          timestamp: now,
        },
      });

      return saved;
    }, TX_OPTS);

    return mapTransfer(updated);
  } catch (error) {
    handlePrismaError('transitionBranchTransferService', error);
  }
}
