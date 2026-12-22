import { Branch } from '../../types';
import { requireDatabase, handlePrismaError, isDbUnreachableError } from '../prisma';
import { archiveToRecycleBin, ensureRecycleBinSchema } from './recycleArchive';

let branchSchemaChecked = false;

async function ensureBranchSchema(): Promise<void> {
  if (branchSchemaChecked) return;
  const db = requireDatabase();
  try {
    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS branches (
        id VARCHAR(64) PRIMARY KEY,
        code VARCHAR(64) UNIQUE NOT NULL,
        name VARCHAR(255) NOT NULL,
        location VARCHAR(255) NOT NULL,
        city VARCHAR(128) NOT NULL,
        state VARCHAR(128) NOT NULL,
        phone VARCHAR(64),
        email VARCHAR(255),
        is_main BOOLEAN DEFAULT FALSE,
        status VARCHAR(32) DEFAULT 'active',
        manager_name VARCHAR(255),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await db.$executeRawUnsafe('ALTER TABLE branches ADD COLUMN IF NOT EXISTS is_main BOOLEAN DEFAULT FALSE').catch(() => {});
    await db.$executeRawUnsafe("ALTER TABLE branches ADD COLUMN IF NOT EXISTS status VARCHAR(32) DEFAULT 'active'").catch(() => {});
    await db.$executeRawUnsafe('ALTER TABLE branches ADD COLUMN IF NOT EXISTS manager_name VARCHAR(255)').catch(() => {});
    branchSchemaChecked = true;
  } catch (err) {
    if (isDbUnreachableError(err)) {
      handlePrismaError('ensureBranchSchema', err);
    }
    branchSchemaChecked = true;
  }
}

function mapPrismaBranch(b: any): Branch {
  const status: 'active' | 'inactive' = b.status === 'inactive' ? 'inactive' : 'active';
  return {
    id: b.id,
    code: b.code,
    name: b.name,
    location: b.location,
    city: b.city,
    state: b.state,
    phone: b.phone || undefined,
    email: b.email || undefined,
    isMain: Boolean(b.isMain),
    status,
    isActive: status !== 'inactive',
    managerName: b.managerName || undefined,
  };
}

export async function getBranches(): Promise<Branch[]> {
  try {
    const db = requireDatabase();
    await ensureBranchSchema();

    const dbBranches = await db.branch.findMany({
      orderBy: [{ isMain: 'desc' }, { createdAt: 'asc' }, { code: 'asc' }],
    });

    return dbBranches.map(mapPrismaBranch);
  } catch (error) {
    handlePrismaError('getBranches', error);
  }
}

export async function getBranchById(id: string): Promise<Branch | null> {
  try {
    const db = requireDatabase();
    await ensureBranchSchema();
    const b = await db.branch.findUnique({ where: { id } });
    return b ? mapPrismaBranch(b) : null;
  } catch (error) {
    handlePrismaError('getBranchById', error);
  }
}

export async function createBranch(branchData: Omit<Branch, 'id'> & { id?: string }): Promise<Branch> {
  try {
    const db = requireDatabase();
    await ensureBranchSchema();

    const normalizedCode = branchData.code.trim().toUpperCase();
    const normalizedStatus: 'active' | 'inactive' =
      branchData.status === 'inactive' || branchData.isActive === false ? 'inactive' : 'active';

    const existingByCode = await db.branch.findFirst({
      where: { code: { equals: normalizedCode, mode: 'insensitive' } },
    });
    if (existingByCode) {
      const err: any = new Error(`A branch with code "${normalizedCode}" already exists.`);
      err.status = 409;
      throw err;
    }

    const created = await db.branch.create({
      data: {
        id: branchData.id || `branch-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        code: normalizedCode,
        name: branchData.name.trim(),
        location: (branchData.location || branchData.city).trim(),
        city: branchData.city.trim(),
        state: (branchData.state || branchData.city).trim(),
        phone: branchData.phone?.trim() || null,
        email: branchData.email?.trim() || null,
        isMain: Boolean(branchData.isMain),
        status: normalizedStatus,
        managerName: branchData.managerName?.trim() || null,
      },
    });

    return mapPrismaBranch(created);
  } catch (error) {
    handlePrismaError('createBranch', error);
  }
}

export async function updateBranch(id: string, updates: Partial<Branch>): Promise<Branch | null> {
  try {
    const db = requireDatabase();
    await ensureBranchSchema();

    const existing = await db.branch.findUnique({ where: { id } });
    if (!existing) {
      return null;
    }

    const normalizedStatus: 'active' | 'inactive' | undefined =
      updates.status === 'inactive' || updates.isActive === false
        ? 'inactive'
        : updates.status === 'active' || updates.isActive === true
        ? 'active'
        : undefined;

    const nextCode = updates.code !== undefined ? updates.code.trim().toUpperCase() : undefined;
    if (nextCode && nextCode !== existing.code.toUpperCase()) {
      const duplicate = await db.branch.findFirst({
        where: {
          code: { equals: nextCode, mode: 'insensitive' },
          id: { not: id },
        },
      });
      if (duplicate) {
        const err: any = new Error(`Another branch already uses code "${nextCode}".`);
        err.status = 409;
        throw err;
      }
    }

    const updated = await db.branch.update({
      where: { id },
      data: {
        ...(nextCode !== undefined && { code: nextCode }),
        ...(updates.name !== undefined && { name: updates.name.trim() }),
        ...(updates.location !== undefined && { location: updates.location.trim() }),
        ...(updates.city !== undefined && { city: updates.city.trim() }),
        ...(updates.state !== undefined && { state: updates.state.trim() }),
        ...(updates.phone !== undefined && { phone: updates.phone?.trim() || null }),
        ...(updates.email !== undefined && { email: updates.email?.trim() || null }),
        ...(updates.isMain !== undefined && { isMain: Boolean(updates.isMain) }),
        ...(normalizedStatus !== undefined && { status: normalizedStatus }),
        ...(updates.managerName !== undefined && { managerName: updates.managerName?.trim() || null }),
      },
    });

    return mapPrismaBranch(updated);
  } catch (error) {
    handlePrismaError('updateBranch', error);
  }
}

export async function deleteBranch(id: string, deletedBy = 'System User'): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureBranchSchema();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const total = await tx.branch.count();
      if (total <= 1) {
        const err: any = new Error('Cannot delete the only remaining branch.');
        err.status = 400;
        throw err;
      }

      const existing = await tx.branch.findUnique({ where: { id } });
      if (!existing) {
        return false;
      }

      await archiveToRecycleBin(tx, {
        entityType: 'branch',
        entityId: existing.id,
        entityName: existing.name,
        deletedData: mapPrismaBranch(existing),
        deletedBy,
      });

      await tx.branch.delete({ where: { id } });
      return true;
    });
  } catch (error) {
    handlePrismaError('deleteBranch', error);
  }
}
