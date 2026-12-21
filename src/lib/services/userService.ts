import { prisma, canUseDatabase, isDbUnreachableError, markDbUnreachable } from '../prisma';
import { MemoryDb } from '../dbStore';
import { UserProfile } from '../../types';
import { INITIAL_USERS } from '../../data/initialData';

function ensureMemoryUsersSeeded() {
  if (!MemoryDb.users || MemoryDb.users.length === 0) {
    MemoryDb.users = [...INITIAL_USERS];
  }
}

let userSchemaChecked = false;

async function ensureUserSchema() {
  if (!canUseDatabase() || userSchemaChecked) return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS users (
        id VARCHAR(64) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        role VARCHAR(64) NOT NULL,
        avatar TEXT,
        branch VARCHAR(255),
        branch_id VARCHAR(255),
        accessible_branch_ids TEXT[] DEFAULT '{}',
        shift VARCHAR(64),
        is_active BOOLEAN DEFAULT TRUE,
        permissions TEXT[] DEFAULT '{}',
        password VARCHAR(255) NOT NULL,
        is_deleted BOOLEAN DEFAULT FALSE,
        deleted_at TIMESTAMP WITH TIME ZONE,
        deleted_by VARCHAR(255),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe('ALTER TABLE users ADD COLUMN IF NOT EXISTS branch_id VARCHAR(255)').catch(() => {});
    await prisma.$executeRawUnsafe("ALTER TABLE users ADD COLUMN IF NOT EXISTS accessible_branch_ids TEXT[] DEFAULT '{}'").catch(() => {});
    userSchemaChecked = true;
  } catch (err) {
    if (isDbUnreachableError(err)) {
      throw err;
    }
    userSchemaChecked = true;
  }
}

function resolveUserBranchId(u: { branch?: string | null; branchId?: string | null; role?: string }): string {
  if (u.branchId && u.branchId.trim()) return u.branchId;
  const isSuper = u.role === 'Super Admin' || u.role === 'Administrator' || u.role === 'System Admin';
  const branchStr = (u.branch || '').toLowerCase();
  if (isSuper && (!branchStr || branchStr.includes('all') || branchStr.includes('global'))) {
    return 'all-branches';
  }
  if (branchStr.includes('bangalore') || branchStr.includes('blr')) return 'branch-bangalore';
  if (branchStr.includes('mangalore') || branchStr.includes('mgl')) return 'branch-mangalore';
  if (branchStr.includes('vrindavan')) return 'branch-vrindavan-store';
  if (branchStr.includes('juhu') || branchStr.includes('mumbai')) return 'branch-mumbai-juhu';
  if (branchStr.includes('delhi')) return 'branch-delhi-glory';
  return isSuper ? 'all-branches' : 'branch-mayapur-hq';
}

function mapPrismaUser(u: any): UserProfile {
  const branchIdVal = resolveUserBranchId(u);
  const isSuper = u.role === 'Super Admin' || u.role === 'Administrator' || u.role === 'System Admin';
  const accessibleBranchIds = Array.isArray(u.accessibleBranchIds) && u.accessibleBranchIds.length > 0
    ? u.accessibleBranchIds
    : (isSuper ? ['*'] : [branchIdVal]);

  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role as UserProfile['role'],
    avatar: u.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    branch: u.branch || 'Mayapur HQ Central',
    branchId: branchIdVal,
    accessibleBranchIds,
    shift: u.shift || '08:00 – 17:00 IST',
    isActive: u.isActive !== false,
    permissions: Array.isArray(u.permissions) ? (u.permissions as any[]) : [],
    password: u.password,
    isDeleted: Boolean(u.isDeleted),
    deletedAt: u.deletedAt ? u.deletedAt.toISOString() : undefined,
    deletedBy: u.deletedBy || undefined
  };
}

function filterUsersByBranch(list: UserProfile[], branchId?: string): UserProfile[] {
  if (!branchId || branchId === '*' || branchId === 'all-branches') {
    return list;
  }
  return list.filter(u =>
    u.branchId === branchId ||
    (u.accessibleBranchIds && (u.accessibleBranchIds.includes(branchId) || u.accessibleBranchIds.includes('*'))) ||
    (branchId === 'branch-bangalore' && (u.branch?.toLowerCase().includes('bangalore') || u.branch?.toLowerCase().includes('blr'))) ||
    (branchId === 'branch-mangalore' && (u.branch?.toLowerCase().includes('mangalore') || u.branch?.toLowerCase().includes('mgl')))
  );
}

export async function getUsers(includeDeleted = false, branchId?: string): Promise<UserProfile[]> {
  if (canUseDatabase()) {
    try {
      await ensureUserSchema();

      const totalCount = await prisma.user.count();
      if (totalCount === 0) {
        for (const u of INITIAL_USERS) {
          try {
            await prisma.user.upsert({
              where: { id: u.id },
              update: {},
              create: {
                id: u.id,
                name: u.name,
                email: u.email.toLowerCase(),
                role: u.role,
                avatar: u.avatar,
                branch: u.branch,
                branchId: u.branchId,
                accessibleBranchIds: u.accessibleBranchIds || [],
                shift: u.shift,
                isActive: u.isActive,
                permissions: (u.permissions || []) as string[],
                password: u.password || 'password108',
                isDeleted: false
              }
            });
          } catch (e) {
            console.warn(`Seed user ${u.id} skipped:`, e);
          }
        }
      }

      const dbUsers = await prisma.user.findMany({
        where: includeDeleted ? undefined : { isDeleted: false },
        orderBy: { createdAt: 'asc' }
      });

      const mapped = dbUsers.map(mapPrismaUser);
      if (!includeDeleted) {
        MemoryDb.users = mapped;
      }
      return filterUsersByBranch(mapped, branchId);
    } catch (error) {
      if (isDbUnreachableError(error)) {
        markDbUnreachable();
        console.warn('Database unreachable for getUsers, using MemoryDb fallback.');
      } else {
        throw error;
      }
    }
  }

  ensureMemoryUsersSeeded();
  const list = MemoryDb.users || [];
  const res = includeDeleted ? [...list] : list.filter(u => !u.isDeleted);
  return filterUsersByBranch(res, branchId);
}

export async function getDeletedUsers(): Promise<UserProfile[]> {
  if (canUseDatabase()) {
    try {
      await ensureUserSchema();
      const dbUsers = await prisma.user.findMany({
        where: { isDeleted: true },
        orderBy: { deletedAt: 'desc' }
      });
      return dbUsers.map(mapPrismaUser);
    } catch (error) {
      if (isDbUnreachableError(error)) {
        markDbUnreachable();
      } else {
        throw error;
      }
    }
  }

  ensureMemoryUsersSeeded();
  return (MemoryDb.users || []).filter(u => u.isDeleted);
}

export async function createUser(userData: Omit<UserProfile, 'id'> & { id?: string }): Promise<UserProfile> {
  const normalizedEmail = userData.email.trim().toLowerCase();
  const branchIdVal = resolveUserBranchId({
    branch: userData.branch,
    branchId: userData.branchId,
    role: userData.role
  });
  const isSuper = userData.role === 'Super Admin' || userData.role === 'Administrator' || userData.role === 'System Admin';
  const accessibleBranchIds = Array.isArray(userData.accessibleBranchIds) && userData.accessibleBranchIds.length > 0
    ? userData.accessibleBranchIds
    : (isSuper ? ['*'] : [branchIdVal]);

  const newUser: UserProfile = {
    ...userData,
    id: userData.id || `user-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    name: userData.name.trim(),
    email: normalizedEmail,
    avatar: userData.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
    branch: userData.branch || 'Mayapur HQ Central',
    branchId: branchIdVal,
    accessibleBranchIds,
    shift: userData.shift || '08:00 – 17:00 IST',
    isActive: userData.isActive !== false,
    permissions: Array.isArray(userData.permissions) ? userData.permissions : [],
    password: (userData.password || 'password108').trim(),
    isDeleted: false
  };

  if (canUseDatabase()) {
    try {
      await ensureUserSchema();

      const existing = await prisma.user.findFirst({
        where: { email: { equals: normalizedEmail, mode: 'insensitive' } }
      });
      if (existing) {
        const msg = existing.isDeleted
          ? `An account for "${normalizedEmail}" exists in the Recycle Bin. Restore or permanently delete it first.`
          : `A staff account with email "${normalizedEmail}" already exists.`;
        const err: any = new Error(msg);
        err.status = 409;
        throw err;
      }

      const dbUser = await prisma.user.create({
        data: {
          id: newUser.id,
          name: newUser.name,
          email: newUser.email,
          role: newUser.role,
          avatar: newUser.avatar,
          branch: newUser.branch,
          branchId: newUser.branchId,
          accessibleBranchIds: newUser.accessibleBranchIds || [],
          shift: newUser.shift,
          isActive: newUser.isActive,
          permissions: (newUser.permissions || []) as string[],
          password: newUser.password || 'password108',
          isDeleted: false
        }
      });

      const mapped = mapPrismaUser(dbUser);
      MemoryDb.users = [...MemoryDb.users.filter(u => u.id !== mapped.id), mapped];
      return mapped;
    } catch (error) {
      if (isDbUnreachableError(error)) {
        markDbUnreachable();
        console.warn('Database unreachable for createUser, using MemoryDb fallback.');
      } else {
        throw error;
      }
    }
  }

  ensureMemoryUsersSeeded();
  const memDup = MemoryDb.users.find(u => u.email.trim().toLowerCase() === normalizedEmail);
  if (memDup) {
    const err: any = new Error(
      memDup.isDeleted
        ? `An account for "${normalizedEmail}" exists in the Recycle Bin. Restore or permanently delete it first.`
        : `A staff account with email "${normalizedEmail}" already exists.`
    );
    err.status = 409;
    throw err;
  }

  MemoryDb.users = [...MemoryDb.users, newUser];
  return newUser;
}

export async function updateUserService(id: string, updates: Partial<UserProfile>): Promise<UserProfile | null> {
  const normalizedEmail = updates.email !== undefined ? updates.email.trim().toLowerCase() : undefined;
  const passwordUpdate =
    typeof updates.password === 'string' && updates.password.trim().length > 0
      ? updates.password.trim()
      : undefined;

  if (canUseDatabase()) {
    try {
      await ensureUserSchema();

      const existing = await prisma.user.findUnique({ where: { id } });
      if (!existing) {
        return null;
      }

      if (normalizedEmail && normalizedEmail !== existing.email.toLowerCase()) {
        const duplicate = await prisma.user.findFirst({
          where: {
            email: { equals: normalizedEmail, mode: 'insensitive' },
            id: { not: id }
          }
        });
        if (duplicate) {
          const err: any = new Error(`Another account is already registered with email "${normalizedEmail}".`);
          err.status = 409;
          throw err;
        }
      }

      const dbUser = await prisma.user.update({
        where: { id },
        data: {
          ...(updates.name !== undefined && { name: updates.name.trim() }),
          ...(normalizedEmail !== undefined && { email: normalizedEmail }),
          ...(updates.role !== undefined && { role: updates.role }),
          ...(updates.avatar !== undefined && { avatar: updates.avatar }),
          ...(updates.branch !== undefined && { branch: updates.branch }),
          ...(updates.branchId !== undefined && { branchId: updates.branchId }),
          ...(updates.accessibleBranchIds !== undefined && { accessibleBranchIds: updates.accessibleBranchIds }),
          ...(updates.shift !== undefined && { shift: updates.shift }),
          ...(updates.isActive !== undefined && { isActive: updates.isActive }),
          ...(updates.permissions !== undefined && { permissions: updates.permissions as string[] }),
          ...(passwordUpdate !== undefined && { password: passwordUpdate }),
          ...(updates.isDeleted !== undefined && { isDeleted: updates.isDeleted }),
          ...(updates.deletedAt !== undefined && {
            deletedAt: updates.deletedAt ? new Date(updates.deletedAt) : null
          }),
          ...(updates.deletedBy !== undefined && { deletedBy: updates.deletedBy })
        }
      });

      const mapped = mapPrismaUser(dbUser);
      MemoryDb.users = MemoryDb.users.map(u => (u.id === id ? mapped : u));
      return mapped;
    } catch (error) {
      if (isDbUnreachableError(error)) {
        markDbUnreachable();
        console.warn('Database unreachable for updateUserService, using MemoryDb fallback.');
      } else {
        throw error;
      }
    }
  }

  ensureMemoryUsersSeeded();
  const idx = MemoryDb.users.findIndex(u => u.id === id);
  if (idx === -1) return null;

  if (normalizedEmail) {
    const memDup = MemoryDb.users.find(u => u.id !== id && u.email.trim().toLowerCase() === normalizedEmail);
    if (memDup) {
      const err: any = new Error(`Another account is already registered with email "${normalizedEmail}".`);
      err.status = 409;
      throw err;
    }
  }

  const nextUpdates = { ...updates };
  if (normalizedEmail !== undefined) nextUpdates.email = normalizedEmail;
  if (passwordUpdate !== undefined) {
    nextUpdates.password = passwordUpdate;
  } else {
    delete nextUpdates.password;
  }

  MemoryDb.users[idx] = { ...MemoryDb.users[idx], ...nextUpdates };
  return MemoryDb.users[idx];
}

export async function softDeleteUserService(id: string, deletedBy = 'System User'): Promise<boolean> {
  const now = new Date();
  if (canUseDatabase()) {
    try {
      await ensureUserSchema();
      const existing = await prisma.user.findUnique({ where: { id } });
      if (!existing) return false;
      await prisma.user.update({
        where: { id },
        data: {
          isDeleted: true,
          deletedAt: now,
          deletedBy
        }
      });
      MemoryDb.users = MemoryDb.users.map(u =>
        u.id === id ? { ...u, isDeleted: true, deletedAt: now.toISOString(), deletedBy } : u
      );
      return true;
    } catch (error) {
      if (isDbUnreachableError(error)) {
        markDbUnreachable();
      } else {
        throw error;
      }
    }
  }

  ensureMemoryUsersSeeded();
  const idx = MemoryDb.users.findIndex(u => u.id === id);
  if (idx !== -1) {
    MemoryDb.users[idx] = {
      ...MemoryDb.users[idx],
      isDeleted: true,
      deletedAt: now.toISOString(),
      deletedBy
    };
    return true;
  }
  return false;
}

export async function restoreUserService(id: string): Promise<boolean> {
  if (canUseDatabase()) {
    try {
      await ensureUserSchema();
      const existing = await prisma.user.findUnique({ where: { id } });
      if (!existing) return false;
      await prisma.user.update({
        where: { id },
        data: {
          isDeleted: false,
          deletedAt: null,
          deletedBy: null
        }
      });
      MemoryDb.users = MemoryDb.users.map(u =>
        u.id === id ? { ...u, isDeleted: false, deletedAt: undefined, deletedBy: undefined } : u
      );
      return true;
    } catch (error) {
      if (isDbUnreachableError(error)) {
        markDbUnreachable();
      } else {
        throw error;
      }
    }
  }

  ensureMemoryUsersSeeded();
  const idx = MemoryDb.users.findIndex(u => u.id === id);
  if (idx !== -1) {
    MemoryDb.users[idx] = {
      ...MemoryDb.users[idx],
      isDeleted: false,
      deletedAt: undefined,
      deletedBy: undefined
    };
    return true;
  }
  return false;
}

export async function permanentDeleteUserService(id: string): Promise<boolean> {
  if (canUseDatabase()) {
    try {
      await ensureUserSchema();
      const existing = await prisma.user.findUnique({ where: { id } });
      if (!existing) return false;
      await prisma.user.delete({ where: { id } });
      MemoryDb.users = MemoryDb.users.filter(u => u.id !== id);
      return true;
    } catch (error) {
      if (isDbUnreachableError(error)) {
        markDbUnreachable();
      } else {
        throw error;
      }
    }
  }

  ensureMemoryUsersSeeded();
  const idx = MemoryDb.users.findIndex(u => u.id === id);
  if (idx !== -1) {
    MemoryDb.users.splice(idx, 1);
    return true;
  }
  return false;
}

export const deleteUserService = softDeleteUserService;
