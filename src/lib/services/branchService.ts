import { Branch } from '../../types';
import { prisma, canUseDatabase, isDbUnreachableError, markDbUnreachable } from '../prisma';
import { MemoryDb } from '../dbStore';
import { INITIAL_BRANCHES } from '../../data/initialData';

function ensureMemoryBranchesSeeded() {
  if (MemoryDb.branches.length === 0) {
    MemoryDb.branches = [...INITIAL_BRANCHES];
  }
}

let branchSchemaChecked = false;

async function ensureBranchSchema() {
  if (!canUseDatabase() || branchSchemaChecked) return;
  try {
    await prisma.$executeRawUnsafe(`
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
    await prisma.$executeRawUnsafe('ALTER TABLE branches ADD COLUMN IF NOT EXISTS is_main BOOLEAN DEFAULT FALSE').catch(() => {});
    await prisma.$executeRawUnsafe("ALTER TABLE branches ADD COLUMN IF NOT EXISTS status VARCHAR(32) DEFAULT 'active'").catch(() => {});
    await prisma.$executeRawUnsafe('ALTER TABLE branches ADD COLUMN IF NOT EXISTS manager_name VARCHAR(255)').catch(() => {});
    branchSchemaChecked = true;
  } catch (err) {
    if (isDbUnreachableError(err)) {
      throw err;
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
    managerName: b.managerName || undefined
  };
}

export async function getBranches(): Promise<Branch[]> {
  if (canUseDatabase()) {
    try {
      await ensureBranchSchema();

      const dbBranches = await prisma.branch.findMany({
        orderBy: [{ isMain: 'desc' }, { createdAt: 'asc' }, { code: 'asc' }]
      });

      if (dbBranches.length > 0) {
        const mapped = dbBranches.map(mapPrismaBranch);
        MemoryDb.branches = mapped;
        return mapped;
      }

      // Seed INITIAL_BRANCHES strictly when the branches table is completely empty (0 rows)
      const count = await prisma.branch.count();
      if (count === 0) {
        for (const b of INITIAL_BRANCHES) {
          try {
            await prisma.branch.upsert({
              where: { id: b.id },
              update: {},
              create: {
                id: b.id,
                code: b.code,
                name: b.name,
                location: b.location,
                city: b.city,
                state: b.state,
                phone: b.phone || null,
                email: b.email || null,
                isMain: Boolean(b.isMain),
                status: b.status || (b.isActive === false ? 'inactive' : 'active'),
                managerName: b.managerName || null
              }
            });
          } catch (e) {
            console.warn(`Seed branch ${b.id} skipped:`, e);
          }
        }

        const seeded = await prisma.branch.findMany({
          orderBy: [{ isMain: 'desc' }, { createdAt: 'asc' }, { code: 'asc' }]
        });
        const mapped = seeded.map(mapPrismaBranch);
        MemoryDb.branches = mapped;
        return mapped;
      }

      return [];
    } catch (error) {
      if (isDbUnreachableError(error)) {
        markDbUnreachable();
        console.warn('Database unreachable for getBranches, using MemoryDb fallback.');
      } else {
        throw error;
      }
    }
  }

  ensureMemoryBranchesSeeded();
  return [...MemoryDb.branches];
}

export async function getBranchById(id: string): Promise<Branch | null> {
  if (canUseDatabase()) {
    try {
      await ensureBranchSchema();
      const b = await prisma.branch.findUnique({ where: { id } });
      return b ? mapPrismaBranch(b) : null;
    } catch (error) {
      if (isDbUnreachableError(error)) {
        markDbUnreachable();
      } else {
        throw error;
      }
    }
  }

  ensureMemoryBranchesSeeded();
  const found = MemoryDb.branches.find(b => b.id === id);
  return found ? { ...found } : null;
}

export async function createBranch(branchData: Omit<Branch, 'id'> & { id?: string }): Promise<Branch> {
  const normalizedCode = branchData.code.trim().toUpperCase();
  const normalizedStatus: 'active' | 'inactive' =
    branchData.status === 'inactive' || branchData.isActive === false ? 'inactive' : 'active';

  const newBranch: Branch = {
    ...branchData,
    id: branchData.id || `branch-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    code: normalizedCode,
    name: branchData.name.trim(),
    location: (branchData.location || branchData.city).trim(),
    city: branchData.city.trim(),
    state: (branchData.state || branchData.city).trim(),
    phone: branchData.phone?.trim() || undefined,
    email: branchData.email?.trim() || undefined,
    managerName: branchData.managerName?.trim() || undefined,
    isMain: Boolean(branchData.isMain),
    status: normalizedStatus,
    isActive: normalizedStatus !== 'inactive'
  };

  if (canUseDatabase()) {
    try {
      await ensureBranchSchema();

      const existingByCode = await prisma.branch.findFirst({
        where: { code: { equals: normalizedCode, mode: 'insensitive' } }
      });
      if (existingByCode) {
        const err: any = new Error(`A branch with code "${normalizedCode}" already exists.`);
        err.status = 409;
        throw err;
      }

      const created = await prisma.branch.create({
        data: {
          id: newBranch.id,
          code: newBranch.code,
          name: newBranch.name,
          location: newBranch.location,
          city: newBranch.city,
          state: newBranch.state,
          phone: newBranch.phone || null,
          email: newBranch.email || null,
          isMain: Boolean(newBranch.isMain),
          status: normalizedStatus,
          managerName: newBranch.managerName || null
        }
      });

      const mapped = mapPrismaBranch(created);
      MemoryDb.branches = [...MemoryDb.branches.filter(b => b.id !== mapped.id), mapped];
      return mapped;
    } catch (error) {
      if (isDbUnreachableError(error)) {
        markDbUnreachable();
        console.warn('Database unreachable for createBranch, using MemoryDb fallback.');
      } else {
        throw error;
      }
    }
  }

  ensureMemoryBranchesSeeded();
  const dup = MemoryDb.branches.find(b => b.code.trim().toUpperCase() === normalizedCode);
  if (dup) {
    const err: any = new Error(`A branch with code "${normalizedCode}" already exists.`);
    err.status = 409;
    throw err;
  }

  MemoryDb.branches = [...MemoryDb.branches, newBranch];
  return newBranch;
}

export async function updateBranch(id: string, updates: Partial<Branch>): Promise<Branch | null> {
  const normalizedStatus: 'active' | 'inactive' | undefined =
    updates.status === 'inactive' || updates.isActive === false
      ? 'inactive'
      : updates.status === 'active' || updates.isActive === true
      ? 'active'
      : undefined;

  if (canUseDatabase()) {
    try {
      await ensureBranchSchema();

      const existing = await prisma.branch.findUnique({ where: { id } });
      if (!existing) {
        return null;
      }

      const nextCode = updates.code !== undefined ? updates.code.trim().toUpperCase() : undefined;
      if (nextCode && nextCode !== existing.code.toUpperCase()) {
        const duplicate = await prisma.branch.findFirst({
          where: {
            code: { equals: nextCode, mode: 'insensitive' },
            id: { not: id }
          }
        });
        if (duplicate) {
          const err: any = new Error(`Another branch already uses code "${nextCode}".`);
          err.status = 409;
          throw err;
        }
      }

      const updated = await prisma.branch.update({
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
          ...(updates.managerName !== undefined && { managerName: updates.managerName?.trim() || null })
        }
      });

      const mapped = mapPrismaBranch(updated);
      MemoryDb.branches = MemoryDb.branches.map(b => (b.id === id ? mapped : b));
      return mapped;
    } catch (error) {
      if (isDbUnreachableError(error)) {
        markDbUnreachable();
        console.warn('Database unreachable for updateBranch, using MemoryDb fallback.');
      } else {
        throw error;
      }
    }
  }

  ensureMemoryBranchesSeeded();
  const idx = MemoryDb.branches.findIndex(b => b.id === id);
  if (idx === -1) return null;

  const nextCode = updates.code !== undefined ? updates.code.trim().toUpperCase() : MemoryDb.branches[idx].code;
  const dup = MemoryDb.branches.find(b => b.id !== id && b.code.trim().toUpperCase() === nextCode);
  if (dup) {
    const err: any = new Error(`Another branch already uses code "${nextCode}".`);
    err.status = 409;
    throw err;
  }

  const mergedStatus = normalizedStatus || MemoryDb.branches[idx].status || 'active';
  const updatedMem: Branch = {
    ...MemoryDb.branches[idx],
    ...updates,
    code: nextCode,
    status: mergedStatus,
    isActive: mergedStatus !== 'inactive'
  };
  MemoryDb.branches[idx] = updatedMem;
  return updatedMem;
}

export async function deleteBranch(id: string): Promise<boolean> {
  if (canUseDatabase()) {
    try {
      await ensureBranchSchema();

      const total = await prisma.branch.count();
      if (total <= 1) {
        const err: any = new Error('Cannot delete the only remaining branch.');
        err.status = 400;
        throw err;
      }

      const existing = await prisma.branch.findUnique({ where: { id } });
      if (!existing) {
        return false;
      }

      await prisma.branch.delete({ where: { id } });
      MemoryDb.branches = MemoryDb.branches.filter(b => b.id !== id);
      return true;
    } catch (error) {
      if (isDbUnreachableError(error)) {
        markDbUnreachable();
        console.warn('Database unreachable for deleteBranch, using MemoryDb fallback.');
      } else {
        throw error;
      }
    }
  }

  ensureMemoryBranchesSeeded();
  if (MemoryDb.branches.length <= 1) {
    const err: any = new Error('Cannot delete the only remaining branch.');
    err.status = 400;
    throw err;
  }

  const initialLen = MemoryDb.branches.length;
  MemoryDb.branches = MemoryDb.branches.filter(b => b.id !== id);
  return MemoryDb.branches.length < initialLen;
}
