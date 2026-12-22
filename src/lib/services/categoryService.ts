import { CategoryItem } from '../../types';
import { requireDatabase, handlePrismaError } from '../prisma';
import { archiveToRecycleBin, ensureRecycleBinSchema } from './recycleArchive';

export async function getCategories(): Promise<CategoryItem[]> {
  try {
    const db = requireDatabase();
    const dbCats = await db.category.findMany({
      orderBy: { name: 'asc' },
    });

    return dbCats.map(c => ({
      id: c.id,
      name: c.name,
      description: c.description || '',
      branchId: c.branchId || undefined,
      branchName: c.branchName || undefined,
      createdAt: c.createdAt ? c.createdAt.toISOString() : undefined,
    }));
  } catch (error) {
    handlePrismaError('getCategories', error);
  }
}

export async function createCategory(data: Partial<CategoryItem>): Promise<CategoryItem> {
  const name = (data.name || '').trim();
  if (!name) {
    const err: any = new Error('Category name is required.');
    err.status = 400;
    throw err;
  }

  try {
    const db = requireDatabase();
    const existing = await db.category.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });

    if (existing) {
      return {
        id: existing.id,
        name: existing.name,
        description: existing.description || '',
        branchId: existing.branchId || undefined,
        branchName: existing.branchName || undefined,
        createdAt: existing.createdAt ? existing.createdAt.toISOString() : undefined,
      };
    }

    const created = await db.category.create({
      data: {
        id: data.id || `cat-${Date.now()}`,
        name,
        description: data.description || null,
        branchId: data.branchId || null,
        branchName: data.branchName || null,
      },
    });

    return {
      id: created.id,
      name: created.name,
      description: created.description || '',
      branchId: created.branchId || undefined,
      branchName: created.branchName || undefined,
      createdAt: created.createdAt ? created.createdAt.toISOString() : undefined,
    };
  } catch (error) {
    handlePrismaError('createCategory', error);
  }
}

export async function deleteCategoryService(id: string, deletedBy = 'System User'): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.category.findUnique({ where: { id } });
      if (!existing) return false;

      await archiveToRecycleBin(tx, {
        entityType: 'category',
        entityId: existing.id,
        entityName: existing.name,
        deletedData: {
          id: existing.id,
          name: existing.name,
          description: existing.description || '',
          branchId: existing.branchId || undefined,
          branchName: existing.branchName || undefined,
          createdAt: existing.createdAt ? existing.createdAt.toISOString() : undefined,
        },
        deletedBy,
      });

      await tx.category.delete({ where: { id } });
      return true;
    });
  } catch (error) {
    handlePrismaError('deleteCategoryService', error);
  }
}
