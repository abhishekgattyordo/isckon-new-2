import { requireDatabase, isDbUnreachableError, handlePrismaError } from '../prisma';
import { Supplier, SupplierPaymentTerms } from '../../types';
import { archiveToRecycleBin, ensureRecycleBinSchema } from './recycleArchive';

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
  if (supplierSchemaEnsured) return;
  const db = requireDatabase();
  try {
    await db.$executeRawUnsafe(`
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
  } catch (e) {
    if (isDbUnreachableError(e)) {
      handlePrismaError('ensureSupplierSchema', e);
    }
    supplierSchemaEnsured = true;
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
    status: s.status === 'inactive' ? 'inactive' : 'active',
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
    const db = requireDatabase();
    await ensureSupplierSchema();
    const dbSuppliers = await db.supplier.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return { suppliers: dbSuppliers.map(mapPrismaSupplier), dbConnected: true };
  } catch (error) {
    handlePrismaError('getSuppliers', error);
  }
}

export async function createSupplierService(
  data: Omit<Supplier, 'id' | 'createdAt' | 'code'> & { id?: string; code?: string }
): Promise<Supplier> {
  try {
    const db = requireDatabase();
    await ensureSupplierSchema();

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

    const created = await db.supplier.create({
      data: {
        id: data.id || `sup-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        code: assignedCode,
        name: (data.name || '').trim(),
        category: (data.category || 'General Merchandise').trim(),
        contactPerson: (data.contactPerson || '').trim(),
        phone: (data.phone || '').trim(),
        email: (data.email || '').trim(),
        address: data.address?.trim() || null,
        city: data.city?.trim() || null,
        state: data.state?.trim() || null,
        pincode: data.pincode?.trim() || null,
        gstin: data.gstin?.trim().toUpperCase() || null,
        pan: data.pan?.trim().toUpperCase() || null,
        paymentTerms: (data.paymentTerms || 'Net 30') as SupplierPaymentTerms,
        rating: Number(data.rating || 5),
        status: data.status === 'inactive' ? 'inactive' : 'active',
        bankName: data.bankName?.trim() || null,
        bankAccountNo: data.bankAccountNo?.trim() || null,
        bankIfsc: data.bankIfsc?.trim() || null,
        notes: data.notes?.trim() || null,
        branchId: data.branchId || null,
        branchName: data.branchName || null,
        createdAt: new Date(),
      },
    });

    return mapPrismaSupplier(created);
  } catch (error) {
    handlePrismaError('createSupplierService', error);
  }
}

export async function updateSupplierService(id: string, updates: Partial<Supplier>): Promise<Supplier | null> {
  try {
    const db = requireDatabase();
    await ensureSupplierSchema();

    const existing = await db.supplier.findUnique({ where: { id } });
    if (!existing) return null;

    const updated = await db.supplier.update({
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
  } catch (error) {
    handlePrismaError('updateSupplierService', error);
  }
}

export async function deleteSupplierService(id: string, deletedBy = 'System User'): Promise<boolean> {
  try {
    const db = requireDatabase();
    await ensureSupplierSchema();
    await ensureRecycleBinSchema(db);

    return await db.$transaction(async tx => {
      const existing = await tx.supplier.findUnique({ where: { id } });
      if (!existing) return false;

      await archiveToRecycleBin(tx, {
        entityType: 'supplier',
        entityId: existing.id,
        entityName: existing.name,
        deletedData: mapPrismaSupplier(existing),
        deletedBy,
      });

      await tx.supplier.delete({ where: { id } });
      return true;
    });
  } catch (error) {
    handlePrismaError('deleteSupplierService', error);
  }
}
