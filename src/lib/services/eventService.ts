import { prisma, canUseDatabase, handlePrismaError, isDbUnreachableError } from '../prisma';
import { MemoryDb } from '../dbStore';
import { SalesEvent, EventAllocation, EventTransaction } from '../../types';
import { INITIAL_EVENTS, INITIAL_ALLOCATIONS } from '../../data/initialData';

if (!MemoryDb.events || MemoryDb.events.length === 0) {
  MemoryDb.events = [...INITIAL_EVENTS];
}

if (!MemoryDb.eventAllocations || MemoryDb.eventAllocations.length === 0) {
  MemoryDb.eventAllocations = [...INITIAL_ALLOCATIONS];
}

export async function getEvents(includeDeleted = false, branchId?: string): Promise<SalesEvent[]> {
  try {
    if (canUseDatabase()) {
      const branchFilter = branchId && branchId !== '*' ? {
        OR: [
          { branchId: branchId },
          { branchId: branchId === 'branch-bangalore' ? 'BLR-05' : branchId === 'BLR-05' ? 'branch-bangalore' : branchId },
          { branchId: branchId === 'branch-mangalore' ? 'IXE-06' : branchId === 'IXE-06' ? 'branch-mangalore' : branchId }
        ]
      } : {};
      const whereClause: any = includeDeleted ? branchFilter : { isDeleted: false, ...branchFilter };

      const dbEvents = await prisma.salesEvent.findMany({
        where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
        orderBy: { startDate: 'desc' },
        include: { stalls: true }
      });
      let mapped = (dbEvents || []).map(e => ({
        ...e,
        type: (e.type || 'stall_booth') as any,
        status: (e.status || 'upcoming') as any,
        branchId: (e as any).branchId || undefined,
        branchName: (e as any).branchName || undefined,
        stalls: (e.stalls || []).map(s => ({
          id: s.id,
          eventId: s.eventId,
          stallName: s.stallName,
          managerName: s.managerName,
          managerContact: s.managerContact,
          managerEmail: s.managerEmail,
          locationSpot: s.locationSpot || undefined,
        })),
        isDeleted: e.isDeleted || false,
        deletedAt: e.deletedAt ? e.deletedAt.toISOString() : undefined,
        deletedBy: e.deletedBy || undefined,
      } as unknown as SalesEvent));
      if (branchId && branchId !== '*') {
        mapped = mapped.filter(e => {
          if (e.branchId === branchId) return true;
          if (branchId === 'branch-bangalore' && (e.branchName?.toLowerCase().includes('bangalore') || e.stallLocation?.toLowerCase().includes('bangalore'))) return true;
          if (branchId === 'branch-mangalore' && (e.branchName?.toLowerCase().includes('mangalore') || e.stallLocation?.toLowerCase().includes('mangalore'))) return true;
          return false;
        });
      }
      return mapped;
    }
  } catch (error) {
    handlePrismaError('getEvents', error);
  }
  const list = MemoryDb.events || [];
  let result = includeDeleted ? list : list.filter(e => !e.isDeleted);
  if (branchId && branchId !== '*') {
    result = result.filter(e => {
      if (e.branchId === branchId) return true;
      if (branchId === 'branch-bangalore' && (e.branchName?.toLowerCase().includes('bangalore') || e.stallLocation?.toLowerCase().includes('bangalore'))) return true;
      if (branchId === 'branch-mangalore' && (e.branchName?.toLowerCase().includes('mangalore') || e.stallLocation?.toLowerCase().includes('mangalore'))) return true;
      return false;
    });
  }
  return result;
}

export async function getDeletedEvents(): Promise<SalesEvent[]> {
  try {
    if (canUseDatabase()) {
      const dbEvents = await prisma.salesEvent.findMany({
        where: { isDeleted: true },
        orderBy: { deletedAt: 'desc' },
        include: { stalls: true }
      });
      return dbEvents.map(e => ({
        ...e,
        type: e.type as any,
        status: e.status as any,
        stalls: (e.stalls || []).map(s => ({
          id: s.id,
          eventId: s.eventId,
          stallName: s.stallName,
          managerName: s.managerName,
          managerContact: s.managerContact,
          managerEmail: s.managerEmail,
          locationSpot: s.locationSpot || undefined,
        })),
        isDeleted: true,
        deletedAt: e.deletedAt ? e.deletedAt.toISOString() : new Date().toISOString(),
        deletedBy: e.deletedBy || undefined,
      } as unknown as SalesEvent));
    }
  } catch (error) {
    handlePrismaError('getDeletedEvents', error);
  }
  const list = MemoryDb.events || [];
  return list.filter(e => e.isDeleted);
}

export async function createEvent(evtData: Omit<SalesEvent, 'id' | 'currentRevenue'> & { id?: string; currentRevenue?: number }): Promise<SalesEvent> {
  const newEvent: SalesEvent = {
    ...evtData,
    id: evtData.id || `evt-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    type: (evtData.type || 'stall_booth') as any,
    status: (evtData.status || 'upcoming') as any,
    currentRevenue: Number(evtData.currentRevenue || 0),
    stalls: evtData.stalls || [],
    isDeleted: false,
  };

  try {
    if (canUseDatabase()) {
      const dbEvent = await prisma.salesEvent.upsert({
        where: { id: newEvent.id },
        update: {
          name: newEvent.name,
          type: newEvent.type || 'stall_booth',
          startDate: newEvent.startDate,
          endDate: newEvent.endDate,
          status: newEvent.status || 'upcoming',
          targetRevenue: Number(newEvent.targetRevenue || 0),
          currentRevenue: Number(newEvent.currentRevenue || 0),
          allocatedSKUs: Number(newEvent.allocatedSKUs || 0),
          discountRule: newEvent.discountRule,
          description: newEvent.description,
          bannerColor: newEvent.bannerColor,
          stallLocation: newEvent.stallLocation,
          managerName: newEvent.managerName,
          branchId: newEvent.branchId,
          branchName: newEvent.branchName,
          booksSoldQty: newEvent.booksSoldQty,
          booksSoldRevenue: newEvent.booksSoldRevenue,
          giftsSoldQty: newEvent.giftsSoldQty,
          giftsSoldRevenue: newEvent.giftsSoldRevenue,
          isDeleted: false,
        },
        create: {
          id: newEvent.id,
          name: newEvent.name,
          type: newEvent.type || 'stall_booth',
          startDate: newEvent.startDate,
          endDate: newEvent.endDate,
          status: newEvent.status || 'upcoming',
          targetRevenue: Number(newEvent.targetRevenue || 0),
          currentRevenue: Number(newEvent.currentRevenue || 0),
          allocatedSKUs: Number(newEvent.allocatedSKUs || 0),
          discountRule: newEvent.discountRule,
          description: newEvent.description,
          bannerColor: newEvent.bannerColor,
          stallLocation: newEvent.stallLocation,
          managerName: newEvent.managerName,
          branchId: newEvent.branchId,
          branchName: newEvent.branchName,
          booksSoldQty: newEvent.booksSoldQty,
          booksSoldRevenue: newEvent.booksSoldRevenue,
          giftsSoldQty: newEvent.giftsSoldQty,
          giftsSoldRevenue: newEvent.giftsSoldRevenue,
          isDeleted: false,
          stalls: newEvent.stalls && newEvent.stalls.length > 0 ? {
            create: newEvent.stalls.map(s => ({
              id: s.id || `stall-${Date.now()}-${Math.random().toString(36).substring(2,6)}`,
              stallName: s.stallName,
              managerName: s.managerName,
              managerContact: s.managerContact,
              managerEmail: s.managerEmail,
              locationSpot: s.locationSpot,
            }))
          } : undefined
        },
        include: { stalls: true }
      });
      return {
        ...dbEvent,
        type: dbEvent.type as any,
        status: dbEvent.status as any,
        stalls: (dbEvent.stalls || []).map(s => ({
          id: s.id,
          eventId: s.eventId,
          stallName: s.stallName,
          managerName: s.managerName,
          managerContact: s.managerContact,
          managerEmail: s.managerEmail,
          locationSpot: s.locationSpot || undefined,
        })),
        isDeleted: false,
      } as unknown as SalesEvent;
    }
  } catch (error) {
    handlePrismaError('createEvent', error);
  }

  MemoryDb.events.push(newEvent);
  return newEvent;
}

export async function softDeleteEventService(id: string, deletedBy = 'System User'): Promise<boolean> {
  const now = new Date();
  try {
    if (canUseDatabase()) {
      await prisma.salesEvent.update({
        where: { id },
        data: {
          isDeleted: true,
          deletedAt: now,
          deletedBy,
        },
      });
      return true;
    }
  } catch (error) {
    handlePrismaError('softDeleteEventService', error);
  }

  const idx = MemoryDb.events.findIndex(e => e.id === id);
  if (idx !== -1) {
    MemoryDb.events[idx] = {
      ...MemoryDb.events[idx],
      isDeleted: true,
      deletedAt: now.toISOString(),
      deletedBy,
    };
    return true;
  }
  return false;
}

export async function restoreEventService(id: string): Promise<boolean> {
  try {
    if (canUseDatabase()) {
      await prisma.salesEvent.update({
        where: { id },
        data: {
          isDeleted: false,
          deletedAt: null,
          deletedBy: null,
        },
      });
      return true;
    }
  } catch (error) {
    handlePrismaError('restoreEventService', error);
  }

  const idx = MemoryDb.events.findIndex(e => e.id === id);
  if (idx !== -1) {
    MemoryDb.events[idx] = {
      ...MemoryDb.events[idx],
      isDeleted: false,
      deletedAt: undefined,
      deletedBy: undefined,
    };
    return true;
  }
  return false;
}

export async function permanentDeleteEventService(id: string): Promise<boolean> {
  try {
    if (canUseDatabase()) {
      await prisma.salesEvent.delete({
        where: { id },
      });
      return true;
    }
  } catch (error) {
    handlePrismaError('permanentDeleteEventService', error);
  }

  const idx = MemoryDb.events.findIndex(e => e.id === id);
  if (idx !== -1) {
    MemoryDb.events.splice(idx, 1);
    return true;
  }
  return false;
}

export async function updateEventService(id: string, updates: Partial<SalesEvent>): Promise<SalesEvent | null> {
  try {
    if (canUseDatabase()) {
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

      if (updates.stalls && Array.isArray(updates.stalls)) {
        await prisma.eventStall.deleteMany({ where: { eventId: id } });
        if (updates.stalls.length > 0) {
          await prisma.eventStall.createMany({
            data: updates.stalls.map(s => ({
              id: s.id || `stall-${Date.now()}-${Math.random().toString(36).substring(2,6)}`,
              eventId: id,
              stallName: s.stallName,
              managerName: s.managerName,
              managerContact: s.managerContact,
              managerEmail: s.managerEmail,
              locationSpot: s.locationSpot || null,
            }))
          });
        }
      }

      const updated = await prisma.salesEvent.update({
        where: { id },
        data: dataToUpdate,
        include: { stalls: true }
      });

      return {
        ...updated,
        type: updated.type as any,
        status: updated.status as any,
        isDeleted: updated.isDeleted || false,
        stalls: (updated.stalls || []).map(s => ({
          id: s.id,
          eventId: s.eventId,
          stallName: s.stallName,
          managerName: s.managerName,
          managerContact: s.managerContact,
          managerEmail: s.managerEmail,
          locationSpot: s.locationSpot || undefined,
        })),
      } as unknown as SalesEvent;
    }
  } catch (error) {
    handlePrismaError('updateEventService', error);
  }

  const idx = MemoryDb.events.findIndex(e => e.id === id);
  if (idx !== -1) {
    MemoryDb.events[idx] = { ...MemoryDb.events[idx], ...updates };
    return MemoryDb.events[idx];
  }
  return null;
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
    if (canUseDatabase()) {
      let userStallIds: string[] = [];
      if (!isAdmin && cleanEmail && eventId) {
        const matchingStalls = await prisma.eventStall.findMany({
          where: {
            eventId,
            managerEmail: { equals: cleanEmail, mode: 'insensitive' }
          }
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
            { managerEmail: { equals: cleanEmail, mode: 'insensitive' } }
          ]
        });
      }

      const records = await prisma.eventAllocation.findMany({
        where: whereConditions.length > 0 ? { AND: whereConditions } : undefined,
        orderBy: { createdAt: 'desc' }
      });

      return records.map(r => ({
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
      }));
    }
  } catch (error) {
    handlePrismaError('getAllocatedInventory', error);
  }

  let list = MemoryDb.eventAllocations || [];
  if (eventId) {
    list = list.filter(a => a.eventId === eventId);
  }
  if (stallId) {
    list = list.filter(a => a.stallId === stallId);
  } else if (!isAdmin && cleanEmail) {
    const event = (MemoryDb.events || []).find(e => e.id === eventId);
    const userStallIds = (event?.stalls || [])
      .filter(s => s.managerEmail && s.managerEmail.trim().toLowerCase() === cleanEmail)
      .map(s => s.id);
    const userStallNames = (event?.stalls || [])
      .filter(s => s.managerEmail && s.managerEmail.trim().toLowerCase() === cleanEmail)
      .map(s => s.stallName.toLowerCase());

    list = list.filter(a => {
      const emailMatches = Boolean(a.managerEmail && a.managerEmail.trim().toLowerCase() === cleanEmail);
      const stallIdMatches = Boolean(a.stallId && userStallIds.includes(a.stallId));
      const stallNameMatches = Boolean(a.stallName && userStallNames.includes(a.stallName.toLowerCase()));
      return emailMatches || stallIdMatches || stallNameMatches;
    });
  }

  return list;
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

  const allocData: EventAllocation = { 
    ...data, 
    id: allocId,
    regularPrice: regPrice,
    stallMemberDiscount: smDiscount,
    stallMemberPurchasePrice: smPurPrice
  };
  try {
    if (canUseDatabase()) {
      const saved = await prisma.eventAllocation.upsert({
        where: { id: allocData.id },
        update: {
          allocatedQty: Number(allocData.allocatedQty),
          soldQty: Number(allocData.soldQty || 0),
          damagedQty: Number(allocData.damagedQty || 0),
          returnedQty: Number(allocData.returnedQty || 0),
          price: Number(allocData.price),
          regularPrice: regPrice,
          stallMemberDiscount: smDiscount,
          stallMemberPurchasePrice: smPurPrice,
          productName: allocData.productName,
          category: allocData.category,
          stallId: allocData.stallId,
          stallName: allocData.stallName,
          managerEmail: allocData.managerEmail,
        },
        create: {
          id: allocData.id,
          eventId: allocData.eventId,
          sku: allocData.sku,
          productName: allocData.productName,
          category: allocData.category,
          allocatedQty: Number(allocData.allocatedQty),
          soldQty: Number(allocData.soldQty || 0),
          damagedQty: Number(allocData.damagedQty || 0),
          returnedQty: Number(allocData.returnedQty || 0),
          price: Number(allocData.price),
          regularPrice: regPrice,
          stallMemberDiscount: smDiscount,
          stallMemberPurchasePrice: smPurPrice,
          stallId: allocData.stallId,
          stallName: allocData.stallName,
          managerEmail: allocData.managerEmail,
        }
      });
      const result = {
        id: saved.id,
        eventId: saved.eventId,
        sku: saved.sku,
        productName: saved.productName,
        category: saved.category,
        allocatedQty: Number(saved.allocatedQty),
        soldQty: Number(saved.soldQty),
        damagedQty: Number(saved.damagedQty),
        returnedQty: Number(saved.returnedQty),
        price: Number(saved.price),
        regularPrice: saved.regularPrice !== null && saved.regularPrice !== undefined ? Number(saved.regularPrice) : Number(saved.price),
        stallMemberDiscount: saved.stallMemberDiscount !== null && saved.stallMemberDiscount !== undefined ? Number(saved.stallMemberDiscount) : 0,
        stallMemberPurchasePrice: saved.stallMemberPurchasePrice !== null && saved.stallMemberPurchasePrice !== undefined ? Number(saved.stallMemberPurchasePrice) : Number(saved.price),
        stallId: saved.stallId || undefined,
        stallName: saved.stallName || undefined,
        managerEmail: saved.managerEmail || undefined,
      };
      const memIdx = MemoryDb.eventAllocations.findIndex(a => a.id === result.id);
      if (memIdx !== -1) {
        MemoryDb.eventAllocations[memIdx] = result;
      } else {
        MemoryDb.eventAllocations.push(result);
      }
      return result;
    }
  } catch (error: any) {
    if (isDbUnreachableError(error)) {
      handlePrismaError('saveEventAllocation', error);
    } else {
      handlePrismaError('saveEventAllocation', error);
      throw new Error(`Prisma saveEventAllocation failed: ${error?.message || String(error)}`);
    }
  }

  const idx = MemoryDb.eventAllocations.findIndex(a => a.id === allocData.id);
  if (idx !== -1) {
    MemoryDb.eventAllocations[idx] = { ...allocData };
  } else {
    MemoryDb.eventAllocations.push(allocData);
  }
  return allocData;
}

export async function deleteEventAllocation(id: string): Promise<boolean> {
  try {
    if (canUseDatabase()) {
      await prisma.eventAllocation.delete({
        where: { id }
      });
      return true;
    }
  } catch (error) {
    handlePrismaError('deleteEventAllocation', error);
  }

  const idx = MemoryDb.eventAllocations.findIndex(a => a.id === id);
  if (idx !== -1) {
    MemoryDb.eventAllocations.splice(idx, 1);
    return true;
  }
  return false;
}

export async function getEventTransactions(eventId?: string): Promise<EventTransaction[]> {
  try {
    if (canUseDatabase()) {
      const records = await prisma.eventTransaction.findMany({
        where: eventId ? { eventId } : undefined,
        orderBy: { timestamp: 'desc' }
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
    }
  } catch (error) {
    handlePrismaError('getEventTransactions', error);
  }

  const list = MemoryDb.eventTransactions || [];
  return eventId ? list.filter(t => t.eventId === eventId) : list;
}

export async function createEventTransaction(data: EventTransaction): Promise<EventTransaction> {
  const txId = data.id || `etx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const txData: EventTransaction = { ...data, id: txId };
  try {
    if (canUseDatabase()) {
      const saved = await prisma.eventTransaction.create({
        data: {
          id: txData.id,
          eventId: txData.eventId,
          orderNumber: txData.orderNumber,
          items: txData.items as any,
          subtotal: Number(txData.subtotal),
          taxAmount: Number(txData.taxAmount || 0),
          discountAmount: Number(txData.discountAmount || 0),
          total: Number(txData.total),
          paymentMethod: txData.paymentMethod,
          timestamp: txData.timestamp ? new Date(txData.timestamp) : new Date(),
          cashierName: txData.cashierName || 'Store Manager',
        }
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
    }
  } catch (error: any) {
    if (isDbUnreachableError(error)) {
      handlePrismaError('createEventTransaction', error);
    } else {
      handlePrismaError('createEventTransaction', error);
      throw new Error(`Prisma createEventTransaction failed: ${error?.message || String(error)}`);
    }
  }

  MemoryDb.eventTransactions.unshift(txData);
  return txData;
}

export const deleteEventService = softDeleteEventService;

