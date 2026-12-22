import { WarehouseZone } from '../../types';
import { requireDatabase, handlePrismaError, isDbUnreachableError } from '../prisma';
import { archiveToRecycleBin, ensureRecycleBinSchema } from './recycleArchive';

const ZONE_SEQUENCE_KEY = 'warehouse_zone';
let zoneSchemaEnsured = false;

export async function ensureZoneSchema(): Promise<void> {
  if (zoneSchemaEnsured) return;
  const db = requireDatabase();
  try {
    await db.$executeRawUnsafe(
      'ALTER TABLE warehouse_zones ADD COLUMN IF NOT EXISTS warehouse_name TEXT'
    ).catch(() => {});
    await db.$executeRawUnsafe(
      "ALTER TABLE warehouse_zones ADD COLUMN IF NOT EXISTS temp_type TEXT DEFAULT 'ambient'"
    ).catch(() => {});
    await db.$executeRawUnsafe(
      'ALTER TABLE warehouse_zones ADD COLUMN IF NOT EXISTS aisles_count INTEGER DEFAULT 4'
    ).catch(() => {});
    await db.$executeRawUnsafe(
      'ALTER TABLE warehouse_zones ADD COLUMN IF NOT EXISTS shelves_per_aisle INTEGER DEFAULT 4'
    ).catch(() => {});
    await db.$executeRawUnsafe(
      'ALTER TABLE warehouse_zones ADD COLUMN IF NOT EXISTS location TEXT'
    ).catch(() => {});
    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS code_sequences (
        key TEXT PRIMARY KEY,
        last_number INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await ensureRecycleBinSchema(db);
    zoneSchemaEnsured = true;
  } catch (err) {
    if (isDbUnreachableError(err)) {
      handlePrismaError('ensureZoneSchema', err);
    }
    zoneSchemaEnsured = true;
  }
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
  };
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
    await ensureZoneSchema();
    const dbZones = await db.warehouseZone.findMany({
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

export async function createWarehouseZone(data: Partial<WarehouseZone>): Promise<WarehouseZone> {
  const newId = data.id || `zone-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const name = (data.name || '').trim() || 'New Storage Zone';
  const capacity = Number(data.capacity) || 1000;
  const manager = (data.manager || '').trim() || 'Store Manager';

  try {
    const db = requireDatabase();
    await ensureZoneSchema();

    const created = await db.$transaction(async tx => {
      // Backend-authoritative sequential code (ZONE-001, ZONE-002, ...), never reused
      const sequentialCode = await allocateNextZoneCode(tx);

      return tx.warehouseZone.create({
        data: {
          id: newId,
          code: sequentialCode,
          name,
          description: data.description?.trim() || null,
          capacityLimit: capacity,
          currentOccupancyPercent: Number(data.currentOccupancy) || 0,
          managerInCharge: manager,
          securityLevel: data.tempType === 'secure_cage' ? 'High' : 'Standard',
          warehouseName: data.warehouseName?.trim() || null,
          tempType: data.tempType || 'ambient',
          aislesCount: data.aislesCount != null ? Number(data.aislesCount) : 4,
          shelvesPerAisle: data.shelvesPerAisle != null ? Number(data.shelvesPerAisle) : 4,
          location: data.location?.trim() || null,
          branchId: data.branchId || null,
          branchName: data.branchName || null,
        },
      });
    });

    return mapPrismaZone(created);
  } catch (error) {
    handlePrismaError('createWarehouseZone', error);
  }
}

export async function updateWarehouseZone(id: string, updates: Partial<WarehouseZone>): Promise<WarehouseZone | null> {
  try {
    const db = requireDatabase();
    await ensureZoneSchema();
    const existing = await db.warehouseZone.findUnique({ where: { id } });
    if (!existing) return null;

    // Preserve Zone Code on edit (never mutate existing.code)
    const updated = await db.warehouseZone.update({
      where: { id },
      data: {
        ...(updates.name !== undefined ? { name: updates.name.trim() } : {}),
        ...(updates.description !== undefined ? { description: updates.description?.trim() || null } : {}),
        ...(updates.capacity !== undefined ? { capacityLimit: Number(updates.capacity) || 1000 } : {}),
        ...(updates.currentOccupancy !== undefined ? { currentOccupancyPercent: Number(updates.currentOccupancy) || 0 } : {}),
        ...(updates.manager !== undefined ? { managerInCharge: updates.manager.trim() } : {}),
        ...(updates.warehouseName !== undefined ? { warehouseName: updates.warehouseName?.trim() || null } : {}),
        ...(updates.tempType !== undefined ? { tempType: updates.tempType } : {}),
        ...(updates.aislesCount !== undefined ? { aislesCount: Number(updates.aislesCount) || 4 } : {}),
        ...(updates.shelvesPerAisle !== undefined ? { shelvesPerAisle: Number(updates.shelvesPerAisle) || 4 } : {}),
        ...(updates.location !== undefined ? { location: updates.location?.trim() || null } : {}),
        ...(updates.branchId !== undefined ? { branchId: updates.branchId || null } : {}),
        ...(updates.branchName !== undefined ? { branchName: updates.branchName || null } : {}),
      },
    });

    return mapPrismaZone(updated);
  } catch (error) {
    handlePrismaError('updateWarehouseZone', error);
  }
}

export async function deleteWarehouseZone(id: string, deletedBy = 'System User'): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureZoneSchema();

    return await db.$transaction(async tx => {
      const existing = await tx.warehouseZone.findUnique({ where: { id } });
      if (!existing) return false;

      const snapshot = mapPrismaZone(existing);

      // Persist full snapshot into RecycleBin BEFORE removing active record
      await archiveToRecycleBin(tx, {
        entityType: 'warehouse',
        entityId: existing.id,
        entityName: existing.name,
        deletedData: snapshot,
        deletedBy,
      });

      await tx.warehouseZone.delete({ where: { id } });
      return true;
    });
  } catch (error) {
    handlePrismaError('deleteWarehouseZone', error);
  }
}
