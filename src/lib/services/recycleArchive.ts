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
        deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await db.$executeRawUnsafe(
      `CREATE UNIQUE INDEX IF NOT EXISTS recycle_bin_entity_type_entity_id_key ON recycle_bin(entity_type, entity_id)`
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
  const serialized = JSON.parse(JSON.stringify(params.deletedData ?? {}));

  return tx.recycleBin.upsert({
    where: {
      entityType_entityId: {
        entityType: params.entityType,
        entityId: params.entityId,
      },
    },
    update: {
      entityName: params.entityName,
      deletedData: serialized,
      deletedBy,
      deletedAt,
    },
    create: {
      entityType: params.entityType,
      entityId: params.entityId,
      entityName: params.entityName,
      deletedData: serialized,
      deletedBy,
      deletedAt,
    },
  });
}
