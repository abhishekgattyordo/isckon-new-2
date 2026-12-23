import { SalesTag } from '../../types';
import { requireDatabase, handlePrismaError, withDbRetry } from '../prisma';
import { archiveToRecycleBin, ensureRecycleBinSchema } from './recycleArchive';

function getDefaultBadgeColor(discount: number): string {
  if (discount === 100) {
    return 'bg-red-50 text-red-700 border border-red-200';
  }
  if (discount > 0) {
    return 'bg-amber-50 text-[#D97706] border border-amber-200';
  }
  return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
}

function mapPrismaSalesTag(t: any): SalesTag {
  return {
    id: t.id,
    name: t.name,
    discount: Number(t.discount ?? 0),
    badgeColor: t.badgeColor || getDefaultBadgeColor(Number(t.discount ?? 0)),
    category: t.category || undefined,
    isDefault: Boolean(t.isDefault),
    createdAt: t.createdAt ? new Date(t.createdAt).toISOString() : undefined,
    updatedAt: t.updatedAt ? new Date(t.updatedAt).toISOString() : undefined,
  };
}

export async function getSalesTags(): Promise<SalesTag[]> {
  try {
    const db = requireDatabase();
    const rows = await withDbRetry(() =>
      db.salesTag.findMany({
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }, { name: 'asc' }],
      })
    );
    return rows.map(mapPrismaSalesTag);
  } catch (error) {
    handlePrismaError('getSalesTags', error);
  }
}

export async function createSalesTag(
  data: Omit<SalesTag, 'id'> & { id?: string }
): Promise<SalesTag> {
  const name = (data.name || '').trim();
  if (!name) {
    const err: any = new Error('Tag name is required.');
    err.status = 400;
    throw err;
  }

  const discount = Number(data.discount ?? 0);
  if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
    const err: any = new Error('Discount rate must be between 0 and 100.');
    err.status = 400;
    throw err;
  }

  try {
    const db = requireDatabase();
    const existing = await db.salesTag.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
    if (existing) {
      const err: any = new Error(`A sales tag named "${existing.name}" already exists.`);
      err.status = 409;
      throw err;
    }

    const isDefault = Boolean(data.isDefault) || name.toLowerCase() === 'standard retail';
    const created = await db.salesTag.create({
      data: {
        id: data.id || `tag-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        name,
        discount,
        badgeColor: data.badgeColor || getDefaultBadgeColor(discount),
        category: data.category?.trim() || null,
        isDefault,
      },
    });

    return mapPrismaSalesTag(created);
  } catch (error) {
    handlePrismaError('createSalesTag', error);
  }
}

export async function updateSalesTagService(
  id: string,
  updates: Partial<SalesTag>
): Promise<SalesTag | null> {
  try {
    const db = requireDatabase();
    const existing = await db.salesTag.findUnique({ where: { id } });
    if (!existing) {
      return null;
    }

    const nextName = updates.name !== undefined ? updates.name.trim() : existing.name;
    if (!nextName) {
      const err: any = new Error('Tag name cannot be empty.');
      err.status = 400;
      throw err;
    }

    const nextDiscount =
      updates.discount !== undefined ? Number(updates.discount) : Number(existing.discount);
    if (!Number.isFinite(nextDiscount) || nextDiscount < 0 || nextDiscount > 100) {
      const err: any = new Error('Discount rate must be between 0 and 100.');
      err.status = 400;
      throw err;
    }

    if (existing.isDefault || existing.name === 'Standard Retail') {
      if (nextName !== existing.name) {
        const err: any = new Error('Default system sales tag name cannot be changed.');
        err.status = 400;
        throw err;
      }
    }

    if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
      const duplicate = await db.salesTag.findFirst({
        where: {
          name: { equals: nextName, mode: 'insensitive' },
          id: { not: id },
        },
      });
      if (duplicate) {
        const err: any = new Error(`Another sales tag named "${duplicate.name}" already exists.`);
        err.status = 409;
        throw err;
      }
    }

    const updated = await db.salesTag.update({
      where: { id },
      data: {
        name: nextName,
        discount: nextDiscount,
        badgeColor: updates.badgeColor ?? getDefaultBadgeColor(nextDiscount),
        ...(updates.category !== undefined && {
          category: updates.category?.trim() || null,
        }),
        ...(updates.isDefault !== undefined && {
          isDefault: Boolean(updates.isDefault) || existing.isDefault,
        }),
      },
    });

    return mapPrismaSalesTag(updated);
  } catch (error) {
    handlePrismaError('updateSalesTagService', error);
  }
}

export async function deleteSalesTagService(id: string, deletedBy = 'System User'): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.salesTag.findUnique({ where: { id } });
      if (!existing) {
        return false;
      }

      if (existing.isDefault || existing.name === 'Standard Retail') {
        const err: any = new Error('Standard Retail default sales tag cannot be deleted.');
        err.status = 400;
        throw err;
      }

      await archiveToRecycleBin(tx, {
        entityType: 'sales_tag',
        entityId: existing.id,
        entityName: existing.name,
        deletedData: mapPrismaSalesTag(existing),
        deletedBy,
      });

      await tx.salesTag.delete({ where: { id } });
      return true;
    });
  } catch (error) {
    handlePrismaError('deleteSalesTagService', error);
  }
}
