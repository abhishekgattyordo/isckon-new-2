import { requireDatabase, handlePrismaError } from '../prisma';
import { SalesEvent, EventAllocation, EventTransaction } from '../../types';

function mapEvent(e: any): SalesEvent {
  return {
    ...e,
    type: (e.type || 'stall_booth') as any,
    status: (e.status || 'upcoming') as any,
    branchId: e.branchId || undefined,
    branchName: e.branchName || undefined,
    stalls: (e.stalls || []).map((s: any) => ({
      id: s.id,
      eventId: s.eventId,
      stallName: s.stallName,
      managerName: s.managerName,
      managerContact: s.managerContact,
      managerEmail: s.managerEmail,
      locationSpot: s.locationSpot || undefined,
    })),
    isDeleted: Boolean(e.isDeleted),
    deletedAt: e.deletedAt ? e.deletedAt.toISOString() : undefined,
    deletedBy: e.deletedBy || undefined,
  } as unknown as SalesEvent;
}

function mapAllocation(r: any): EventAllocation {
  return {
    id: r.id,
    eventId: r.eventId,
    sku: r.sku,
    productName: r.productName,
    category: r.category,
    allocatedQty: Number(r.allocatedQty),
    soldQty: Number(r.soldQty),
    damagedQty: Number(r.damagedQty),
    returnedQty: Number(r.returnedQty),
    price: Number(r.price),
    regularPrice: r.regularPrice !== null && r.regularPrice !== undefined ? Number(r.regularPrice) : Number(r.price),
    stallMemberDiscount: r.stallMemberDiscount !== null && r.stallMemberDiscount !== undefined ? Number(r.stallMemberDiscount) : 0,
    stallMemberPurchasePrice: r.stallMemberPurchasePrice !== null && r.stallMemberPurchasePrice !== undefined ? Number(r.stallMemberPurchasePrice) : Number(r.price),
    stallId: r.stallId || undefined,
    stallName: r.stallName || undefined,
    managerEmail: r.managerEmail || undefined,
  };
}

export async function getEvents(includeDeleted = false, branchId?: string): Promise<SalesEvent[]> {
  try {
    const db = requireDatabase();
    const branchFilter = branchId && branchId !== '*' ? {
      OR: [
        { branchId },
        { branchId: branchId === 'branch-bangalore' ? 'BLR-05' : branchId === 'BLR-05' ? 'branch-bangalore' : branchId },
        { branchId: branchId === 'branch-mangalore' ? 'IXE-06' : branchId === 'IXE-06' ? 'branch-mangalore' : branchId },
      ],
    } : {};
    const whereClause: any = includeDeleted ? branchFilter : { isDeleted: false, ...branchFilter };

    const dbEvents = await db.salesEvent.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      orderBy: { startDate: 'desc' },
      include: { stalls: true },
    });

    let mapped = dbEvents.map(mapEvent);
    if (branchId && branchId !== '*') {
      mapped = mapped.filter(e => {
        if (e.branchId === branchId) return true;
        if (branchId === 'branch-bangalore' && (e.branchName?.toLowerCase().includes('bangalore') || e.stallLocation?.toLowerCase().includes('bangalore'))) return true;
        if (branchId === 'branch-mangalore' && (e.branchName?.toLowerCase().includes('mangalore') || e.stallLocation?.toLowerCase().includes('mangalore'))) return true;
        return false;
      });
    }
    return mapped;
  } catch (error) {
    handlePrismaError('getEvents', error);
  }
}

export async function getDeletedEvents(): Promise<SalesEvent[]> {
  try {
    const db = requireDatabase();
    const dbEvents = await db.salesEvent.findMany({
      where: { isDeleted: true },
      orderBy: { deletedAt: 'desc' },
      include: { stalls: true },
    });
    return dbEvents.map(e => ({
      ...mapEvent(e),
      isDeleted: true,
      deletedAt: e.deletedAt ? e.deletedAt.toISOString() : new Date().toISOString(),
    }));
  } catch (error) {
    handlePrismaError('getDeletedEvents', error);
  }
}

export async function createEvent(
  evtData: Omit<SalesEvent, 'id' | 'currentRevenue'> & { id?: string; currentRevenue?: number }
): Promise<SalesEvent> {
  try {
    const db = requireDatabase();
    const eventId = evtData.id || `evt-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

    const dbEvent = await db.salesEvent.upsert({
      where: { id: eventId },
      update: {
        name: evtData.name,
        type: evtData.type || 'stall_booth',
        startDate: evtData.startDate,
        endDate: evtData.endDate,
        status: evtData.status || 'upcoming',
        targetRevenue: Number(evtData.targetRevenue || 0),
        currentRevenue: Number(evtData.currentRevenue || 0),
        allocatedSKUs: Number(evtData.allocatedSKUs || 0),
        discountRule: evtData.discountRule,
        description: evtData.description,
        bannerColor: evtData.bannerColor,
        stallLocation: evtData.stallLocation,
        managerName: evtData.managerName,
        branchId: evtData.branchId,
        branchName: evtData.branchName,
        booksSoldQty: evtData.booksSoldQty,
        booksSoldRevenue: evtData.booksSoldRevenue,
        giftsSoldQty: evtData.giftsSoldQty,
        giftsSoldRevenue: evtData.giftsSoldRevenue,
        isDeleted: false,
      },
      create: {
        id: eventId,
        name: evtData.name,
        type: evtData.type || 'stall_booth',
        startDate: evtData.startDate,
        endDate: evtData.endDate,
        status: evtData.status || 'upcoming',
        targetRevenue: Number(evtData.targetRevenue || 0),
        currentRevenue: Number(evtData.currentRevenue || 0),
        allocatedSKUs: Number(evtData.allocatedSKUs || 0),
        discountRule: evtData.discountRule,
        description: evtData.description,
        bannerColor: evtData.bannerColor,
        stallLocation: evtData.stallLocation,
        managerName: evtData.managerName,
        branchId: evtData.branchId,
        branchName: evtData.branchName,
        booksSoldQty: evtData.booksSoldQty,
        booksSoldRevenue: evtData.booksSoldRevenue,
        giftsSoldQty: evtData.giftsSoldQty,
        giftsSoldRevenue: evtData.giftsSoldRevenue,
        isDeleted: false,
        stalls: evtData.stalls && evtData.stalls.length > 0 ? {
          create: evtData.stalls.map(s => ({
            id: s.id || `stall-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            stallName: s.stallName,
            managerName: s.managerName,
            managerContact: s.managerContact,
            managerEmail: s.managerEmail,
            locationSpot: s.locationSpot,
          })),
        } : undefined,
      },
      include: { stalls: true },
    });

    return mapEvent(dbEvent);
  } catch (error) {
    handlePrismaError('createEvent', error);
  }
}

export async function softDeleteEventService(id: string, deletedBy = 'System User'): Promise<boolean> {
  try {
    const db = requireDatabase();
    const existing = await db.salesEvent.findUnique({ where: { id } });
    if (!existing) return false;

    await db.salesEvent.update({
      where: { id },
      data: {
        isDeleted: true,
        deletedAt: new Date(),
        deletedBy,
      },
    });
    return true;
  } catch (error) {
    handlePrismaError('softDeleteEventService', error);
  }
}

export async function restoreEventService(id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    const existing = await db.salesEvent.findUnique({ where: { id } });
    if (!existing) return false;

    await db.salesEvent.update({
      where: { id },
      data: {
        isDeleted: false,
        deletedAt: null,
        deletedBy: null,
      },
    });
    return true;
  } catch (error) {
    handlePrismaError('restoreEventService', error);
  }
}

export async function permanentDeleteEventService(id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    const existing = await db.salesEvent.findUnique({ where: { id } });
    if (!existing) return false;

    await db.salesEvent.delete({ where: { id } });
    return true;
  } catch (error) {
    handlePrismaError('permanentDeleteEventService', error);
  }
}

export async function updateEventService(id: string, updates: Partial<SalesEvent>): Promise<SalesEvent | null> {
  try {
    const db = requireDatabase();
    const existing = await db.salesEvent.findUnique({ where: { id } });
    if (!existing) return null;

    const dataToUpdate: any = {};
    if (updates.name !== undefined) dataToUpdate.name = updates.name;
    if (updates.type !== undefined) dataToUpdate.type = updates.type;
    if (updates.startDate !== undefined) dataToUpdate.startDate = updates.startDate;
    if (updates.endDate !== undefined) dataToUpdate.endDate = updates.endDate;
    if (updates.status !== undefined) dataToUpdate.status = updates.status;
    if (updates.targetRevenue !== undefined) dataToUpdate.targetRevenue = Number(updates.targetRevenue);
    if (updates.currentRevenue !== undefined) dataToUpdate.currentRevenue = Number(updates.currentRevenue);
    if (updates.allocatedSKUs !== undefined) dataToUpdate.allocatedSKUs = Number(updates.allocatedSKUs);
    if (updates.discountRule !== undefined) dataToUpdate.discountRule = updates.discountRule;
    if (updates.description !== undefined) dataToUpdate.description = updates.description;
    if (updates.bannerColor !== undefined) dataToUpdate.bannerColor = updates.bannerColor;
    if (updates.stallLocation !== undefined) dataToUpdate.stallLocation = updates.stallLocation;
    if (updates.managerName !== undefined) dataToUpdate.managerName = updates.managerName;
    if (updates.branchId !== undefined) dataToUpdate.branchId = updates.branchId;
    if (updates.branchName !== undefined) dataToUpdate.branchName = updates.branchName;
    if (updates.booksSoldQty !== undefined) dataToUpdate.booksSoldQty = Number(updates.booksSoldQty);
    if (updates.booksSoldRevenue !== undefined) dataToUpdate.booksSoldRevenue = Number(updates.booksSoldRevenue);
    if (updates.giftsSoldQty !== undefined) dataToUpdate.giftsSoldQty = Number(updates.giftsSoldQty);
    if (updates.giftsSoldRevenue !== undefined) dataToUpdate.giftsSoldRevenue = Number(updates.giftsSoldRevenue);

    const updated = await db.$transaction(async tx => {
      if (updates.stalls && Array.isArray(updates.stalls)) {
        await tx.eventStall.deleteMany({ where: { eventId: id } });
        if (updates.stalls.length > 0) {
          await tx.eventStall.createMany({
            data: updates.stalls.map(s => ({
              id: s.id || `stall-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              eventId: id,
              stallName: s.stallName,
              managerName: s.managerName,
              managerContact: s.managerContact,
              managerEmail: s.managerEmail,
              locationSpot: s.locationSpot || null,
            })),
          });
        }
      }

      return tx.salesEvent.update({
        where: { id },
        data: dataToUpdate,
        include: { stalls: true },
      });
    });

    return mapEvent(updated);
  } catch (error) {
    handlePrismaError('updateEventService', error);
  }
}

export async function getAllocatedInventory(
  eventId?: string,
  userEmail?: string,
  userRole?: string,
  stallId?: string
): Promise<EventAllocation[]> {
  const isAdmin = userRole === 'Super Admin' || userRole === 'System Admin' || userRole === 'Administrator';
  const cleanEmail = userEmail ? userEmail.trim().toLowerCase() : undefined;

  try {
    const db = requireDatabase();
    let userStallIds: string[] = [];

    if (!isAdmin && cleanEmail && eventId) {
      const matchingStalls = await db.eventStall.findMany({
        where: {
          eventId,
          managerEmail: { equals: cleanEmail, mode: 'insensitive' },
        },
      });
      userStallIds = matchingStalls.map(s => s.id);
    }

    const whereConditions: any[] = [];
    if (eventId) {
      whereConditions.push({ eventId });
    }
    if (stallId) {
      whereConditions.push({ stallId });
    } else if (!isAdmin && cleanEmail) {
      whereConditions.push({
        OR: [
          ...(userStallIds.length > 0 ? [{ stallId: { in: userStallIds } }] : []),
          { managerEmail: { equals: cleanEmail, mode: 'insensitive' } },
        ],
      });
    }

    const records = await db.eventAllocation.findMany({
      where: whereConditions.length > 0 ? { AND: whereConditions } : undefined,
      orderBy: { createdAt: 'desc' },
    });

    return records.map(mapAllocation);
  } catch (error) {
    handlePrismaError('getAllocatedInventory', error);
  }
}

export async function getEventAllocations(
  eventId?: string,
  userEmail?: string,
  userRole?: string,
  stallId?: string
): Promise<EventAllocation[]> {
  return getAllocatedInventory(eventId, userEmail, userRole, stallId);
}

export async function saveEventAllocation(data: EventAllocation): Promise<EventAllocation> {
  const allocId = data.id || `alloc-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const regPrice = data.regularPrice !== undefined ? Number(data.regularPrice) : Number(data.price);
  const smDiscount = data.stallMemberDiscount !== undefined ? Number(data.stallMemberDiscount) : 0;
  const smPurPrice = data.stallMemberPurchasePrice !== undefined ? Number(data.stallMemberPurchasePrice) : (regPrice - smDiscount);

  try {
    const db = requireDatabase();
    const saved = await db.eventAllocation.upsert({
      where: { id: allocId },
      update: {
        allocatedQty: Number(data.allocatedQty),
        soldQty: Number(data.soldQty || 0),
        damagedQty: Number(data.damagedQty || 0),
        returnedQty: Number(data.returnedQty || 0),
        price: Number(data.price),
        regularPrice: regPrice,
        stallMemberDiscount: smDiscount,
        stallMemberPurchasePrice: smPurPrice,
        productName: data.productName,
        category: data.category,
        stallId: data.stallId,
        stallName: data.stallName,
        managerEmail: data.managerEmail,
      },
      create: {
        id: allocId,
        eventId: data.eventId,
        sku: data.sku,
        productName: data.productName,
        category: data.category,
        allocatedQty: Number(data.allocatedQty),
        soldQty: Number(data.soldQty || 0),
        damagedQty: Number(data.damagedQty || 0),
        returnedQty: Number(data.returnedQty || 0),
        price: Number(data.price),
        regularPrice: regPrice,
        stallMemberDiscount: smDiscount,
        stallMemberPurchasePrice: smPurPrice,
        stallId: data.stallId,
        stallName: data.stallName,
        managerEmail: data.managerEmail,
      },
    });

    return mapAllocation(saved);
  } catch (error) {
    handlePrismaError('saveEventAllocation', error);
  }
}

export async function deleteEventAllocation(id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    const existing = await db.eventAllocation.findUnique({ where: { id } });
    if (!existing) return false;

    await db.eventAllocation.delete({ where: { id } });
    return true;
  } catch (error) {
    handlePrismaError('deleteEventAllocation', error);
  }
}

export async function getEventTransactions(eventId?: string): Promise<EventTransaction[]> {
  try {
    const db = requireDatabase();
    const records = await db.eventTransaction.findMany({
      where: eventId ? { eventId } : undefined,
      orderBy: { timestamp: 'desc' },
    });

    return records.map(r => ({
      id: r.id,
      eventId: r.eventId,
      orderNumber: r.orderNumber,
      items: r.items as any,
      subtotal: Number(r.subtotal),
      taxAmount: Number(r.taxAmount),
      discountAmount: Number(r.discountAmount),
      total: Number(r.total),
      paymentMethod: r.paymentMethod as any,
      timestamp: r.timestamp ? r.timestamp.toISOString() : new Date().toISOString(),
      cashierName: r.cashierName || 'Store Manager',
    }));
  } catch (error) {
    handlePrismaError('getEventTransactions', error);
  }
}

export async function createEventTransaction(data: EventTransaction): Promise<EventTransaction> {
  const txId = data.id || `etx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  try {
    const db = requireDatabase();
    const saved = await db.eventTransaction.create({
      data: {
        id: txId,
        eventId: data.eventId,
        orderNumber: data.orderNumber,
        items: data.items as any,
        subtotal: Number(data.subtotal),
        taxAmount: Number(data.taxAmount || 0),
        discountAmount: Number(data.discountAmount || 0),
        total: Number(data.total),
        paymentMethod: data.paymentMethod,
        timestamp: data.timestamp ? new Date(data.timestamp) : new Date(),
        cashierName: data.cashierName || 'Store Manager',
      },
    });

    return {
      id: saved.id,
      eventId: saved.eventId,
      orderNumber: saved.orderNumber,
      items: saved.items as any,
      subtotal: Number(saved.subtotal),
      taxAmount: Number(saved.taxAmount),
      discountAmount: Number(saved.discountAmount),
      total: Number(saved.total),
      paymentMethod: saved.paymentMethod as any,
      timestamp: saved.timestamp.toISOString(),
      cashierName: saved.cashierName || 'Store Manager',
    };
  } catch (error) {
    handlePrismaError('createEventTransaction', error);
  }
}

export const deleteEventService = softDeleteEventService;
