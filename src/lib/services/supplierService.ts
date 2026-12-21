import { prisma, canUseDatabase, isDbUnreachableError, markDbUnreachable } from '../prisma';
import { MemoryDb } from '../dbStore';
import { Supplier, SupplierPaymentTerms } from '../../types';
import { INITIAL_SUPPLIERS } from '../../data/initialData';

if (MemoryDb.suppliers.length === 0) {
  MemoryDb.suppliers = [...INITIAL_SUPPLIERS];
}

let supplierSchemaEnsured = false;

export function normalizeSupplierName(name?: string | null): string {
  return (name || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(pvt|ltd|limited|private|llp|inc|co|corp|corporation|m\/s|ms|shri|sri)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function generateNextSupplierCode(existingSuppliers: Pick<Supplier, 'code'>[]): string {
  let maxNum = 1000;
  for (const s of existingSuppliers) {
    const match = String(s.code || '').match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  const existingCodes = new Set(existingSuppliers.map(s => (s.code || '').trim().toUpperCase()));
  let candidate = maxNum + 1;
  while (existingCodes.has(`SUP-${candidate}`)) {
    candidate += 1;
  }
  return `SUP-${candidate}`;
}

export function findMatchingSupplier(
  suppliers: Supplier[],
  criteria: {
    code?: string;
    gstin?: string;
    email?: string;
    phone?: string;
    name?: string;
  }
): { supplier: Supplier; matchedBy: 'code' | 'gstin' | 'email' | 'name' } | null {
  const codeNorm = (criteria.code || '').trim().toUpperCase();
  const gstinNorm = (criteria.gstin || '').trim().toUpperCase();
  const emailNorm = (criteria.email || '').trim().toLowerCase();
  const nameRawNorm = (criteria.name || '').trim().toLowerCase();
  const nameCleanNorm = normalizeSupplierName(criteria.name);

  if (codeNorm) {
    const found = suppliers.find(
      s => (s.code || '').trim().toUpperCase() === codeNorm || (s.id || '').trim().toUpperCase() === codeNorm
    );
    if (found) return { supplier: found, matchedBy: 'code' };
  }

  if (gstinNorm) {
    const found = suppliers.find(s => (s.gstin || '').trim().toUpperCase() === gstinNorm);
    if (found) return { supplier: found, matchedBy: 'gstin' };
  }

  if (emailNorm) {
    const found = suppliers.find(s => (s.email || '').trim().toLowerCase() === emailNorm);
    if (found) return { supplier: found, matchedBy: 'email' };
  }

  if (nameRawNorm) {
    const exactFound = suppliers.find(s => (s.name || '').trim().toLowerCase() === nameRawNorm);
    if (exactFound) return { supplier: exactFound, matchedBy: 'name' };
  }

  if (nameCleanNorm && nameCleanNorm.length >= 3) {
    const normalizedFound = suppliers.find(s => normalizeSupplierName(s.name) === nameCleanNorm);
    if (normalizedFound) return { supplier: normalizedFound, matchedBy: 'name' };
  }

  return null;
}

export async function ensureSupplierSchema(): Promise<void> {
  if (supplierSchemaEnsured || !canUseDatabase()) return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS suppliers (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'General Merchandise',
        contact_person TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        address TEXT,
        city TEXT,
        state TEXT,
        pincode TEXT,
        gstin TEXT,
        pan TEXT,
        payment_terms TEXT NOT NULL DEFAULT 'Net 30',
        rating INTEGER NOT NULL DEFAULT 5,
        status TEXT NOT NULL DEFAULT 'active',
        bank_name TEXT,
        bank_account_no TEXT,
        bank_ifsc TEXT,
        notes TEXT,
        branch_id TEXT,
        branch_name TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    supplierSchemaEnsured = true;
  } catch (e: any) {
    if (isDbUnreachableError(e)) {
      markDbUnreachable();
    }
  }
}

export function mapPrismaSupplier(s: any): Supplier {
  return {
    id: s.id,
    code: s.code,
    name: s.name,
    category: s.category || 'General Merchandise',
    contactPerson: s.contactPerson || '',
    phone: s.phone || '',
    email: s.email || '',
    address: s.address || '',
    city: s.city || '',
    state: s.state || '',
    pincode: s.pincode || '',
    gstin: s.gstin || '',
    pan: s.pan || '',
    paymentTerms: (s.paymentTerms || 'Net 30') as SupplierPaymentTerms,
    rating: Number(s.rating || 5),
    status: (s.status === 'inactive' ? 'inactive' : 'active'),
    bankName: s.bankName || '',
    bankAccountNo: s.bankAccountNo || '',
    bankIfsc: s.bankIfsc || '',
    notes: s.notes || '',
    branchId: s.branchId || undefined,
    branchName: s.branchName || undefined,
    createdAt: s.createdAt ? (s.createdAt instanceof Date ? s.createdAt.toISOString() : String(s.createdAt)) : new Date().toISOString(),
  };
}

export async function getSuppliers(): Promise<{ suppliers: Supplier[]; dbConnected: boolean }> {
  try {
    if (canUseDatabase()) {
      await ensureSupplierSchema();
      const dbSuppliers = await (prisma as any).supplier.findMany({
        orderBy: { createdAt: 'desc' },
      });

      if (dbSuppliers.length === 0) {
        for (const seed of INITIAL_SUPPLIERS) {
          await (prisma as any).supplier.upsert({
            where: { id: seed.id },
            update: {},
            create: {
              id: seed.id,
              code: seed.code,
              name: seed.name,
              category: seed.category,
              contactPerson: seed.contactPerson,
              phone: seed.phone,
              email: seed.email,
              address: seed.address || null,
              city: seed.city || null,
              state: seed.state || null,
              pincode: seed.pincode || null,
              gstin: seed.gstin || null,
              pan: seed.pan || null,
              paymentTerms: seed.paymentTerms || 'Net 30',
              rating: seed.rating || 5,
              status: seed.status || 'active',
              bankName: seed.bankName || null,
              bankAccountNo: seed.bankAccountNo || null,
              bankIfsc: seed.bankIfsc || null,
              notes: seed.notes || null,
              branchId: seed.branchId || null,
              branchName: seed.branchName || null,
              createdAt: seed.createdAt ? new Date(seed.createdAt) : new Date(),
            },
          }).catch(() => {});
        }
        const seeded = await (prisma as any).supplier.findMany({
          orderBy: { createdAt: 'desc' },
        });
        return { suppliers: seeded.map(mapPrismaSupplier), dbConnected: true };
      }

      return { suppliers: dbSuppliers.map(mapPrismaSupplier), dbConnected: true };
    }
  } catch (error: any) {
    if (isDbUnreachableError(error)) {
      markDbUnreachable();
    } else {
      console.warn('Prisma getSuppliers failed, falling back to MemoryDb:', error);
    }
  }

  return { suppliers: [...MemoryDb.suppliers], dbConnected: false };
}

export async function createSupplierService(
  data: Omit<Supplier, 'id' | 'createdAt' | 'code'> & { id?: string; code?: string }
): Promise<Supplier> {
  const { suppliers: currentList } = await getSuppliers();
  const existing = findMatchingSupplier(currentList, {
    code: data.code,
    gstin: data.gstin,
    email: data.email,
    name: data.name,
  });
  if (existing) {
    return existing.supplier;
  }

  const assignedCode = data.code?.trim()
    ? data.code.trim().toUpperCase()
    : generateNextSupplierCode(currentList);

  const newSupplier: Supplier = {
    id: data.id || `sup-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    code: assignedCode,
    name: (data.name || '').trim(),
    category: (data.category || 'General Merchandise').trim(),
    contactPerson: (data.contactPerson || '').trim(),
    phone: (data.phone || '').trim(),
    email: (data.email || '').trim(),
    address: data.address?.trim() || '',
    city: data.city?.trim() || '',
    state: data.state?.trim() || '',
    pincode: data.pincode?.trim() || '',
    gstin: data.gstin?.trim().toUpperCase() || '',
    pan: data.pan?.trim().toUpperCase() || '',
    paymentTerms: (data.paymentTerms || 'Net 30') as SupplierPaymentTerms,
    rating: Number(data.rating || 5),
    status: data.status === 'inactive' ? 'inactive' : 'active',
    bankName: data.bankName?.trim() || '',
    bankAccountNo: data.bankAccountNo?.trim() || '',
    bankIfsc: data.bankIfsc?.trim() || '',
    notes: data.notes?.trim() || '',
    branchId: data.branchId || undefined,
    branchName: data.branchName || undefined,
    createdAt: new Date().toISOString(),
  };

  try {
    if (canUseDatabase()) {
      await ensureSupplierSchema();
      const created = await (prisma as any).supplier.create({
        data: {
          id: newSupplier.id,
          code: newSupplier.code,
          name: newSupplier.name,
          category: newSupplier.category,
          contactPerson: newSupplier.contactPerson,
          phone: newSupplier.phone,
          email: newSupplier.email,
          address: newSupplier.address || null,
          city: newSupplier.city || null,
          state: newSupplier.state || null,
          pincode: newSupplier.pincode || null,
          gstin: newSupplier.gstin || null,
          pan: newSupplier.pan || null,
          paymentTerms: newSupplier.paymentTerms,
          rating: newSupplier.rating,
          status: newSupplier.status,
          bankName: newSupplier.bankName || null,
          bankAccountNo: newSupplier.bankAccountNo || null,
          bankIfsc: newSupplier.bankIfsc || null,
          notes: newSupplier.notes || null,
          branchId: newSupplier.branchId || null,
          branchName: newSupplier.branchName || null,
          createdAt: new Date(newSupplier.createdAt!),
        },
      });
      return mapPrismaSupplier(created);
    }
  } catch (error: any) {
    if (isDbUnreachableError(error)) {
      markDbUnreachable();
    } else {
      console.warn('Prisma createSupplierService failed, saving to MemoryDb:', error);
    }
  }

  MemoryDb.suppliers.unshift(newSupplier);
  return newSupplier;
}

export async function updateSupplierService(id: string, updates: Partial<Supplier>): Promise<Supplier | null> {
  try {
    if (canUseDatabase()) {
      await ensureSupplierSchema();
      const updated = await (prisma as any).supplier.update({
        where: { id },
        data: {
          code: updates.code,
          name: updates.name,
          category: updates.category,
          contactPerson: updates.contactPerson,
          phone: updates.phone,
          email: updates.email,
          address: updates.address,
          city: updates.city,
          state: updates.state,
          pincode: updates.pincode,
          gstin: updates.gstin,
          pan: updates.pan,
          paymentTerms: updates.paymentTerms,
          rating: updates.rating !== undefined ? Number(updates.rating) : undefined,
          status: updates.status,
          bankName: updates.bankName,
          bankAccountNo: updates.bankAccountNo,
          bankIfsc: updates.bankIfsc,
          notes: updates.notes,
          branchId: updates.branchId,
          branchName: updates.branchName,
        },
      });
      return mapPrismaSupplier(updated);
    }
  } catch (error: any) {
    if (isDbUnreachableError(error)) {
      markDbUnreachable();
    } else {
      console.warn('Prisma updateSupplierService failed, falling back to MemoryDb:', error);
    }
  }

  const idx = MemoryDb.suppliers.findIndex(s => s.id === id);
  if (idx !== -1) {
    MemoryDb.suppliers[idx] = { ...MemoryDb.suppliers[idx], ...updates };
    return MemoryDb.suppliers[idx];
  }
  return null;
}

export async function deleteSupplierService(id: string): Promise<boolean> {
  try {
    if (canUseDatabase()) {
      await ensureSupplierSchema();
      await (prisma as any).supplier.delete({ where: { id } });
      return true;
    }
  } catch (error: any) {
    if (isDbUnreachableError(error)) {
      markDbUnreachable();
    } else {
      console.warn('Prisma deleteSupplierService failed:', error);
    }
  }

  const idx = MemoryDb.suppliers.findIndex(s => s.id === id);
  if (idx !== -1) {
    MemoryDb.suppliers.splice(idx, 1);
    return true;
  }
  return false;
}
