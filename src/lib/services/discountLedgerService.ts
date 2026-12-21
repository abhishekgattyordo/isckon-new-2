import { prisma, canUseDatabase, handlePrismaError } from '../prisma';
import { MemoryDb } from '../dbStore';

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

if (!MemoryDb.discountLedger || !Array.isArray(MemoryDb.discountLedger)) {
  MemoryDb.discountLedger = [];
}

export async function getDiscountLedgerEntries(): Promise<DiscountLedgerEntry[]> {
  try {
    if (canUseDatabase()) {
      const records = await prisma.stallMemberDiscountLedger.findMany({
        orderBy: { allocationDate: 'desc' }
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
    }
  } catch (error) {
    handlePrismaError('getDiscountLedgerEntries', error);
  }
  return MemoryDb.discountLedger || [];
}

export async function recordDiscountLedgerEntry(data: Omit<DiscountLedgerEntry, 'id' | 'allocationDate'> & { id?: string; allocationDate?: string }): Promise<DiscountLedgerEntry> {
  const entryId = data.id || `dledg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const regPrice = Number(data.regularPrice || 0);
  const discPerUnit = Number(data.discountPerUnit || 0);
  const qty = Number(data.allocatedQty || 0);
  const purPrice = Number(data.discountedPurchasePrice || (regPrice - discPerUnit));
  
  const entry: DiscountLedgerEntry = {
    ...data,
    id: entryId,
    regularPrice: regPrice,
    discountPerUnit: discPerUnit,
    discountedPurchasePrice: purPrice,
    allocatedQty: qty,
    returnedQty: Number(data.returnedQty || 0),
    totalOriginalValue: qty * regPrice,
    totalDiscountGiven: qty * discPerUnit,
    totalDiscountedValue: qty * purPrice,
    allocationDate: data.allocationDate || new Date().toISOString(),
    isCancelled: Boolean(data.isCancelled),
  };

  try {
    if (canUseDatabase()) {
      const saved = await prisma.stallMemberDiscountLedger.upsert({
        where: { id: entry.id },
        update: {
          memberId: entry.memberId,
          memberName: entry.memberName,
          memberEmail: entry.memberEmail,
          memberContact: entry.memberContact,
          eventId: entry.eventId,
          eventName: entry.eventName,
          stallId: entry.stallId,
          stallName: entry.stallName,
          sku: entry.sku,
          productName: entry.productName,
          category: entry.category,
          allocatedQty: entry.allocatedQty,
          returnedQty: entry.returnedQty,
          regularPrice: entry.regularPrice,
          discountPerUnit: entry.discountPerUnit,
          discountedPurchasePrice: entry.discountedPurchasePrice,
          totalOriginalValue: entry.totalOriginalValue,
          totalDiscountGiven: entry.totalDiscountGiven,
          totalDiscountedValue: entry.totalDiscountedValue,
          allocatedBy: entry.allocatedBy,
          isCancelled: entry.isCancelled,
        },
        create: {
          id: entry.id,
          memberId: entry.memberId,
          memberName: entry.memberName,
          memberEmail: entry.memberEmail,
          memberContact: entry.memberContact,
          eventId: entry.eventId,
          eventName: entry.eventName,
          stallId: entry.stallId,
          stallName: entry.stallName,
          sku: entry.sku,
          productName: entry.productName,
          category: entry.category,
          allocatedQty: entry.allocatedQty,
          returnedQty: entry.returnedQty,
          regularPrice: entry.regularPrice,
          discountPerUnit: entry.discountPerUnit,
          discountedPurchasePrice: entry.discountedPurchasePrice,
          totalOriginalValue: entry.totalOriginalValue,
          totalDiscountGiven: entry.totalDiscountGiven,
          totalDiscountedValue: entry.totalDiscountedValue,
          allocatedBy: entry.allocatedBy,
          allocationDate: new Date(entry.allocationDate),
          isCancelled: entry.isCancelled,
        }
      });
      const mapped: DiscountLedgerEntry = {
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
        allocationDate: saved.allocationDate ? saved.allocationDate.toISOString() : new Date().toISOString(),
        isCancelled: Boolean(saved.isCancelled),
      };
      const memIdx = MemoryDb.discountLedger.findIndex((e: any) => e.id === mapped.id);
      if (memIdx !== -1) {
        MemoryDb.discountLedger[memIdx] = mapped;
      } else {
        MemoryDb.discountLedger.unshift(mapped);
      }
      return mapped;
    }
  } catch (error) {
    handlePrismaError('recordDiscountLedgerEntry', error);
  }

  const memIdx = MemoryDb.discountLedger.findIndex((e: any) => e.id === entry.id);
  if (memIdx !== -1) {
    MemoryDb.discountLedger[memIdx] = entry;
  } else {
    MemoryDb.discountLedger.unshift(entry);
  }
  return entry;
}
