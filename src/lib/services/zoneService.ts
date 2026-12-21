import { WarehouseZone } from '../../types';
import { requireDatabase, handlePrismaError } from '../prisma';

export async function getWarehouseZones(branchId?: string): Promise<WarehouseZone[]> {
  try {
    const db = requireDatabase();
    const dbZones = await db.warehouseZone.findMany({
      orderBy: { code: 'asc' },
    });

    let mapped: WarehouseZone[] = dbZones.map(z => ({
      id: z.id,
      code: z.code,
      name: z.name,
      description: z.description || '',
      capacity: Number(z.capacityLimit) || 1000,
      currentOccupancy: Number(z.currentOccupancyPercent) || 0,
      tempType: 'ambient',
      manager: z.managerInCharge || 'Store Manager',
      activeSKUs: 0,
      branchId: z.branchId || undefined,
      branchName: z.branchName || undefined,
    }));

    if (branchId && branchId !== '*') {
      mapped = mapped.filter(z => !z.branchId || z.branchId === branchId);
    }

    return mapped;
  } catch (error) {
    handlePrismaError('getWarehouseZones', error);
  }
}

export async function createWarehouseZone(data: Partial<WarehouseZone>): Promise<WarehouseZone> {
  const newId = data.id || `zone-${Date.now()}`;
  const code = (data.code || `Z-${Math.floor(100 + Math.random() * 900)}`).toUpperCase();
  const name = data.name || 'New Storage Zone';
  const capacity = Number(data.capacity) || 1000;
  const manager = data.manager || 'Store Manager';

  try {
    const db = requireDatabase();
    const created = await db.warehouseZone.create({
      data: {
        id: newId,
        code,
        name,
        description: data.description || null,
        capacityLimit: capacity,
        currentOccupancyPercent: 0,
        managerInCharge: manager,
        securityLevel: 'Standard',
        branchId: data.branchId || null,
        branchName: data.branchName || null,
      },
    });

    return {
      id: created.id,
      code: created.code,
      name: created.name,
      description: created.description || '',
      capacity: Number(created.capacityLimit) || capacity,
      currentOccupancy: Number(created.currentOccupancyPercent) || 0,
      tempType: data.tempType || 'ambient',
      manager: created.managerInCharge || manager,
      activeSKUs: 0,
      warehouseName: data.warehouseName,
      aislesCount: data.aislesCount || 4,
      shelvesPerAisle: data.shelvesPerAisle || 4,
      location: data.location || '',
      branchId: created.branchId || undefined,
      branchName: created.branchName || undefined,
    };
  } catch (error) {
    handlePrismaError('createWarehouseZone', error);
  }
}

export async function updateWarehouseZone(id: string, updates: Partial<WarehouseZone>): Promise<WarehouseZone | null> {
  try {
    const db = requireDatabase();
    const existing = await db.warehouseZone.findUnique({ where: { id } });
    if (!existing) return null;

    const updated = await db.warehouseZone.update({
      where: { id },
      data: {
        ...(updates.code !== undefined ? { code: String(updates.code).toUpperCase() } : {}),
        ...(updates.name !== undefined ? { name: updates.name } : {}),
        ...(updates.description !== undefined ? { description: updates.description || null } : {}),
        ...(updates.capacity !== undefined ? { capacityLimit: Number(updates.capacity) || 1000 } : {}),
        ...(updates.currentOccupancy !== undefined ? { currentOccupancyPercent: Number(updates.currentOccupancy) || 0 } : {}),
        ...(updates.manager !== undefined ? { managerInCharge: updates.manager } : {}),
        ...(updates.branchId !== undefined ? { branchId: updates.branchId || null } : {}),
        ...(updates.branchName !== undefined ? { branchName: updates.branchName || null } : {}),
      },
    });

    return {
      id: updated.id,
      code: updated.code,
      name: updated.name,
      description: updated.description || '',
      capacity: Number(updated.capacityLimit) || 1000,
      currentOccupancy: Number(updated.currentOccupancyPercent) || 0,
      tempType: updates.tempType || 'ambient',
      manager: updated.managerInCharge || 'Store Manager',
      activeSKUs: 0,
      warehouseName: updates.warehouseName,
      branchId: updated.branchId || undefined,
      branchName: updated.branchName || undefined,
    };
  } catch (error) {
    handlePrismaError('updateWarehouseZone', error);
  }
}

export async function deleteWarehouseZone(id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    const existing = await db.warehouseZone.findUnique({ where: { id } });
    if (!existing) return false;
    await db.warehouseZone.delete({ where: { id } });
    return true;
  } catch (error) {
    handlePrismaError('deleteWarehouseZone', error);
  }
}

