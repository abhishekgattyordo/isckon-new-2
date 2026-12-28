import { Prisma } from '@prisma/client';
import { RecycleItemType } from '../../types';
import { handlePrismaError, isDbUnreachableError, requireDatabase } from '../prisma';

let recycleBinSchemaEnsured = false;

export async function ensureRecycleBinSchema(client?: any): Promise<void> {
  if (recycleBinSchemaEnsured) return;
  const db = client || requireDatabase();
  try {
    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS recycle_bin (
        id TEXT PRIMARY KEY,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        entity_name TEXT NOT NULL,
        deleted_data JSONB NOT NULL,
        deleted_by TEXT NOT NULL,
        branch_id TEXT,
        branch_name TEXT,
        deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await db.$executeRawUnsafe(`
      ALTER TABLE recycle_bin ADD COLUMN IF NOT EXISTS branch_id TEXT
    `).catch(() => {});
    await db.$executeRawUnsafe(`
      ALTER TABLE recycle_bin ADD COLUMN IF NOT EXISTS branch_name TEXT
    `).catch(() => {});
    await db.$executeRawUnsafe(
      `CREATE UNIQUE INDEX IF NOT EXISTS recycle_bin_entity_type_entity_id_key ON recycle_bin(entity_type, entity_id)`
    ).catch(() => {});
    await db.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS recycle_bin_branch_id_idx ON recycle_bin(branch_id)`
    ).catch(() => {});
    await db.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS recycle_bin_entity_type_deleted_at_idx ON recycle_bin(entity_type, deleted_at)`
    ).catch(() => {});
    recycleBinSchemaEnsured = true;
  } catch (err) {
    if (isDbUnreachableError(err)) {
      handlePrismaError('ensureRecycleBinSchema', err);
    }
    recycleBinSchemaEnsured = true;
  }
}

export function sanitizeSnapshotForClient(entityType: string, data: any): any {
  if (!data || typeof data !== 'object') return data;
  if (entityType === 'user') {
    const { password: _omit, ...safe } = data;
    return safe;
  }
  return data;
}

export async function archiveToRecycleBin(
  tx: Prisma.TransactionClient,
  params: {
    entityType: RecycleItemType;
    entityId: string;
    entityName: string;
    deletedData: unknown;
    deletedBy?: string;
    deletedAt?: Date;
  }
) {
  const deletedAt = params.deletedAt || new Date();
  const deletedBy = (params.deletedBy || 'System User').trim() || 'System User';
  const serialized = JSON.stringify(params.deletedData ?? {});

  const dataObj = params.deletedData as any;
  const branchId = dataObj?.branchId || dataObj?.branch_id || null;
  const branchName = dataObj?.branchName || dataObj?.branch_name || null;
  const binId = `bin-${params.entityType}-${params.entityId}`;

  try {
    await tx.$executeRaw`
      INSERT INTO recycle_bin (id, entity_type, entity_id, entity_name, deleted_data, deleted_by, branch_id, branch_name, deleted_at)
      VALUES (${binId}, ${params.entityType}, ${params.entityId}, ${params.entityName}, ${serialized}::jsonb, ${deletedBy}, ${branchId}, ${branchName}, ${deletedAt})
      ON CONFLICT (entity_type, entity_id)
      DO UPDATE SET
        entity_name = EXCLUDED.entity_name,
        deleted_data = EXCLUDED.deleted_data,
        deleted_by = EXCLUDED.deleted_by,
        branch_id = EXCLUDED.branch_id,
        branch_name = EXCLUDED.branch_name,
        deleted_at = EXCLUDED.deleted_at
    `;
  } catch (e) {
    // Fallback to basic Prisma upsert if raw SQL fails
    return tx.recycleBin.upsert({
      where: {
        entityType_entityId: {
          entityType: params.entityType,
          entityId: params.entityId,
        },
      },
      update: {
        entityName: params.entityName,
        deletedData: JSON.parse(serialized),
        deletedBy,
        deletedAt,
      },
      create: {
        entityType: params.entityType,
        entityId: params.entityId,
        entityName: params.entityName,
        deletedData: JSON.parse(serialized),
        deletedBy,
        deletedAt,
      },
    });
  }
}
