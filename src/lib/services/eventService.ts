import { requireDatabase, handlePrismaError } from '../prisma';
import { SalesEvent, EventAllocation, EventTransaction } from '../../types';
import { archiveToRecycleBin, ensureRecycleBinSchema } from './recycleArchive';
import { isGlobalBranchFilter } from './batchService';
import { isSuperAdminRole, isBranchAdminRole, isEventStaffRole } from '../serverAuth';

export interface EventActor {
  userId?: string;
  email?: string;
  role?: string;
}

let eventStallSchemaEnsured = false;

export async function ensureEventStallSchema(db: any): Promise<void> {
  if (eventStallSchemaEnsured) return;
  try {
    await db.$executeRawUnsafe('ALTER TABLE event_stalls ADD COLUMN IF NOT EXISTS manager_id VARCHAR(64)').catch(() => {});
    await db.$executeRawUnsafe('ALTER TABLE event_allocations ADD COLUMN IF NOT EXISTS manager_id VARCHAR(64)').catch(() => {});
    eventStallSchemaEnsured = true;
  } catch {
    eventStallSchemaEnsured = true;
  }
}

export function isActorStallManager(
  stall: { managerId?: string | null; managerEmail?: string | null },
  actor?: EventActor | null
): boolean {
  if (!stall || !actor) return false;
  const actorId = (actor.userId || '').trim();
  const actorEmail = (actor.email || '').trim().toLowerCase();
  if (actorId && stall.managerId && stall.managerId.trim() === actorId) {
    return true;
  }
  if (actorEmail && stall.managerEmail && stall.managerEmail.trim().toLowerCase() === actorEmail) {
    return true;
  }
  return false;
}

function eventMatchesBranch(e: any, branchId?: string): boolean {
  if (isGlobalBranchFilter(branchId)) return true;
  if (!branchId) return true;
  if (e.branchId === branchId) return true;
  if (branchId === 'branch-bangalore' && (e.branchId === 'BLR-05' || e.branchName?.toLowerCase().includes('bangalore') || e.stallLocation?.toLowerCase().includes('bangalore'))) {
    return true;
  }
  if (branchId === 'BLR-05' && e.branchId === 'branch-bangalore') return true;
  if (branchId === 'branch-mangalore' && (e.branchId === 'IXE-06' || e.branchName?.toLowerCase().includes('mangalore') || e.stallLocation?.toLowerCase().includes('mangalore'))) {
    return true;
  }
  if (branchId === 'IXE-06' && e.branchId === 'branch-mangalore') return true;
  return false;
}

async function resolveEmailToUserIdMap(db: any, emails: (string | undefined | null)[]): Promise<Map<string, string>> {
  const normalized = Array.from(
    new Set(
      emails
        .map(e => (e || '').trim().toLowerCase())
        .filter(Boolean)
    )
  );
  const map = new Map<string, string>();
  if (normalized.length === 0) return map;

  const users = await db.user.findMany({
    where: {
      isDeleted: false,
      OR: normalized.map(email => ({ email: { equals: email, mode: 'insensitive' } })),
    },
    select: { id: true, email: true },
  });

  for (const u of users) {
    if (u.email) {
      map.set(u.email.trim().toLowerCase(), u.id);
    }
  }
  return map;
}

async function resolveActorIdentity(db: any, actor?: EventActor): Promise<EventActor> {
  if (!actor) return {};
  const cleanEmail = (actor.email || '').trim().toLowerCase();
  let userId = (actor.userId || '').trim();
  let role = (actor.role || '').trim();

  if (cleanEmail && (!userId || !role)) {
    const dbUser = await db.user.findFirst({
      where: {
        email: { equals: cleanEmail, mode: 'insensitive' },
        isDeleted: false,
      },
      select: { id: true, role: true },
    });
    if (dbUser) {
      if (!userId) userId = dbUser.id;
      if (!role) role = dbUser.role;
    }
  }

  return {
    userId: userId || undefined,
    email: cleanEmail || undefined,
    role: role || undefined,
  };
}

function mapEvent(e: any, filterStallsForActor?: EventActor | null): SalesEvent {
  let stalls = (e.stalls || []).map((s: any) => ({
    id: s.id,
    eventId: s.eventId,
    stallName: s.stallName,
    managerId: s.managerId || undefined,
    managerName: s.managerName,
    managerContact: s.managerContact,
    managerEmail: s.managerEmail,
    locationSpot: s.locationSpot || undefined,
  }));

  if (filterStallsForActor) {
    stalls = stalls.filter((s: any) => isActorStallManager(s, filterStallsForActor));
  }

  return {
    ...e,
    type: (e.type || 'stall_booth') as any,
    status: (e.status || 'upcoming') as any,
    branchId: e.branchId || undefined,
    branchName: e.branchName || undefined,
    stalls,
    isDeleted: Boolean(e.isDeleted),
    deletedAt: e.deletedAt ? e.deletedAt.toISOString() : undefined,
    deletedBy: e.deletedBy || undefined,
  } as unknown as SalesEvent;
}

function mapAllocation(r: any, productMeta?: any, eventMeta?: any): EventAllocation {
  return {
    id: r.id,
    eventId: r.eventId,
    sku: r.sku,
    productName: r.productName,
    category: r.category || productMeta?.category || 'Books',
    allocatedQty: Number(r.allocatedQty),
    soldQty: Number(r.soldQty),
    damagedQty: Number(r.damagedQty),
    returnedQty: Number(r.returnedQty),
    price: Number(r.price) > 0 ? Number(r.price) : Number(productMeta?.price || 0),
    regularPrice:
      r.regularPrice !== null && r.regularPrice !== undefined
        ? Number(r.regularPrice)
        : Number(r.price || productMeta?.price || 0),
    stallMemberDiscount:
      r.stallMemberDiscount !== null && r.stallMemberDiscount !== undefined
        ? Number(r.stallMemberDiscount)
        : 0,
    stallMemberPurchasePrice:
      r.stallMemberPurchasePrice !== null && r.stallMemberPurchasePrice !== undefined
        ? Number(r.stallMemberPurchasePrice)
        : Number(r.price || productMeta?.price || 0),
    stallId: r.stallId || undefined,
    stallName: r.stallName || undefined,
    managerId: r.managerId || undefined,
    managerEmail: r.managerEmail || undefined,
    productBarcode: productMeta?.barcode || undefined,
    productImageUrl: productMeta?.imageUrl || undefined,
    taxRate: productMeta?.taxRate !== null && productMeta?.taxRate !== undefined ? Number(productMeta.taxRate) : undefined,
    eventName: eventMeta?.name || undefined,
    eventStatus: eventMeta?.status || undefined,
  };
}

export async function getEvents(
  includeDeleted = false,
  branchId?: string,
  actor?: EventActor
): Promise<SalesEvent[]> {
  try {
    const db = requireDatabase();
    await ensureEventStallSchema(db);

    const resolvedActor = await resolveActorIdentity(db, actor);
    const hasActor = Boolean(resolvedActor.userId || resolvedActor.email);
    const isSuper = isSuperAdminRole(resolvedActor.role);
    const isBranchAdmin = isBranchAdminRole(resolvedActor.role);
    const isStaffOnly = hasActor && !isSuper && !isBranchAdmin && (isEventStaffRole(resolvedActor.role) || !resolvedActor.role);

    const whereClause: any = includeDeleted ? {} : { isDeleted: false };

    const dbEvents = await db.salesEvent.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      orderBy: { startDate: 'desc' },
      include: { stalls: true },
    });

    if (!hasActor) {
      return dbEvents
        .filter(e => eventMatchesBranch(e, branchId))
        .map(e => mapEvent(e));
    }

    // Event Staff / Stall Manager:
    // Must see any event where they are assigned as manager to at least one stall (via managerId OR case-insensitive managerEmail),
    // regardless of sales_events.branch_id, and must NOT see unrelated events or other managers' stalls.
    if (isStaffOnly) {
      return dbEvents
        .filter(e => (e.stalls || []).some((s: any) => isActorStallManager(s, resolvedActor)))
        .map(e => mapEvent(e, resolvedActor));
    }

    // Super Admin, Branch Admin, Store Manager, or branch Store Executive:
    // Any explicitly assigned event always bypasses branch filtering; other events follow normal branch filtering.
    return dbEvents
      .filter(e => {
        const isAssigned = (e.stalls || []).some((s: any) => isActorStallManager(s, resolvedActor));
        if (isAssigned) return true;
        return eventMatchesBranch(e, branchId);
      })
      .map(e => mapEvent(e));
  } catch (error) {
    handlePrismaError('getEvents', error);
  }
}

export async function getEventById(id: string, actor?: EventActor): Promise<SalesEvent | null> {
  try {
    const db = requireDatabase();
    await ensureEventStallSchema(db);

    const existing = await db.salesEvent.findFirst({
      where: { id, isDeleted: false },
      include: { stalls: true },
    });
    if (!existing) return null;

    const resolvedActor = await resolveActorIdentity(db, actor);
    const hasActor = Boolean(resolvedActor.userId || resolvedActor.email);
    if (!hasActor) {
      return mapEvent(existing);
    }

    const isSuper = isSuperAdminRole(resolvedActor.role);
    const isBranchAdmin = isBranchAdminRole(resolvedActor.role);
    if (isSuper || isBranchAdmin) {
      return mapEvent(existing);
    }

    const isAssigned = (existing.stalls || []).some((s: any) => isActorStallManager(s, resolvedActor));
    if (!isAssigned) {
      const err: any = new Error('Forbidden: You are not assigned to manage any stall in this event.');
      err.status = 403;
      throw err;
    }

    return mapEvent(existing, resolvedActor);
  } catch (error) {
    handlePrismaError('getEventById', error);
  }
}

export async function getDeletedEvents(): Promise<SalesEvent[]> {
  try {
    const db = requireDatabase();
    await ensureEventStallSchema(db);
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
    await ensureEventStallSchema(db);
    const eventId = evtData.id || `evt-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

    const emailMap = await resolveEmailToUserIdMap(
      db,
      (evtData.stalls || []).map(s => s.managerEmail)
    );

    const normalizedStalls = (evtData.stalls || []).map(s => {
      const normEmail = (s.managerEmail || '').trim().toLowerCase();
      return {
        id: s.id || `stall-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        stallName: s.stallName,
        managerId: s.managerId || emailMap.get(normEmail) || null,
        managerName: s.managerName,
        managerContact: s.managerContact,
        managerEmail: s.managerEmail,
        locationSpot: s.locationSpot || null,
      };
    });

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
        stalls: normalizedStalls.length > 0 ? {
          create: normalizedStalls,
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
    await ensureEventStallSchema(db);
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.salesEvent.findUnique({
        where: { id },
        include: { stalls: true },
      });
      if (!existing) return false;

      const now = new Date();
      await archiveToRecycleBin(tx, {
        entityType: 'event',
        entityId: existing.id,
        entityName: existing.name || 'Untitled Event',
        deletedData: {
          ...mapEvent(existing),
          isDeleted: true,
          deletedAt: now.toISOString(),
          deletedBy,
        },
        deletedBy,
        deletedAt: now,
      });

      await tx.salesEvent.update({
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
    handlePrismaError('softDeleteEventService', error);
  }
}

export async function restoreEventService(id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.salesEvent.findUnique({ where: { id } });
      if (!existing) return false;

      await tx.salesEvent.update({
        where: { id },
        data: {
          isDeleted: false,
          deletedAt: null,
          deletedBy: null,
        },
      });

      await tx.recycleBin.deleteMany({
        where: { entityType: 'event', entityId: id },
      });
      return true;
    });
  } catch (error) {
    handlePrismaError('restoreEventService', error);
  }
}

export async function permanentDeleteEventService(id: string): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.salesEvent.findUnique({ where: { id } });
      const binEntry = await tx.recycleBin.findFirst({
        where: { entityType: 'event', entityId: id },
      });
      if (!existing && !binEntry) return false;

      if (existing) {
        await tx.salesEvent.delete({ where: { id } });
      }
      await tx.recycleBin.deleteMany({
        where: { entityType: 'event', entityId: id },
      });
      return true;
    });
  } catch (error) {
    handlePrismaError('permanentDeleteEventService', error);
  }
}

export async function updateEventService(id: string, updates: Partial<SalesEvent>): Promise<SalesEvent | null> {
  try {
    const db = requireDatabase();
    await ensureEventStallSchema(db);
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

    const emailMap = updates.stalls && Array.isArray(updates.stalls)
      ? await resolveEmailToUserIdMap(db, updates.stalls.map(s => s.managerEmail))
      : new Map<string, string>();

    const updated = await db.$transaction(async tx => {
      if (updates.stalls && Array.isArray(updates.stalls)) {
        await tx.eventStall.deleteMany({ where: { eventId: id } });
        if (updates.stalls.length > 0) {
          await tx.eventStall.createMany({
            data: updates.stalls.map(s => {
              const normEmail = (s.managerEmail || '').trim().toLowerCase();
              return {
                id: s.id || `stall-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                eventId: id,
                stallName: s.stallName,
                managerId: s.managerId || emailMap.get(normEmail) || null,
                managerName: s.managerName,
                managerContact: s.managerContact,
                managerEmail: s.managerEmail,
                locationSpot: s.locationSpot || null,
              };
            }),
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
  actorOrEmail?: EventActor | string,
  legacyUserRole?: string,
  stallId?: string
): Promise<EventAllocation[]> {
  try {
    const db = requireDatabase();
    await ensureEventStallSchema(db);

    const rawActor: EventActor =
      typeof actorOrEmail === 'object' && actorOrEmail !== null
        ? actorOrEmail
        : { email: actorOrEmail, role: legacyUserRole };

    const resolvedActor = await resolveActorIdentity(db, rawActor);
    const hasActor = Boolean(resolvedActor.userId || resolvedActor.email);
    const isAdmin = isSuperAdminRole(resolvedActor.role) || isBranchAdminRole(resolvedActor.role);

    let userStallIds: string[] = [];

    if (!isAdmin && hasActor) {
      const stallOr: any[] = [];
      if (resolvedActor.userId) {
        stallOr.push({ managerId: resolvedActor.userId });
      }
      if (resolvedActor.email) {
        stallOr.push({ managerEmail: { equals: resolvedActor.email, mode: 'insensitive' } });
      }

      const matchingStalls = await db.eventStall.findMany({
        where: {
          ...(eventId ? { eventId } : {}),
          event: { isDeleted: false },
          OR: stallOr,
        },
        select: { id: true },
      });
      userStallIds = matchingStalls.map(s => s.id);
    }

    const whereConditions: any[] = [];
    if (eventId) {
      whereConditions.push({ eventId });
    }

    if (!isAdmin && hasActor) {
      if (stallId) {
        const isOwnedStall = userStallIds.includes(stallId);
        if (!isOwnedStall) {
          // Verify if allocation directly belongs to actor via managerId/managerEmail
          const directWhere: any[] = [];
          if (resolvedActor.userId) directWhere.push({ managerId: resolvedActor.userId });
          if (resolvedActor.email) directWhere.push({ managerEmail: { equals: resolvedActor.email, mode: 'insensitive' } });
          if (directWhere.length === 0) return [];
          whereConditions.push({ stallId, OR: directWhere });
        } else {
          whereConditions.push({ stallId });
        }
      } else {
        const accessOr: any[] = [];
        if (userStallIds.length > 0) accessOr.push({ stallId: { in: userStallIds } });
        if (resolvedActor.userId) accessOr.push({ managerId: resolvedActor.userId });
        if (resolvedActor.email) accessOr.push({ managerEmail: { equals: resolvedActor.email, mode: 'insensitive' } });
        if (accessOr.length === 0) return [];
        whereConditions.push({ OR: accessOr });
      }
    } else if (stallId) {
      whereConditions.push({ stallId });
    }

    const [records, activeEvents, dbProducts] = await Promise.all([
      db.eventAllocation.findMany({
        where: whereConditions.length > 0 ? { AND: whereConditions } : undefined,
        orderBy: { createdAt: 'desc' },
      }),
      db.salesEvent.findMany({
        where: { isDeleted: false },
        select: { id: true, name: true, status: true },
      }),
      db.product.findMany({
        where: { isDeleted: false },
        select: { sku: true, barcode: true, imageUrl: true, taxRate: true, category: true, price: true },
      }),
    ]);

    const eventMap = new Map<string, any>();
    for (const evt of activeEvents) {
      eventMap.set(evt.id, evt);
    }

    const productBySku = new Map<string, any>();
    for (const p of dbProducts) {
      if (p.sku) {
        productBySku.set(p.sku.trim().toUpperCase(), p);
      }
    }

    return records
      .filter(r => eventMap.has(r.eventId))
      .map(r => {
        const normSku = (r.sku || '').trim().toUpperCase();
        return mapAllocation(r, productBySku.get(normSku), eventMap.get(r.eventId));
      });
  } catch (error) {
    handlePrismaError('getAllocatedInventory', error);
  }
}

export async function getEventAllocations(
  eventId?: string,
  actorOrEmail?: EventActor | string,
  legacyUserRole?: string,
  stallId?: string
): Promise<EventAllocation[]> {
  return getAllocatedInventory(eventId, actorOrEmail, legacyUserRole, stallId);
}

export async function saveEventAllocation(data: EventAllocation): Promise<EventAllocation> {
  const allocId = data.id || `alloc-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const regPrice = data.regularPrice !== undefined ? Number(data.regularPrice) : Number(data.price);
  const smDiscount = data.stallMemberDiscount !== undefined ? Number(data.stallMemberDiscount) : 0;
  const smPurPrice = data.stallMemberPurchasePrice !== undefined ? Number(data.stallMemberPurchasePrice) : (regPrice - smDiscount);

  try {
    const db = requireDatabase();
    await ensureEventStallSchema(db);

    let resolvedManagerId = data.managerId;
    let resolvedManagerEmail = data.managerEmail;
    let resolvedStallName = data.stallName;

    if (data.stallId) {
      const stall = await db.eventStall.findUnique({
        where: { id: data.stallId },
        select: { managerId: true, managerEmail: true, stallName: true },
      });
      if (stall) {
        if (!resolvedManagerId && stall.managerId) resolvedManagerId = stall.managerId;
        if (!resolvedManagerEmail && stall.managerEmail) resolvedManagerEmail = stall.managerEmail;
        if (!resolvedStallName && stall.stallName) resolvedStallName = stall.stallName;
      }
    }

    if (!resolvedManagerId && resolvedManagerEmail) {
      const emailMap = await resolveEmailToUserIdMap(db, [resolvedManagerEmail]);
      resolvedManagerId = emailMap.get(resolvedManagerEmail.trim().toLowerCase());
    }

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
        stallName: resolvedStallName,
        managerId: resolvedManagerId || null,
        managerEmail: resolvedManagerEmail,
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
        stallName: resolvedStallName,
        managerId: resolvedManagerId || null,
        managerEmail: resolvedManagerEmail,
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

export async function getEventTransactions(eventId?: string, actor?: EventActor): Promise<EventTransaction[]> {
  try {
    const db = requireDatabase();
    await ensureEventStallSchema(db);

    const resolvedActor = await resolveActorIdentity(db, actor);
    const hasActor = Boolean(resolvedActor.userId || resolvedActor.email);
    const isAdmin = isSuperAdminRole(resolvedActor.role) || isBranchAdminRole(resolvedActor.role);

    let allowedEventIds: string[] | undefined;
    let actorStallIds: string[] = [];

    if (hasActor && !isAdmin) {
      const stallOr: any[] = [];
      if (resolvedActor.userId) stallOr.push({ managerId: resolvedActor.userId });
      if (resolvedActor.email) stallOr.push({ managerEmail: { equals: resolvedActor.email, mode: 'insensitive' } });
      if (stallOr.length === 0) return [];

      const actorStalls = await db.eventStall.findMany({
        where: {
          ...(eventId ? { eventId } : {}),
          event: { isDeleted: false },
          OR: stallOr,
        },
        select: { id: true, eventId: true },
      });

      if (actorStalls.length === 0) return [];
      actorStallIds = actorStalls.map(s => s.id);
      allowedEventIds = Array.from(new Set(actorStalls.map(s => s.eventId)));
    }

    const whereClause: any = {};
    if (eventId && allowedEventIds) {
      if (!allowedEventIds.includes(eventId)) return [];
      whereClause.eventId = eventId;
    } else if (eventId) {
      whereClause.eventId = eventId;
    } else if (allowedEventIds) {
      whereClause.eventId = { in: allowedEventIds };
    }

    const records = await db.eventTransaction.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      orderBy: { timestamp: 'desc' },
    });

    // Exclude transactions tied to another stall's POSOrder when viewing as non-admin stall manager
    let blockedOrderNumbers = new Set<string>();
    if (hasActor && !isAdmin && records.length > 0) {
      const orderNums = records.map(r => r.orderNumber).filter(Boolean);
      if (orderNums.length > 0) {
        const linkedOrders = await db.pOSOrder.findMany({
          where: { orderNumber: { in: orderNums } },
          select: { orderNumber: true, stallId: true },
        });
        for (const o of linkedOrders) {
          if (o.stallId && !actorStallIds.includes(o.stallId)) {
            blockedOrderNumbers.add(o.orderNumber);
          }
        }
      }
    }

    return records
      .filter(r => !blockedOrderNumbers.has(r.orderNumber))
      .map(r => ({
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

export async function createEventTransaction(
  data: EventTransaction & { stallId?: string },
  actor?: EventActor
): Promise<EventTransaction> {
  const txId = data.id || `etx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  try {
    const db = requireDatabase();
    await ensureEventStallSchema(db);

    const resolvedActor = await resolveActorIdentity(db, actor);
    const hasActor = Boolean(resolvedActor.userId || resolvedActor.email);
    const isAdmin = isSuperAdminRole(resolvedActor.role) || isBranchAdminRole(resolvedActor.role);

    const saved = await db.$transaction(async tx => {
      const targetEvent = await tx.salesEvent.findFirst({
        where: { id: data.eventId, isDeleted: false },
        include: { stalls: true },
      });
      if (!targetEvent) {
        const err: any = new Error('Sales event not found.');
        err.status = 404;
        throw err;
      }

      let authorizedStallIds: string[] = [];
      if (hasActor && !isAdmin) {
        const actorStalls = (targetEvent.stalls || []).filter((s: any) => isActorStallManager(s, resolvedActor));
        authorizedStallIds = actorStalls.map((s: any) => s.id);
        if (authorizedStallIds.length === 0) {
          const err: any = new Error('Forbidden: You are not assigned to any stall in this event.');
          err.status = 403;
          throw err;
        }
        if (data.stallId && !authorizedStallIds.includes(data.stallId)) {
          const err: any = new Error('Forbidden: You cannot record sales for another manager\'s stall.');
          err.status = 403;
          throw err;
        }
      }

      // Idempotency guard: if transaction already exists for this event + orderNumber, return it
      const existingTx = await tx.eventTransaction.findFirst({
        where: { eventId: data.eventId, orderNumber: data.orderNumber },
      });
      if (existingTx) {
        return existingTx;
      }

      const txItems = Array.isArray(data.items) ? data.items : [];
      let booksQty = 0;
      let booksRev = 0;
      let giftsQty = 0;
      let giftsRev = 0;

      for (const item of txItems) {
        const qty = Math.max(0, Number(item.quantity || 0));
        if (qty <= 0) continue;

        const allocWhere: any = {
          eventId: data.eventId,
          sku: { equals: (item.sku || '').trim(), mode: 'insensitive' },
        };
        if (data.stallId) {
          allocWhere.stallId = data.stallId;
        } else if (hasActor && !isAdmin) {
          allocWhere.OR = [
            ...(authorizedStallIds.length > 0 ? [{ stallId: { in: authorizedStallIds } }] : []),
            ...(resolvedActor.userId ? [{ managerId: resolvedActor.userId }] : []),
            ...(resolvedActor.email ? [{ managerEmail: { equals: resolvedActor.email, mode: 'insensitive' } }] : []),
          ];
        }

        const alloc = await tx.eventAllocation.findFirst({
          where: allocWhere,
          orderBy: { createdAt: 'asc' },
        });

        if (!alloc) {
          const err: any = new Error(`Product "${item.sku}" is not allocated to your stall.`);
          err.status = 400;
          throw err;
        }

        const remaining = Math.max(
          0,
          Number(alloc.allocatedQty) - Number(alloc.soldQty || 0) - Number(alloc.damagedQty || 0) - Number(alloc.returnedQty || 0)
        );
        if (remaining < qty) {
          const err: any = new Error(
            `Insufficient stall stock for ${alloc.productName || alloc.sku}. Remaining: ${remaining}, requested: ${qty}.`
          );
          err.status = 400;
          throw err;
        }

        await tx.eventAllocation.update({
          where: { id: alloc.id },
          data: {
            soldQty: { increment: qty },
          },
        });

        const itemTotal = Number(item.total ?? Number(item.price || alloc.price || 0) * qty);
        const catLower = (alloc.category || '').toLowerCase();
        if (catLower.includes('book') || catLower.includes('scripture')) {
          booksQty += qty;
          booksRev += itemTotal;
        } else {
          giftsQty += qty;
          giftsRev += itemTotal;
        }
      }

      const createdTx = await tx.eventTransaction.create({
        data: {
          id: txId,
          eventId: data.eventId,
          orderNumber: data.orderNumber,
          items: txItems as any,
          subtotal: Number(data.subtotal),
          taxAmount: Number(data.taxAmount || 0),
          discountAmount: Number(data.discountAmount || 0),
          total: Number(data.total),
          paymentMethod: data.paymentMethod,
          timestamp: data.timestamp ? new Date(data.timestamp) : new Date(),
          cashierName: data.cashierName || 'Store Manager',
        },
      });

      await tx.salesEvent.update({
        where: { id: data.eventId },
        data: {
          currentRevenue: { increment: Number(data.total || 0) },
          booksSoldQty: { increment: booksQty },
          booksSoldRevenue: { increment: booksRev },
          giftsSoldQty: { increment: giftsQty },
          giftsSoldRevenue: { increment: giftsRev },
        },
      });

      return createdTx;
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
