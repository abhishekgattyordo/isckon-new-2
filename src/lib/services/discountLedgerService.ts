import { requireDatabase, handlePrismaError } from '../prisma';
import { isSuperAdminRole, isBranchAdminRole } from '../serverAuth';

export interface DiscountLedgerEntry {
  id: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
  memberContact?: string;
  eventId: string;
  eventName: string;
  stallId?: string;
  stallName?: string;
  sku: string;
  productName: string;
  category?: string;
  allocatedQty: number;
  returnedQty: number;
  regularPrice: number;
  discountPerUnit: number;
  discountedPurchasePrice: number;
  totalOriginalValue: number;
  totalDiscountGiven: number;
  totalDiscountedValue: number;
  allocatedBy: string;
  allocationDate: string;
  isCancelled: boolean;
}

export async function getDiscountLedgerEntries(actor?: {
  userId?: string;
  email?: string;
  role?: string;
}): Promise<DiscountLedgerEntry[]> {
  try {
    const db = requireDatabase();
    const isAdmin = isSuperAdminRole(actor?.role) || isBranchAdminRole(actor?.role);
    const whereClause: any = {};

    if (actor && !isAdmin) {
      const orConds: any[] = [];
      if (actor.userId) orConds.push({ memberId: actor.userId });
      if (actor.email) orConds.push({ memberEmail: { equals: actor.email.trim(), mode: 'insensitive' } });
      if (orConds.length === 0) return [];
      whereClause.OR = orConds;
    }

    const records = await db.stallMemberDiscountLedger.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      orderBy: { allocationDate: 'desc' },
    });

    return records.map(r => ({
      id: r.id,
      memberId: r.memberId,
      memberName: r.memberName,
      memberEmail: r.memberEmail,
      memberContact: r.memberContact || undefined,
      eventId: r.eventId,
      eventName: r.eventName,
      stallId: r.stallId || undefined,
      stallName: r.stallName || undefined,
      sku: r.sku,
      productName: r.productName,
      category: r.category || undefined,
      allocatedQty: Number(r.allocatedQty),
      returnedQty: Number(r.returnedQty || 0),
      regularPrice: Number(r.regularPrice),
      discountPerUnit: Number(r.discountPerUnit),
      discountedPurchasePrice: Number(r.discountedPurchasePrice),
      totalOriginalValue: Number(r.totalOriginalValue),
      totalDiscountGiven: Number(r.totalDiscountGiven),
      totalDiscountedValue: Number(r.totalDiscountedValue),
      allocatedBy: r.allocatedBy,
      allocationDate: r.allocationDate ? r.allocationDate.toISOString() : new Date().toISOString(),
      isCancelled: Boolean(r.isCancelled),
    }));
  } catch (error) {
    handlePrismaError('getDiscountLedgerEntries', error);
  }
}

export async function recordDiscountLedgerEntry(
  data: Omit<DiscountLedgerEntry, 'id' | 'allocationDate'> & { id?: string; allocationDate?: string }
): Promise<DiscountLedgerEntry> {
  const entryId = data.id || `dledg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const regPrice = Number(data.regularPrice || 0);
  const discPerUnit = Number(data.discountPerUnit || 0);
  const qty = Number(data.allocatedQty || 0);
  const purPrice = Number(data.discountedPurchasePrice || (regPrice - discPerUnit));
  const allocationDate = data.allocationDate || new Date().toISOString();

  const totalOriginalValue = qty * regPrice;
  const totalDiscountGiven = qty * discPerUnit;
  const totalDiscountedValue = qty * purPrice;

  try {
    const db = requireDatabase();
    const saved = await db.stallMemberDiscountLedger.upsert({
      where: { id: entryId },
      update: {
        memberId: data.memberId,
        memberName: data.memberName,
        memberEmail: data.memberEmail,
        memberContact: data.memberContact,
        eventId: data.eventId,
        eventName: data.eventName,
        stallId: data.stallId,
        stallName: data.stallName,
        sku: data.sku,
        productName: data.productName,
        category: data.category,
        allocatedQty: qty,
        returnedQty: Number(data.returnedQty || 0),
        regularPrice: regPrice,
        discountPerUnit: discPerUnit,
        discountedPurchasePrice: purPrice,
        totalOriginalValue,
        totalDiscountGiven,
        totalDiscountedValue,
        allocatedBy: data.allocatedBy,
        isCancelled: Boolean(data.isCancelled),
      },
      create: {
        id: entryId,
        memberId: data.memberId,
        memberName: data.memberName,
        memberEmail: data.memberEmail,
        memberContact: data.memberContact,
        eventId: data.eventId,
        eventName: data.eventName,
        stallId: data.stallId,
        stallName: data.stallName,
        sku: data.sku,
        productName: data.productName,
        category: data.category,
        allocatedQty: qty,
        returnedQty: Number(data.returnedQty || 0),
        regularPrice: regPrice,
        discountPerUnit: discPerUnit,
        discountedPurchasePrice: purPrice,
        totalOriginalValue,
        totalDiscountGiven,
        totalDiscountedValue,
        allocatedBy: data.allocatedBy,
        allocationDate: new Date(allocationDate),
        isCancelled: Boolean(data.isCancelled),
      },
    });

    return {
      id: saved.id,
      memberId: saved.memberId,
      memberName: saved.memberName,
      memberEmail: saved.memberEmail,
      memberContact: saved.memberContact || undefined,
      eventId: saved.eventId,
      eventName: saved.eventName,
      stallId: saved.stallId || undefined,
      stallName: saved.stallName || undefined,
      sku: saved.sku,
      productName: saved.productName,
      category: saved.category || undefined,
      allocatedQty: Number(saved.allocatedQty),
      returnedQty: Number(saved.returnedQty || 0),
      regularPrice: Number(saved.regularPrice),
      discountPerUnit: Number(saved.discountPerUnit),
      discountedPurchasePrice: Number(saved.discountedPurchasePrice),
      totalOriginalValue: Number(saved.totalOriginalValue),
      totalDiscountGiven: Number(saved.totalDiscountGiven),
      totalDiscountedValue: Number(saved.totalDiscountedValue),
      allocatedBy: saved.allocatedBy,
      allocationDate: saved.allocationDate ? saved.allocationDate.toISOString() : allocationDate,
      isCancelled: Boolean(saved.isCancelled),
    };
  } catch (error) {
    handlePrismaError('recordDiscountLedgerEntry', error);
  }
}
