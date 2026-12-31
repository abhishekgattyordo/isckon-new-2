import { WarehouseRack, WarehouseZone } from '../../types';
import { requireDatabase, handlePrismaError, isDbUnreachableError } from '../prisma';
import { archiveToRecycleBin } from './recycleArchive';
import { findZoneForReference } from '../warehouseUtils';

const ZONE_SEQUENCE_KEY = 'warehouse_zone';
let rackSchemaEnsured = false;
let rackSchemaPromise: Promise<void> | null = null;
let locationColumnsEnsured = false;
let locationColumnsPromise: Promise<void> | null = null;

export class ZoneValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ZoneValidationError';
    this.status = status;
  }
}

export async function ensureZoneSchema(): Promise<void> {
  // Non-blocking no-op for warehouse_zones
}

export async function ensureRackSchema(client?: any): Promise<void> {
  if (rackSchemaEnsured) return;
  if (rackSchemaPromise) return rackSchemaPromise;

  rackSchemaPromise = (async () => {
    const db = client || requireDatabase();
    try {
      await db.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS warehouse_racks (
          id TEXT PRIMARY KEY,
          warehouse_id TEXT NOT NULL REFERENCES warehouse_zones(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          code TEXT NOT NULL,
          description TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await db.$executeRawUnsafe(
        `CREATE UNIQUE INDEX IF NOT EXISTS warehouse_racks_warehouse_id_code_key ON warehouse_racks(warehouse_id, code)`
      ).catch(() => {});
      await db.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS warehouse_racks_warehouse_id_idx ON warehouse_racks(warehouse_id)`
      ).catch(() => {});
      rackSchemaEnsured = true;
    } catch (err) {
      rackSchemaPromise = null;
      if (isDbUnreachableError(err)) {
        handlePrismaError('ensureRackSchema', err);
      }
      throw err;
    }
  })();

  return rackSchemaPromise;
}

export async function ensureLocationColumnsSchema(client?: any): Promise<void> {
  if (locationColumnsEnsured) return;
  if (locationColumnsPromise) return locationColumnsPromise;

  locationColumnsPromise = (async () => {
    const db = client || requireDatabase();
    try {
      await ensureRackSchema(db);
      const statements = [
        `ALTER TABLE products ADD COLUMN IF NOT EXISTS warehouse_id TEXT`,
        `ALTER TABLE products ADD COLUMN IF NOT EXISTS warehouse_name TEXT`,
        `ALTER TABLE products ADD COLUMN IF NOT EXISTS rack_id TEXT`,
        `ALTER TABLE products ADD COLUMN IF NOT EXISTS rack_name TEXT`,
        `ALTER TABLE products ADD COLUMN IF NOT EXISTS rack_code TEXT`,
        `CREATE INDEX IF NOT EXISTS products_warehouse_id_rack_id_idx ON products(warehouse_id, rack_id)`,

        `ALTER TABLE inventory_batches ADD COLUMN IF NOT EXISTS warehouse_id TEXT`,
        `ALTER TABLE inventory_batches ADD COLUMN IF NOT EXISTS warehouse_name TEXT`,
        `ALTER TABLE inventory_batches ADD COLUMN IF NOT EXISTS rack_id TEXT`,
        `ALTER TABLE inventory_batches ADD COLUMN IF NOT EXISTS rack_name TEXT`,
        `ALTER TABLE inventory_batches ADD COLUMN IF NOT EXISTS rack_code TEXT`,
        `CREATE INDEX IF NOT EXISTS inventory_batches_warehouse_id_rack_id_idx ON inventory_batches(warehouse_id, rack_id)`,

        `ALTER TABLE material_inward_notes ADD COLUMN IF NOT EXISTS warehouse_id TEXT`,
        `ALTER TABLE material_inward_notes ADD COLUMN IF NOT EXISTS warehouse_name TEXT`,

        `ALTER TABLE material_inward_note_items ADD COLUMN IF NOT EXISTS warehouse_id TEXT`,
        `ALTER TABLE material_inward_note_items ADD COLUMN IF NOT EXISTS warehouse_name TEXT`,
        `ALTER TABLE material_inward_note_items ADD COLUMN IF NOT EXISTS rack_id TEXT`,
        `ALTER TABLE material_inward_note_items ADD COLUMN IF NOT EXISTS rack_name TEXT`,
        `ALTER TABLE material_inward_note_items ADD COLUMN IF NOT EXISTS rack_code TEXT`,

        `ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS warehouse_id TEXT`,
        `ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS warehouse_name TEXT`,
        `ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS rack_id TEXT`,
        `ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS rack_name TEXT`,
        `ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS rack_code TEXT`,
        `ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS from_rack_name TEXT`,
        `ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS to_rack_name TEXT`,
        `CREATE INDEX IF NOT EXISTS stock_movements_warehouse_id_rack_id_idx ON stock_movements(warehouse_id, rack_id)`,
      ];

      for (const stmt of statements) {
        await db.$executeRawUnsafe(stmt);
      }

      locationColumnsEnsured = true;
    } catch (err) {
      locationColumnsPromise = null;
      if (isDbUnreachableError(err)) {
        handlePrismaError('ensureLocationColumnsSchema', err);
      }
      throw err;
    }
  })();

  return locationColumnsPromise;
}

export function extractZoneSequenceNumber(code?: string | null): number {
  if (!code) return 0;
  const match = String(code).trim().match(/^ZONE-(\d+)$/i);
  if (!match) return 0;
  const parsed = parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function formatZoneCode(num: number): string {
  const safeNum = Math.max(1, Math.floor(num));
  return `ZONE-${String(safeNum).padStart(3, '0')}`;
}

export function mapPrismaRack(r: any): WarehouseRack {
  return {
    id: r.id,
    warehouseId: r.warehouseId,
    name: r.name,
    code: r.code,
    description: r.description || '',
    createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt ? String(r.createdAt) : undefined,
    updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : r.updatedAt ? String(r.updatedAt) : undefined,
  };
}

export function mapPrismaZone(z: any): WarehouseZone {
  return {
    id: z.id,
    code: z.code,
    name: z.name,
    description: z.description || '',
    capacity: Number(z.capacityLimit) || 1000,
    currentOccupancy: Number(z.currentOccupancyPercent) || 0,
    tempType: (z.tempType || 'ambient') as WarehouseZone['tempType'],
    manager: z.managerInCharge || 'Store Manager',
    activeSKUs: 0,
    warehouseName: z.warehouseName || undefined,
    aislesCount: z.aislesCount != null ? Number(z.aislesCount) : 4,
    shelvesPerAisle: z.shelvesPerAisle != null ? Number(z.shelvesPerAisle) : 4,
    location: z.location || '',
    branchId: z.branchId || undefined,
    branchName: z.branchName || undefined,
    racks: Array.isArray(z.racks) ? z.racks.map(mapPrismaRack) : [],
  };
}

export interface RackInput {
  id?: string;
  name?: string;
  code?: string;
  description?: string;
}

function validateAndNormalizeRacks(rawRacks?: RackInput[]): Array<{ id: string; name: string; code: string; description: string | null }> {
  if (!Array.isArray(rawRacks) || rawRacks.length === 0) return [];

  const normalized: Array<{ id: string; name: string; code: string; description: string | null }> = [];
  const seenCodes = new Set<string>();

  for (let i = 0; i < rawRacks.length; i++) {
    const r = rawRacks[i];
    const name = String(r?.name || '').trim();
    const code = String(r?.code || '').trim().toUpperCase();
    const description = r?.description ? String(r.description).trim() || null : null;

    if (!name) {
      throw new ZoneValidationError(`Rack #${i + 1}: Rack Name is required.`, 400);
    }
    if (!code) {
      throw new ZoneValidationError(`Rack #${i + 1} ("${name}"): Rack Code is required.`, 400);
    }
    if (seenCodes.has(code)) {
      throw new ZoneValidationError(`Duplicate rack code "${code}" within the same warehouse.`, 409);
    }
    seenCodes.add(code);

    normalized.push({
      id: r?.id || `rack-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 7)}`,
      name,
      code,
      description,
    });
  }

  return normalized;
}

async function getMaxObservedZoneNumber(client: any): Promise<number> {
  const [seqRow, activeZones, recycledWarehouses] = await Promise.all([
    client.codeSequence.findUnique({ where: { key: ZONE_SEQUENCE_KEY } }).catch(() => null),
    client.warehouseZone.findMany({ select: { code: true } }),
    client.recycleBin
      .findMany({ where: { entityType: 'warehouse' }, select: { deletedData: true } })
      .catch(() => []),
  ]);

  let maxNum = Number(seqRow?.lastNumber || 0);
  for (const z of activeZones) {
    const n = extractZoneSequenceNumber(z.code);
    if (n > maxNum) maxNum = n;
  }
  for (const r of recycledWarehouses) {
    const code = (r?.deletedData as any)?.code;
    const n = extractZoneSequenceNumber(code);
    if (n > maxNum) maxNum = n;
  }
  return maxNum;
}

export async function getNextZoneCodePreview(): Promise<string> {
  try {
    const db = requireDatabase();
    await ensureZoneSchema();
    const maxNum = await getMaxObservedZoneNumber(db);
    return formatZoneCode(maxNum + 1);
  } catch (error) {
    handlePrismaError('getNextZoneCodePreview', error);
  }
}

export async function allocateNextZoneCode(tx: any): Promise<string> {
  const observedMax = await getMaxObservedZoneNumber(tx);

  await tx.$executeRaw`
    INSERT INTO "code_sequences" ("key", "last_number", "updated_at")
    VALUES (${ZONE_SEQUENCE_KEY}, ${observedMax}, CURRENT_TIMESTAMP)
    ON CONFLICT ("key") DO NOTHING
  `;

  const rows = await tx.$queryRaw<Array<{ last_number: number }>>`
    UPDATE "code_sequences"
    SET "last_number" = GREATEST("last_number", ${observedMax}) + 1,
        "updated_at" = CURRENT_TIMESTAMP
    WHERE "key" = ${ZONE_SEQUENCE_KEY}
    RETURNING "last_number"
  `;

  let nextNum = Number(rows?.[0]?.last_number || observedMax + 1);
  let candidate = formatZoneCode(nextNum);

  // Guarantee uniqueness against any active or recycled zone
  while (true) {
    const existingActive = await tx.warehouseZone.findFirst({
      where: { code: { equals: candidate, mode: 'insensitive' } },
      select: { id: true },
    });
    if (!existingActive) break;

    nextNum += 1;
    candidate = formatZoneCode(nextNum);
    await tx.$executeRaw`
      UPDATE "code_sequences"
      SET "last_number" = GREATEST("last_number", ${nextNum}),
          "updated_at" = CURRENT_TIMESTAMP
      WHERE "key" = ${ZONE_SEQUENCE_KEY}
    `;
  }

  return candidate;
}

export async function getWarehouseZones(branchId?: string): Promise<WarehouseZone[]> {
  try {
    const db = requireDatabase();
    await ensureRackSchema(db);
    const dbZones = await db.warehouseZone.findMany({
      include: {
        racks: {
          orderBy: { code: 'asc' },
        },
      },
      orderBy: { code: 'asc' },
    });

    let mapped: WarehouseZone[] = dbZones.map(mapPrismaZone);

    if (branchId && branchId !== '*' && branchId !== 'all-branches') {
      mapped = mapped.filter(z => !z.branchId || z.branchId === branchId);
    }

    return mapped;
  } catch (error) {
    handlePrismaError('getWarehouseZones', error);
  }
}

export async function getWarehouseZoneById(id: string): Promise<WarehouseZone | null> {
  try {
    const db = requireDatabase();
    await ensureRackSchema(db);
    const zone = await db.warehouseZone.findUnique({
      where: { id },
      include: {
        racks: {
          orderBy: { code: 'asc' },
        },
      },
    });
    return zone ? mapPrismaZone(zone) : null;
  } catch (error) {
    handlePrismaError('getWarehouseZoneById', error);
  }
}

export async function createWarehouseZone(
  data: Partial<WarehouseZone> & { racks?: RackInput[] }
): Promise<WarehouseZone> {
  const newId = data.id || `zone-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const name = (data.name || '').trim() || 'New Storage Zone';
  const capacity = Number(data.capacity) || 1000;
  const manager = (data.manager || '').trim() || 'Store Manager';
  const warehouseName = data.warehouseName?.trim() || null;
  const branchId = data.branchId && data.branchId !== 'all-branches' ? data.branchId : null;

  const validatedRacks = validateAndNormalizeRacks(data.racks);

  try {
    const db = requireDatabase();
    await ensureRackSchema(db);

    const created = await db.$transaction(async tx => {
      // Prevent duplicate warehouse/zone name within the same facility and branch
      const duplicateWarehouse = await tx.warehouseZone.findFirst({
        where: {
          name: { equals: name, mode: 'insensitive' },
          ...(warehouseName ? { warehouseName: { equals: warehouseName, mode: 'insensitive' } } : {}),
          ...(branchId ? { branchId } : {}),
        },
        select: { id: true, code: true },
      });
      if (duplicateWarehouse) {
        throw new ZoneValidationError(
          `A warehouse/zone named "${name}" already exists (${duplicateWarehouse.code}).`,
          409
        );
      }

      // Backend-authoritative sequential code (ZONE-001, ZONE-002, ...), never reused
      const sequentialCode = await allocateNextZoneCode(tx);

      const zoneRecord = await tx.warehouseZone.create({
        data: {
          id: newId,
          code: sequentialCode,
          name,
          description: data.description?.trim() || null,
          capacityLimit: capacity,
          currentOccupancyPercent: Number(data.currentOccupancy) || 0,
          managerInCharge: manager,
          securityLevel: data.tempType === 'secure_cage' ? 'High' : 'Standard',
          warehouseName,
          tempType: data.tempType || 'ambient',
          aislesCount: data.aislesCount != null ? Number(data.aislesCount) : 4,
          shelvesPerAisle: data.shelvesPerAisle != null ? Number(data.shelvesPerAisle) : 4,
          location: data.location?.trim() || null,
          branchId,
          branchName: data.branchName || null,
        },
      });

      if (validatedRacks.length > 0) {
        await tx.warehouseRack.createMany({
          data: validatedRacks.map(r => ({
            id: r.id,
            warehouseId: zoneRecord.id,
            name: r.name,
            code: r.code,
            description: r.description,
          })),
        });
      }

      return tx.warehouseZone.findUnique({
        where: { id: zoneRecord.id },
        include: {
          racks: {
            orderBy: { code: 'asc' },
          },
        },
      });
    }, { maxWait: 10000, timeout: 30000 });

    return mapPrismaZone(created);
  } catch (error) {
    if (error instanceof ZoneValidationError) throw error;
    handlePrismaError('createWarehouseZone', error);
  }
}

export async function updateWarehouseZone(id: string, updates: Partial<WarehouseZone>): Promise<WarehouseZone | null> {
  try {
    const db = requireDatabase();
    await ensureRackSchema(db);
    const existing = await db.warehouseZone.findUnique({ where: { id } });
    if (!existing) return null;

    // Prevent renaming into an existing duplicate warehouse in same facility/branch
    const nextName = updates.name !== undefined ? updates.name.trim() : existing.name;
    const nextWarehouseName =
      updates.warehouseName !== undefined ? updates.warehouseName?.trim() || null : existing.warehouseName;
    const nextBranchId =
      updates.branchId !== undefined
        ? updates.branchId && updates.branchId !== 'all-branches'
          ? updates.branchId
          : null
        : existing.branchId;

    if (updates.name !== undefined || updates.warehouseName !== undefined) {
      const duplicate = await db.warehouseZone.findFirst({
        where: {
          id: { not: id },
          name: { equals: nextName, mode: 'insensitive' },
          ...(nextWarehouseName ? { warehouseName: { equals: nextWarehouseName, mode: 'insensitive' } } : {}),
          ...(nextBranchId ? { branchId: nextBranchId } : {}),
        },
        select: { id: true, code: true },
      });
      if (duplicate) {
        throw new ZoneValidationError(
          `A warehouse/zone named "${nextName}" already exists (${duplicate.code}).`,
          409
        );
      }
    }

    // Preserve Zone Code on edit (never mutate existing.code)
    const updated = await db.warehouseZone.update({
      where: { id },
      data: {
        ...(updates.name !== undefined ? { name: nextName } : {}),
        ...(updates.description !== undefined ? { description: updates.description?.trim() || null } : {}),
        ...(updates.capacity !== undefined ? { capacityLimit: Number(updates.capacity) || 1000 } : {}),
        ...(updates.currentOccupancy !== undefined ? { currentOccupancyPercent: Number(updates.currentOccupancy) || 0 } : {}),
        ...(updates.manager !== undefined ? { managerInCharge: updates.manager.trim() } : {}),
        ...(updates.warehouseName !== undefined ? { warehouseName: nextWarehouseName } : {}),
        ...(updates.tempType !== undefined ? { tempType: updates.tempType } : {}),
        ...(updates.aislesCount !== undefined ? { aislesCount: Number(updates.aislesCount) || 4 } : {}),
        ...(updates.shelvesPerAisle !== undefined ? { shelvesPerAisle: Number(updates.shelvesPerAisle) || 4 } : {}),
        ...(updates.location !== undefined ? { location: updates.location?.trim() || null } : {}),
        ...(updates.branchId !== undefined ? { branchId: nextBranchId } : {}),
        ...(updates.branchName !== undefined ? { branchName: updates.branchName || null } : {}),
      },
      include: {
        racks: {
          orderBy: { code: 'asc' },
        },
      },
    });

    return mapPrismaZone(updated);
  } catch (error) {
    if (error instanceof ZoneValidationError) throw error;
    handlePrismaError('updateWarehouseZone', error);
  }
}

export async function deleteWarehouseZone(id: string, deletedBy = 'System User'): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRackSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.warehouseZone.findUnique({
        where: { id },
        include: {
          racks: {
            orderBy: { code: 'asc' },
          },
        },
      });
      if (!existing) return false;

      const snapshot = mapPrismaZone(existing);

      // Persist full snapshot (including racks) into RecycleBin BEFORE removing active record
      await archiveToRecycleBin(tx, {
        entityType: 'warehouse',
        entityId: existing.id,
        entityName: existing.name,
        deletedData: snapshot,
        deletedBy,
      });

      await tx.warehouseZone.delete({ where: { id } });
      return true;
    }, { maxWait: 10000, timeout: 30000 });
  } catch (error) {
    handlePrismaError('deleteWarehouseZone', error);
  }
}

export async function getRacksByWarehouse(warehouseId: string): Promise<WarehouseRack[]> {
  try {
    const db = requireDatabase();
    await ensureRackSchema(db);
    const racks = await db.warehouseRack.findMany({
      where: { warehouseId },
      orderBy: { code: 'asc' },
    });
    return racks.map(mapPrismaRack);
  } catch (error) {
    handlePrismaError('getRacksByWarehouse', error);
  }
}

export async function getRackByIdWithWarehouse(rackId: string): Promise<{ rack: WarehouseRack; warehouse: WarehouseZone } | null> {
  try {
    const db = requireDatabase();
    await ensureRackSchema(db);
    const rack = await db.warehouseRack.findUnique({
      where: { id: rackId },
      include: { warehouse: true },
    });
    if (!rack || !rack.warehouse) return null;
    return {
      rack: mapPrismaRack(rack),
      warehouse: mapPrismaZone(rack.warehouse),
    };
  } catch (error) {
    handlePrismaError('getRackByIdWithWarehouse', error);
  }
}

export async function createRackForWarehouse(
  warehouseId: string,
  input: RackInput
): Promise<WarehouseRack> {
  const name = String(input?.name || '').trim();
  const code = String(input?.code || '').trim().toUpperCase();
  const description = input?.description ? String(input.description).trim() || null : null;

  if (!name) {
    throw new ZoneValidationError('Rack Name is required.', 400);
  }
  if (!code) {
    throw new ZoneValidationError('Rack Code is required.', 400);
  }

  try {
    const db = requireDatabase();
    await ensureRackSchema(db);

    const created = await db.$transaction(async tx => {
      const warehouse = await tx.warehouseZone.findUnique({
        where: { id: warehouseId },
        select: { id: true },
      });
      if (!warehouse) {
        throw new ZoneValidationError('Warehouse not found.', 404);
      }

      const duplicate = await tx.warehouseRack.findFirst({
        where: {
          warehouseId,
          code: { equals: code, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ZoneValidationError(`Rack Code "${code}" already exists in this warehouse.`, 409);
      }

      return tx.warehouseRack.create({
        data: {
          id: input.id || `rack-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          warehouseId,
          name,
          code,
          description,
        },
      });
    }, { maxWait: 10000, timeout: 30000 });

    return mapPrismaRack(created);
  } catch (error) {
    if (error instanceof ZoneValidationError) throw error;
    handlePrismaError('createRackForWarehouse', error);
  }
}

export async function updateRackForWarehouse(
  rackId: string,
  updates: RackInput
): Promise<WarehouseRack | null> {
  try {
    const db = requireDatabase();
    await ensureRackSchema(db);

    const existing = await db.warehouseRack.findUnique({ where: { id: rackId } });
    if (!existing) return null;

    const nextName = updates.name !== undefined ? String(updates.name).trim() : existing.name;
    const nextCode = updates.code !== undefined ? String(updates.code).trim().toUpperCase() : existing.code;
    const nextDescription =
      updates.description !== undefined ? String(updates.description || '').trim() || null : existing.description;

    if (!nextName) {
      throw new ZoneValidationError('Rack Name is required.', 400);
    }
    if (!nextCode) {
      throw new ZoneValidationError('Rack Code is required.', 400);
    }

    const duplicate = await db.warehouseRack.findFirst({
      where: {
        id: { not: rackId },
        warehouseId: existing.warehouseId,
        code: { equals: nextCode, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ZoneValidationError(`Rack Code "${nextCode}" already exists in this warehouse.`, 409);
    }

    const updated = await db.warehouseRack.update({
      where: { id: rackId },
      data: {
        name: nextName,
        code: nextCode,
        description: nextDescription,
      },
    });

    return mapPrismaRack(updated);
  } catch (error) {
    if (error instanceof ZoneValidationError) throw error;
    handlePrismaError('updateRackForWarehouse', error);
  }
}

export async function deleteRackById(rackId: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRackSchema(db);

    const existing = await db.warehouseRack.findUnique({ where: { id: rackId }, select: { id: true } });
    if (!existing) return false;

    await db.warehouseRack.delete({ where: { id: rackId } });
    return true;
  } catch (error) {
    handlePrismaError('deleteRackById', error);
  }
}

export interface ResolvedWarehouseRack {
  warehouseId?: string;
  warehouseCode: string;
  warehouseName?: string;
  warehouseBranchId?: string;
  warehouseBranchName?: string;
  rackId?: string;
  rackName?: string;
  rackCode?: string;
  racksCount: number;
}

export async function resolveAndValidateWarehouseRackInTx(
  tx: any,
  opts: {
    warehouseId?: string | null;
    warehouseZone?: string | null;
    rackId?: string | null;
    branchId?: string | null;
    requireRack?: boolean;
    requireRackEvenIfEmpty?: boolean;
  }
): Promise<ResolvedWarehouseRack> {
  const dbZones = await tx.warehouseZone.findMany({ orderBy: { code: 'asc' } });
  const allZones: WarehouseZone[] = dbZones.map(mapPrismaZone);

  const requestedWarehouseId = (opts.warehouseId || '').trim();
  const requestedWarehouseRef = (opts.warehouseZone || '').trim();
  const requestedRackId = (opts.rackId || '').trim();
  const rawBranch = (opts.branchId || '').trim();
  const effectiveBranch =
    rawBranch && rawBranch !== '*' && rawBranch !== 'all-branches' && rawBranch !== 'all' && rawBranch !== 'branch-all'
      ? rawBranch
      : undefined;

  let targetZone: WarehouseZone | undefined;
  if (requestedWarehouseId) {
    targetZone = allZones.find(z => z.id === requestedWarehouseId);
    if (!targetZone) {
      throw new ZoneValidationError('Selected warehouse was not found.', 404);
    }
  } else {
    targetZone = findZoneForReference(requestedWarehouseRef, allZones, effectiveBranch);
  }

  if (!targetZone) {
    if (requestedRackId) {
      throw new ZoneValidationError('A valid warehouse must be selected before choosing a rack.', 400);
    }
    return {
      warehouseCode: requestedWarehouseRef || allZones[0]?.code || 'Zone A',
      warehouseName: requestedWarehouseRef || allZones[0]?.name || undefined,
      racksCount: 0,
    };
  }

  const warehouseDisplayName = targetZone.name || targetZone.warehouseName || targetZone.code;
  const racksForWarehouse = await tx.warehouseRack.findMany({
    where: { warehouseId: targetZone.id },
    orderBy: { code: 'asc' },
  });

  if (requestedRackId) {
    const ownedRack = racksForWarehouse.find((r: any) => r.id === requestedRackId);
    if (!ownedRack) {
      const foreignRack = await tx.warehouseRack.findUnique({
        where: { id: requestedRackId },
        select: { id: true, warehouseId: true },
      });
      if (foreignRack && foreignRack.warehouseId !== targetZone.id) {
        throw new ZoneValidationError(
          `Selected rack does not belong to warehouse "${warehouseDisplayName}".`,
          400
        );
      }
      throw new ZoneValidationError('Selected rack was not found.', 404);
    }

    return {
      warehouseId: targetZone.id,
      warehouseCode: targetZone.code,
      warehouseName: warehouseDisplayName,
      warehouseBranchId: targetZone.branchId,
      warehouseBranchName: targetZone.branchName,
      rackId: ownedRack.id,
      rackName: ownedRack.name,
      rackCode: ownedRack.code,
      racksCount: racksForWarehouse.length,
    };
  }

  if (opts.requireRack) {
    if (racksForWarehouse.length > 0) {
      throw new ZoneValidationError(
        `Rack selection is required for warehouse "${warehouseDisplayName}".`,
        400
      );
    }
    if (opts.requireRackEvenIfEmpty) {
      throw new ZoneValidationError(
        `Warehouse "${warehouseDisplayName}" has no racks configured. Please add a rack in Warehouse Configuration first.`,
        400
      );
    }
  }

  return {
    warehouseId: targetZone.id,
    warehouseCode: targetZone.code,
    warehouseName: warehouseDisplayName,
    warehouseBranchId: targetZone.branchId,
    warehouseBranchName: targetZone.branchName,
    racksCount: racksForWarehouse.length,
  };
}
