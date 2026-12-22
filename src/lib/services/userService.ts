import { requireDatabase, handlePrismaError, isDbUnreachableError } from '../prisma';
import { hashPassword, isPasswordHashed, verifyPassword } from '../passwordUtils';
import { UserProfile } from '../../types';
import { archiveToRecycleBin, ensureRecycleBinSchema } from './recycleArchive';

export type PublicUserProfile = Omit<UserProfile, 'password'>;

let userSchemaChecked = false;

async function ensureUserSchema(): Promise<void> {
  if (userSchemaChecked) return;
  const db = requireDatabase();
  try {
    await db.$executeRawUnsafe(`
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
    await db.$executeRawUnsafe('ALTER TABLE users ADD COLUMN IF NOT EXISTS branch_id VARCHAR(255)').catch(() => {});
    await db.$executeRawUnsafe("ALTER TABLE users ADD COLUMN IF NOT EXISTS accessible_branch_ids TEXT[] DEFAULT '{}'").catch(() => {});
    userSchemaChecked = true;
  } catch (err) {
    if (isDbUnreachableError(err)) {
      handlePrismaError('ensureUserSchema', err);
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

function normalizeStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map(v => String(v)).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(v => String(v)).filter(Boolean) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapPrismaUser(u: any): PublicUserProfile {
  const branchIdVal = resolveUserBranchId(u);
  const isSuper = u.role === 'Super Admin' || u.role === 'Administrator' || u.role === 'System Admin';
  const parsedAccessible = normalizeStringArray(u.accessibleBranchIds);
  const accessibleBranchIds = parsedAccessible.length > 0
    ? parsedAccessible
    : (isSuper ? ['*'] : [branchIdVal]);

  const permissions = normalizeStringArray(u.permissions);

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
    permissions: permissions as UserProfile['permissions'],
    isDeleted: Boolean(u.isDeleted),
    deletedAt: u.deletedAt ? u.deletedAt.toISOString() : undefined,
    deletedBy: u.deletedBy || undefined,
  };
}

function filterUsersByBranch(list: PublicUserProfile[], branchId?: string): PublicUserProfile[] {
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

export async function getUsers(includeDeleted = false, branchId?: string): Promise<PublicUserProfile[]> {
  try {
    const db = requireDatabase();
    await ensureUserSchema();

    const dbUsers = await db.user.findMany({
      where: includeDeleted ? undefined : { isDeleted: false },
      orderBy: { createdAt: 'asc' },
    });

    const mapped = dbUsers.map(mapPrismaUser);
    return filterUsersByBranch(mapped, branchId);
  } catch (error) {
    handlePrismaError('getUsers', error);
  }
}

export async function getDeletedUsers(): Promise<PublicUserProfile[]> {
  try {
    const db = requireDatabase();
    await ensureUserSchema();

    const dbUsers = await db.user.findMany({
      where: { isDeleted: true },
      orderBy: { deletedAt: 'desc' },
    });

    return dbUsers.map(mapPrismaUser);
  } catch (error) {
    handlePrismaError('getDeletedUsers', error);
  }
}

export async function createUser(
  userData: Omit<UserProfile, 'id'> & { id?: string }
): Promise<PublicUserProfile> {
  try {
    const db = requireDatabase();
    await ensureUserSchema();

    const normalizedEmail = userData.email.trim().toLowerCase();
    const rawPassword = typeof userData.password === 'string' ? userData.password.trim() : '';
    if (!rawPassword || rawPassword.length < 4) {
      const err: any = new Error('A valid password (at least 4 characters) is required when creating a user.');
      err.status = 400;
      throw err;
    }

    const existing = await db.user.findFirst({
      where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
    });
    if (existing) {
      const msg = existing.isDeleted
        ? `An account for "${normalizedEmail}" exists in the Recycle Bin. Restore or permanently delete it first.`
        : `A staff account with email "${normalizedEmail}" already exists.`;
      const err: any = new Error(msg);
      err.status = 409;
      throw err;
    }

    const branchIdVal = resolveUserBranchId({
      branch: userData.branch,
      branchId: userData.branchId,
      role: userData.role,
    });
    const isSuper = userData.role === 'Super Admin' || userData.role === 'Administrator' || userData.role === 'System Admin';
    const accessibleBranchIds = Array.isArray(userData.accessibleBranchIds) && userData.accessibleBranchIds.length > 0
      ? userData.accessibleBranchIds.map(String)
      : (isSuper ? ['*'] : [branchIdVal]);
    const permissions = Array.isArray(userData.permissions) ? userData.permissions.map(String) : [];

    const dbUser = await db.user.create({
      data: {
        id: userData.id || `user-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        name: userData.name.trim(),
        email: normalizedEmail,
        role: userData.role,
        avatar: userData.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
        branch: userData.branch || 'Mayapur HQ Central',
        branchId: branchIdVal,
        accessibleBranchIds,
        shift: userData.shift || '08:00 – 17:00 IST',
        isActive: userData.isActive !== false,
        permissions,
        password: isPasswordHashed(rawPassword) ? rawPassword : hashPassword(rawPassword),
        isDeleted: false,
      },
    });

    return mapPrismaUser(dbUser);
  } catch (error) {
    handlePrismaError('createUser', error);
  }
}

export async function updateUserService(
  id: string,
  updates: Partial<UserProfile>
): Promise<PublicUserProfile | null> {
  try {
    const db = requireDatabase();
    await ensureUserSchema();

    const existing = await db.user.findUnique({ where: { id } });
    if (!existing) {
      return null;
    }

    const normalizedEmail = updates.email !== undefined ? updates.email.trim().toLowerCase() : undefined;
    if (normalizedEmail && normalizedEmail !== existing.email.toLowerCase()) {
      const duplicate = await db.user.findFirst({
        where: {
          email: { equals: normalizedEmail, mode: 'insensitive' },
          id: { not: id },
        },
      });
      if (duplicate) {
        const err: any = new Error(`Another account is already registered with email "${normalizedEmail}".`);
        err.status = 409;
        throw err;
      }
    }

    const passwordUpdate =
      typeof updates.password === 'string' && updates.password.trim().length > 0
        ? (isPasswordHashed(updates.password.trim()) ? updates.password.trim() : hashPassword(updates.password.trim()))
        : undefined;

    const dbUser = await db.user.update({
      where: { id },
      data: {
        ...(updates.name !== undefined && { name: updates.name.trim() }),
        ...(normalizedEmail !== undefined && { email: normalizedEmail }),
        ...(updates.role !== undefined && { role: updates.role }),
        ...(updates.avatar !== undefined && { avatar: updates.avatar }),
        ...(updates.branch !== undefined && { branch: updates.branch }),
        ...(updates.branchId !== undefined && { branchId: updates.branchId }),
        ...(updates.accessibleBranchIds !== undefined && {
          accessibleBranchIds: Array.isArray(updates.accessibleBranchIds)
            ? updates.accessibleBranchIds.map(String)
            : [],
        }),
        ...(updates.shift !== undefined && { shift: updates.shift }),
        ...(updates.isActive !== undefined && { isActive: updates.isActive }),
        ...(updates.permissions !== undefined && {
          permissions: Array.isArray(updates.permissions)
            ? updates.permissions.map(String)
            : [],
        }),
        ...(passwordUpdate !== undefined && { password: passwordUpdate }),
        ...(updates.isDeleted !== undefined && { isDeleted: updates.isDeleted }),
        ...(updates.deletedAt !== undefined && {
          deletedAt: updates.deletedAt ? new Date(updates.deletedAt) : null,
        }),
        ...(updates.deletedBy !== undefined && { deletedBy: updates.deletedBy }),
      },
    });

    return mapPrismaUser(dbUser);
  } catch (error) {
    handlePrismaError('updateUserService', error);
  }
}

export async function authenticateUser(
  email: string,
  password: string
): Promise<{ ok: true; user: PublicUserProfile } | { ok: false; status: number; error: string }> {
  try {
    const db = requireDatabase();
    await ensureUserSchema();

    const normalizedEmail = email.trim().toLowerCase();
    const user = await db.user.findFirst({
      where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
    });

    if (!user || user.isDeleted) {
      return { ok: false, status: 401, error: 'Invalid email or password.' };
    }

    if (user.isActive === false) {
      return { ok: false, status: 403, error: 'Account is deactivated. Contact your temple administrator.' };
    }

    const valid = verifyPassword(password, user.password);
    if (!valid) {
      return { ok: false, status: 401, error: 'Invalid email or password.' };
    }

    // Transparently upgrade legacy plaintext password hashes on successful login
    if (!isPasswordHashed(user.password)) {
      await db.user.update({
        where: { id: user.id },
        data: { password: hashPassword(password) },
      });
    }

    return { ok: true, user: mapPrismaUser(user) };
  } catch (error) {
    handlePrismaError('authenticateUser', error);
  }
}

export async function resetUserPasswordService(
  email: string,
  newPassword: string
): Promise<PublicUserProfile | null> {
  try {
    const db = requireDatabase();
    await ensureUserSchema();

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await db.user.findFirst({
      where: {
        email: { equals: normalizedEmail, mode: 'insensitive' },
        isDeleted: false,
      },
    });

    if (!existing) {
      return null;
    }

    const updated = await db.user.update({
      where: { id: existing.id },
      data: { password: hashPassword(newPassword.trim()) },
    });

    return mapPrismaUser(updated);
  } catch (error) {
    handlePrismaError('resetUserPasswordService', error);
  }
}

export async function softDeleteUserService(id: string, deletedBy = 'System User'): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureUserSchema();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.user.findUnique({ where: { id } });
      if (!existing) return false;

      const now = new Date();
      await archiveToRecycleBin(tx, {
        entityType: 'user',
        entityId: existing.id,
        entityName: existing.name,
        deletedData: {
          ...mapPrismaUser(existing),
          password: existing.password,
          isDeleted: true,
          deletedAt: now.toISOString(),
          deletedBy,
        },
        deletedBy,
        deletedAt: now,
      });

      await tx.user.update({
        where: { id },
        data: {
          isDeleted: true,
          deletedAt: now,
          deletedBy,
        },
      });
      return true;
    });
  } catch (error) {
    handlePrismaError('softDeleteUserService', error);
  }
}

export async function restoreUserService(id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureUserSchema();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.user.findUnique({ where: { id } });
      if (!existing) return false;

      await tx.user.update({
        where: { id },
        data: {
          isDeleted: false,
          deletedAt: null,
          deletedBy: null,
        },
      });

      await tx.recycleBin.deleteMany({
        where: { entityType: 'user', entityId: id },
      });
      return true;
    });
  } catch (error) {
    handlePrismaError('restoreUserService', error);
  }
}

export async function permanentDeleteUserService(id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureUserSchema();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.user.findUnique({ where: { id } });
      const binEntry = await tx.recycleBin.findFirst({
        where: { entityType: 'user', entityId: id },
      });
      if (!existing && !binEntry) return false;

      if (existing) {
        await tx.user.delete({ where: { id } });
      }
      await tx.recycleBin.deleteMany({
        where: { entityType: 'user', entityId: id },
      });
      return true;
    });
  } catch (error) {
    handlePrismaError('permanentDeleteUserService', error);
  }
}

export const deleteUserService = softDeleteUserService;
