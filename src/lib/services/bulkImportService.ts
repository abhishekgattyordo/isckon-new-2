import * as XLSX from 'xlsx';
import { prisma, canUseDatabase, isDbUnreachableError, markDbUnreachable } from '../prisma';
import { MemoryDb } from '../dbStore';
import { Product, Supplier, SupplierPaymentTerms, InventoryBatch, StockMovement, BarcodeRecord, AuditLog } from '../../types';
import { generateEan13Barcode } from '../barcodeUtils';
import {
  getSuppliers,
  findMatchingSupplier,
  generateNextSupplierCode,
  normalizeSupplierName,
  ensureSupplierSchema,
} from './supplierService';
import { getProducts, ensureProductSchema } from './productService';

export type DuplicateHandlingMode = 'skip' | 'update';

export interface ParsedExcelProductRow {
  rowNumber: number;
  sku: string;
  name: string;
  category: string;
  subcategory: string;
  description: string;
  unit: string;
  cost: number;
  price: number;
  taxRate: number;
  hsnCode: string;
  supplierName: string;
  supplierCode: string;
  supplierContactRaw: string;
  supplierContactPerson: string;
  supplierPhone: string;
  supplierEmail: string;
  supplierGstin: string;
  supplierAddress: string;
  supplierCity: string;
  supplierState: string;
  supplierPaymentTerms: SupplierPaymentTerms;
  openingStock: number;
  minStock: number;
  warehouseZone: string;
  barcode: string;
  batchNo: string;
}

export interface SupplierOverrideInput {
  supplierKey: string;
  name?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  gstin?: string;
  address?: string;
  city?: string;
  state?: string;
  paymentTerms?: SupplierPaymentTerms;
  category?: string;
}

export interface AnalyzedSupplierPlan {
  supplierKey: string;
  name: string;
  normalizedName: string;
  code: string;
  contactPerson: string;
  phone: string;
  email: string;
  gstin: string;
  address: string;
  city: string;
  state: string;
  paymentTerms: SupplierPaymentTerms;
  category: string;
  action: 'reuse' | 'create_new' | 'needs_review';
  matchedBy?: 'code' | 'gstin' | 'email' | 'name';
  existingSupplierId?: string;
  existingSupplierCode?: string;
  existingSupplierName?: string;
  issues: string[];
  rowNumbers: number[];
  productSkus: string[];
}

export interface AnalyzedProductRow {
  rowNumber: number;
  raw: ParsedExcelProductRow;
  status: 'ready_create' | 'duplicate_existing' | 'error';
  errors: string[];
  warnings: string[];
  existingProductId?: string;
  existingProductName?: string;
  supplierKey: string;
  supplierAction: 'reuse' | 'create_new' | 'needs_review' | 'none';
  supplierLabel: string;
}

export interface BulkImportSummary {
  totalRows: number;
  readyToCreateCount: number;
  duplicateSkuCount: number;
  errorRowCount: number;
  existingSuppliersCount: number;
  newSuppliersToCreateCount: number;
  flaggedSuppliersCount: number;
}

export interface BulkImportAnalysis {
  summary: BulkImportSummary;
  rows: AnalyzedProductRow[];
  suppliers: AnalyzedSupplierPlan[];
}

export interface BulkImportProgressEvent {
  type: 'progress';
  processed: number;
  total: number;
  percent: number;
  message: string;
}

export interface BulkImportExecutionResult {
  success: boolean;
  createdProductsCount: number;
  updatedProductsCount: number;
  skippedProductsCount: number;
  failedRowsCount: number;
  createdSuppliersCount: number;
  reusedSuppliersCount: number;
  createdBatchesCount: number;
  createdSuppliers: { id: string; code: string; name: string }[];
  failedRows: { rowNumber: number; sku: string; name: string; reason: string }[];
  branchId: string;
  branchName: string;
  error?: string;
}

function cleanHeaderKey(key: string): string {
  return String(key || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function toNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  const str = String(val ?? '').replace(/[₹,\s%]/g, '').trim();
  if (!str) return fallback;
  const parsed = Number(str);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toCleanString(val: unknown): string {
  return String(val ?? '').trim();
}

export function sanitizeSpreadsheetCell(value: unknown): string {
  const s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isValidGstin(gstin: string): boolean {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i.test(gstin.trim());
}

function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function normalizePaymentTerms(raw: string): SupplierPaymentTerms {
  const clean = raw.toLowerCase().replace(/\s+/g, '');
  if (clean.includes('15')) return 'Net 15';
  if (clean.includes('45')) return 'Net 45';
  if (clean.includes('60')) return 'Net 60';
  if (clean.includes('adv')) return 'Advance';
  if (clean.includes('cod') || clean.includes('cash')) return 'COD';
  return 'Net 30';
}

export function extractContactDetails(rawContact: string): {
  contactPerson: string;
  phone: string;
  email: string;
  gstin: string;
} {
  const text = (rawContact || '').trim();
  if (!text) {
    return { contactPerson: '', phone: '', email: '', gstin: '' };
  }

  const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const email = emailMatch ? emailMatch[0].trim() : '';

  const gstinMatch = text.match(/\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}\b/i);
  const gstin = gstinMatch ? gstinMatch[0].trim().toUpperCase() : '';

  const cleanedForPhone = text
    .replace(email, ' ')
    .replace(gstin, ' ');
  const phoneMatch = cleanedForPhone.match(/(\+?\d[\d\s\-()]{6,16}\d)/);
  const phone = phoneMatch ? phoneMatch[1].replace(/\s+/g, ' ').trim() : '';

  let contactPerson = '';
  const parts = text.split(/[|;,/]+/).map(p => p.trim()).filter(Boolean);
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (email && part.includes(email)) continue;
    if (gstin && part.toUpperCase().includes(gstin)) continue;
    if (phone && part.includes(phone)) continue;
    if (lower.startsWith('gst')) continue;
    if (/[a-z]{2,}/i.test(part) && !/^\+?\d+$/.test(part.replace(/\s+/g, ''))) {
      contactPerson = part.replace(/^(contact|person|attn|name)\s*[:\-]\s*/i, '').trim();
      break;
    }
  }

  return { contactPerson, phone, email, gstin };
}

const COLUMN_ALIASES: Record<keyof Omit<ParsedExcelProductRow, 'rowNumber' | 'supplierPaymentTerms'> | 'supplierPaymentTerms', string[]> = {
  sku: ['sku', 'productcode', 'productcodesku', 'itemcode', 'skucode', 'code', 'partno'],
  name: ['productname', 'name', 'itemname', 'title', 'producttitle'],
  category: ['category', 'productcategory', 'maincategory', 'dept'],
  subcategory: ['subcategory', 'subcat', 'subproductcategory', 'group'],
  description: ['description', 'desc', 'details', 'productdescription', 'notes'],
  unit: ['unit', 'uom', 'unitofmeasurement', 'unitmeasurement', 'measure'],
  cost: ['purchaseprice', 'cost', 'costprice', 'unitcost', 'buyingprice', 'rate'],
  price: ['sellingprice', 'price', 'mrp', 'retailprice', 'saleprice', 'unitprice'],
  taxRate: ['gst', 'gsttax', 'taxrate', 'tax', 'gstpercent', 'gstpercentage', 'taxpercent'],
  hsnCode: ['hsn', 'hsncode', 'hsnsac', 'saccode'],
  supplierName: ['vendorname', 'suppliername', 'vendorsuppliername', 'supplier', 'vendor', 'manufacturer'],
  supplierCode: ['supplierid', 'suppliercode', 'vendorid', 'vendorcode', 'supcode'],
  supplierContactRaw: ['suppliercontactdetails', 'vendorcontactdetails', 'contactdetails', 'suppliercontact', 'vendorcontact'],
  supplierContactPerson: ['contactperson', 'suppliercontactperson', 'vendorcontactperson', 'representative', 'poc'],
  supplierPhone: ['phone', 'supplierphone', 'vendorphone', 'mobile', 'mobilenumber', 'contactnumber', 'tel'],
  supplierEmail: ['email', 'supplieremail', 'vendoremail', 'mail'],
  supplierGstin: ['gstin', 'suppliergstin', 'vendorgstin', 'gstno', 'gstnumber', 'taxid'],
  supplierAddress: ['address', 'supplieraddress', 'vendoraddress'],
  supplierCity: ['city', 'suppliercity', 'vendorcity'],
  supplierState: ['state', 'supplierstate', 'vendorstate'],
  supplierPaymentTerms: ['paymentterms', 'terms', 'supplierpaymentterms'],
  openingStock: ['openingstock', 'stock', 'qty', 'quantity', 'initialstock', 'openingqty'],
  minStock: ['minstock', 'minimumstock', 'reorderlevel', 'minqty'],
  warehouseZone: ['warehousezone', 'zone', 'warehouse', 'storagezone', 'location'],
  barcode: ['barcode', 'ean', 'ean13', 'upc'],
  batchNo: ['batchno', 'batch', 'batchnumber', 'lotno'],
};

export function parseExcelWorkbookBuffer(buffer: Buffer | ArrayBuffer): ParsedExcelProductRow[] {
  const data = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const workbook = XLSX.read(data, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('The uploaded Excel file contains no worksheets.');
  }

  const sheet = workbook.Sheets[sheetName];
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: true,
  });

  if (!rawObjects || rawObjects.length === 0) {
    return [];
  }

  const parsedRows: ParsedExcelProductRow[] = [];

  rawObjects.forEach((rawRow, idx) => {
    const normalizedMap = new Map<string, unknown>();
    for (const [k, v] of Object.entries(rawRow)) {
      normalizedMap.set(cleanHeaderKey(k), v);
    }

    const pick = (field: keyof typeof COLUMN_ALIASES): unknown => {
      for (const alias of COLUMN_ALIASES[field]) {
        if (normalizedMap.has(alias)) {
          const val = normalizedMap.get(alias);
          if (val !== undefined && val !== null && String(val).trim() !== '') {
            return val;
          }
        }
      }
      return '';
    };

    const sku = toCleanString(pick('sku'));
    const name = toCleanString(pick('name'));
    const supplierName = toCleanString(pick('supplierName'));

    // Skip completely empty trailing rows
    const hasAnyValue = Object.values(rawRow).some(v => String(v ?? '').trim() !== '');
    if (!hasAnyValue) return;

    const rawContact = toCleanString(pick('supplierContactRaw'));
    const extracted = extractContactDetails(rawContact);

    const supplierPhone = toCleanString(pick('supplierPhone')) || extracted.phone;
    const supplierEmail = toCleanString(pick('supplierEmail')) || extracted.email;
    const supplierGstin = (toCleanString(pick('supplierGstin')) || extracted.gstin).toUpperCase();
    const supplierContactPerson = toCleanString(pick('supplierContactPerson')) || extracted.contactPerson;

    const costRaw = pick('cost');
    const priceRaw = pick('price');
    const taxRaw = pick('taxRate');
    const stockRaw = pick('openingStock');
    const minStockRaw = pick('minStock');

    parsedRows.push({
      rowNumber: idx + 2,
      sku,
      name,
      category: toCleanString(pick('category')) || 'General Merchandise',
      subcategory: toCleanString(pick('subcategory')),
      description: toCleanString(pick('description')),
      unit: toCleanString(pick('unit')) || 'PCS',
      cost: costRaw === '' ? 0 : toNumber(costRaw, NaN),
      price: priceRaw === '' ? 0 : toNumber(priceRaw, NaN),
      taxRate: taxRaw === '' ? 5 : toNumber(taxRaw, NaN),
      hsnCode: toCleanString(pick('hsnCode')),
      supplierName,
      supplierCode: toCleanString(pick('supplierCode')).toUpperCase(),
      supplierContactRaw: rawContact,
      supplierContactPerson,
      supplierPhone,
      supplierEmail,
      supplierGstin,
      supplierAddress: toCleanString(pick('supplierAddress')),
      supplierCity: toCleanString(pick('supplierCity')),
      supplierState: toCleanString(pick('supplierState')),
      supplierPaymentTerms: normalizePaymentTerms(toCleanString(pick('supplierPaymentTerms'))),
      openingStock: stockRaw === '' ? 0 : Math.trunc(toNumber(stockRaw, NaN)),
      minStock: minStockRaw === '' ? 5 : Math.max(0, Math.trunc(toNumber(minStockRaw, 5))),
      warehouseZone: toCleanString(pick('warehouseZone')) || 'Zone A — Main Retail Floor',
      barcode: toCleanString(pick('barcode')),
      batchNo: toCleanString(pick('batchNo')),
    });
  });

  return parsedRows;
}

function deriveSupplierGroupKey(row: ParsedExcelProductRow): string {
  if (row.supplierCode) return `code:${row.supplierCode.trim().toUpperCase()}`;
  if (row.supplierGstin) return `gstin:${row.supplierGstin.trim().toUpperCase()}`;
  if (row.supplierEmail) return `email:${row.supplierEmail.trim().toLowerCase()}`;
  const normName = normalizeSupplierName(row.supplierName);
  if (normName) return `name:${normName}`;
  if (row.supplierName) return `raw:${row.supplierName.trim().toLowerCase()}`;
  return `missing:row-${row.rowNumber}`;
}

export async function analyzeBulkImportRows(
  rows: ParsedExcelProductRow[],
  options: {
    branchId?: string;
    supplierOverrides?: Record<string, SupplierOverrideInput>;
  } = {}
): Promise<BulkImportAnalysis> {
  const [{ suppliers: existingSuppliers }, allProductsResult] = await Promise.all([
    getSuppliers(),
    getProducts(true),
  ]);

  const existingProducts: Product[] = Array.isArray(allProductsResult)
    ? allProductsResult
    : (allProductsResult?.products || []);

  const existingSkuMap = new Map<string, Product>();
  for (const p of existingProducts) {
    const normSku = (p.sku || '').trim().toUpperCase();
    if (normSku) existingSkuMap.set(normSku, p);
  }

  const overrides = options.supplierOverrides || {};
  const supplierPlanMap = new Map<string, AnalyzedSupplierPlan>();
  const reservedSuppliers: Pick<Supplier, 'code'>[] = [...existingSuppliers];

  // Track duplicates within the same file
  const skuOccurrenceCount = new Map<string, number>();
  for (const r of rows) {
    const norm = r.sku.trim().toUpperCase();
    if (norm) {
      skuOccurrenceCount.set(norm, (skuOccurrenceCount.get(norm) || 0) + 1);
    }
  }

  // Group supplier plans cleanly and deduplicate repeated supplier names across rows
  for (const r of rows) {
    const initialKey = deriveSupplierGroupKey(r);
    const ov = overrides[initialKey];

    const effectiveName = (ov?.name ?? r.supplierName).trim();
    const effectiveCode = r.supplierCode.trim().toUpperCase();
    const effectiveGstin = (ov?.gstin ?? r.supplierGstin).trim().toUpperCase();
    const effectiveEmail = (ov?.email ?? r.supplierEmail).trim();
    const effectivePhone = (ov?.phone ?? r.supplierPhone).trim();
    const effectiveContactPerson = (ov?.contactPerson ?? r.supplierContactPerson).trim();
    const effectiveAddress = (ov?.address ?? r.supplierAddress).trim();
    const effectiveCity = (ov?.city ?? r.supplierCity).trim();
    const effectiveState = (ov?.state ?? r.supplierState).trim();
    const effectiveTerms = ov?.paymentTerms ?? r.supplierPaymentTerms;
    const effectiveCategory = (ov?.category ?? r.category) || 'General Merchandise';

    const matched = findMatchingSupplier(existingSuppliers, {
      code: effectiveCode,
      gstin: effectiveGstin,
      email: effectiveEmail,
      name: effectiveName,
    });

    const canonicalKey = matched
      ? `existing:${matched.supplier.id}`
      : initialKey;

    if (!supplierPlanMap.has(canonicalKey)) {
      if (matched) {
        supplierPlanMap.set(canonicalKey, {
          supplierKey: initialKey,
          name: matched.supplier.name,
          normalizedName: normalizeSupplierName(matched.supplier.name),
          code: matched.supplier.code,
          contactPerson: matched.supplier.contactPerson,
          phone: matched.supplier.phone,
          email: matched.supplier.email,
          gstin: matched.supplier.gstin || '',
          address: matched.supplier.address || '',
          city: matched.supplier.city || '',
          state: matched.supplier.state || '',
          paymentTerms: matched.supplier.paymentTerms,
          category: matched.supplier.category,
          action: 'reuse',
          matchedBy: matched.matchedBy,
          existingSupplierId: matched.supplier.id,
          existingSupplierCode: matched.supplier.code,
          existingSupplierName: matched.supplier.name,
          issues: [],
          rowNumbers: [r.rowNumber],
          productSkus: r.sku ? [r.sku] : [],
        });
      } else {
        const issues: string[] = [];
        if (!effectiveName) {
          issues.push('Vendor / Supplier Name is missing.');
        }
        if (effectiveEmail && !isValidEmail(effectiveEmail)) {
          issues.push(`Invalid supplier email format "${effectiveEmail}".`);
        }
        if (effectiveGstin && !isValidGstin(effectiveGstin)) {
          issues.push(`Invalid 15-character GSTIN "${effectiveGstin}".`);
        }
        if (effectivePhone && !isValidPhone(effectivePhone)) {
          issues.push(`Invalid phone number "${effectivePhone}".`);
        }
        if (effectiveName && !effectivePhone && !effectiveEmail && !effectiveGstin) {
          issues.push('New supplier has no phone, email, or GSTIN contact info.');
        }

        const nextCode = effectiveCode || generateNextSupplierCode(reservedSuppliers);
        reservedSuppliers.push({ code: nextCode });

        supplierPlanMap.set(canonicalKey, {
          supplierKey: initialKey,
          name: effectiveName,
          normalizedName: normalizeSupplierName(effectiveName),
          code: nextCode,
          contactPerson: effectiveContactPerson || effectiveName || 'Primary Contact',
          phone: effectivePhone,
          email: effectiveEmail,
          gstin: effectiveGstin,
          address: effectiveAddress,
          city: effectiveCity,
          state: effectiveState,
          paymentTerms: effectiveTerms,
          category: effectiveCategory,
          action: issues.length > 0 ? 'needs_review' : 'create_new',
          issues,
          rowNumbers: [r.rowNumber],
          productSkus: r.sku ? [r.sku] : [],
        });
      }
    } else {
      const plan = supplierPlanMap.get(canonicalKey)!;
      plan.rowNumbers.push(r.rowNumber);
      if (r.sku) plan.productSkus.push(r.sku);

      // Enrich missing details on a new supplier if subsequent rows supply them
      if (plan.action !== 'reuse') {
        if (!plan.phone && effectivePhone) plan.phone = effectivePhone;
        if (!plan.email && effectiveEmail) plan.email = effectiveEmail;
        if (!plan.gstin && effectiveGstin) plan.gstin = effectiveGstin;
        if ((!plan.contactPerson || plan.contactPerson === plan.name) && effectiveContactPerson) {
          plan.contactPerson = effectiveContactPerson;
        }
        if (!plan.address && effectiveAddress) plan.address = effectiveAddress;
        if (!plan.city && effectiveCity) plan.city = effectiveCity;
        if (!plan.state && effectiveState) plan.state = effectiveState;

        // Re-evaluate issues after enrichment
        const nextIssues: string[] = [];
        if (!plan.name) nextIssues.push('Vendor / Supplier Name is missing.');
        if (plan.email && !isValidEmail(plan.email)) nextIssues.push(`Invalid supplier email format "${plan.email}".`);
        if (plan.gstin && !isValidGstin(plan.gstin)) nextIssues.push(`Invalid 15-character GSTIN "${plan.gstin}".`);
        if (plan.phone && !isValidPhone(plan.phone)) nextIssues.push(`Invalid phone number "${plan.phone}".`);
        if (plan.name && !plan.phone && !plan.email && !plan.gstin) {
          nextIssues.push('New supplier has no phone, email, or GSTIN contact info.');
        }
        plan.issues = nextIssues;
        plan.action = nextIssues.length > 0 ? 'needs_review' : 'create_new';
      }
    }
  }

  // Build quick lookup from initialKey -> plan
  const planByInitialKey = new Map<string, AnalyzedSupplierPlan>();
  for (const plan of supplierPlanMap.values()) {
    planByInitialKey.set(plan.supplierKey, plan);
  }

  const seenSkusInBatch = new Set<string>();
  const analyzedRows: AnalyzedProductRow[] = [];

  for (const r of rows) {
    const errors: string[] = [];
    const warnings: string[] = [];
    const normSku = r.sku.trim().toUpperCase();

    if (!r.sku.trim()) errors.push('Product Code / SKU is required.');
    if (!r.name.trim()) errors.push('Product Name is required.');
    if (!Number.isFinite(r.cost) || r.cost < 0) errors.push('Purchase Price must be a non-negative number.');
    if (!Number.isFinite(r.price) || r.price < 0) errors.push('Selling Price must be a non-negative number.');
    if (Number.isFinite(r.cost) && Number.isFinite(r.price) && r.price === 0) {
      errors.push('Selling Price must be greater than 0.');
    }
    if (!Number.isFinite(r.taxRate) || r.taxRate < 0 || r.taxRate > 100) {
      errors.push('GST / Tax rate must be between 0 and 100.');
    }
    if (!Number.isFinite(r.openingStock) || r.openingStock < 0) {
      errors.push('Opening Stock must be 0 or a positive integer.');
    }

    if (normSku) {
      if (seenSkusInBatch.has(normSku)) {
        errors.push(`Duplicate SKU "${r.sku}" appears multiple times inside the Excel file.`);
      } else {
        seenSkusInBatch.add(normSku);
      }
    }

    const initialKey = deriveSupplierGroupKey(r);
    const matched = findMatchingSupplier(existingSuppliers, {
      code: r.supplierCode,
      gstin: overrides[initialKey]?.gstin ?? r.supplierGstin,
      email: overrides[initialKey]?.email ?? r.supplierEmail,
      name: overrides[initialKey]?.name ?? r.supplierName,
    });
    const supplierPlan = matched
      ? supplierPlanMap.get(`existing:${matched.supplier.id}`)
      : planByInitialKey.get(initialKey);

    if (supplierPlan?.action === 'needs_review') {
      warnings.push(`Supplier "${supplierPlan.name || 'Unnamed'}" needs review: ${supplierPlan.issues.join(' ')}`);
    } else if (supplierPlan?.action === 'create_new') {
      warnings.push(`Will auto-create new supplier "${supplierPlan.name}" (${supplierPlan.code}).`);
    }

    const existingProd = normSku ? existingSkuMap.get(normSku) : undefined;
    let status: AnalyzedProductRow['status'] = 'ready_create';
    if (errors.length > 0) {
      status = 'error';
    } else if (existingProd) {
      status = 'duplicate_existing';
      warnings.push(`SKU "${r.sku}" already exists (${existingProd.name}).`);
    }

    analyzedRows.push({
      rowNumber: r.rowNumber,
      raw: r,
      status,
      errors,
      warnings,
      existingProductId: existingProd?.id,
      existingProductName: existingProd?.name,
      supplierKey: supplierPlan?.supplierKey || initialKey,
      supplierAction: supplierPlan?.action || 'none',
      supplierLabel: supplierPlan
        ? `${supplierPlan.name || 'Unnamed'} (${supplierPlan.code})`
        : (r.supplierName || 'No Supplier'),
    });
  }

  const suppliers = Array.from(supplierPlanMap.values());
  const summary: BulkImportSummary = {
    totalRows: analyzedRows.length,
    readyToCreateCount: analyzedRows.filter(r => r.status === 'ready_create').length,
    duplicateSkuCount: analyzedRows.filter(r => r.status === 'duplicate_existing').length,
    errorRowCount: analyzedRows.filter(r => r.status === 'error').length,
    existingSuppliersCount: suppliers.filter(s => s.action === 'reuse').length,
    newSuppliersToCreateCount: suppliers.filter(s => s.action === 'create_new').length,
    flaggedSuppliersCount: suppliers.filter(s => s.action === 'needs_review').length,
  };

  return { summary, rows: analyzedRows, suppliers };
}

export async function executeBulkImportTransaction(params: {
  rows: ParsedExcelProductRow[];
  duplicateMode: DuplicateHandlingMode;
  confirmOverwriteExisting?: boolean;
  supplierOverrides?: Record<string, SupplierOverrideInput>;
  branchId: string;
  branchName: string;
  operatorName: string;
  operatorRole: string;
  operatorId?: string;
  onProgress?: (event: BulkImportProgressEvent) => void;
}): Promise<BulkImportExecutionResult> {
  const {
    rows,
    duplicateMode,
    confirmOverwriteExisting,
    supplierOverrides,
    branchId,
    branchName,
    operatorName,
    operatorRole,
    operatorId,
    onProgress,
  } = params;

  if (duplicateMode === 'update' && !confirmOverwriteExisting) {
    return {
      success: false,
      createdProductsCount: 0,
      updatedProductsCount: 0,
      skippedProductsCount: 0,
      failedRowsCount: rows.length,
      createdSuppliersCount: 0,
      reusedSuppliersCount: 0,
      createdBatchesCount: 0,
      createdSuppliers: [],
      failedRows: [],
      branchId,
      branchName,
      error: 'Explicit overwrite confirmation is required before updating existing products.',
    };
  }

  const analysis = await analyzeBulkImportRows(rows, { branchId, supplierOverrides });
  const totalRows = analysis.rows.length;

  const createdSuppliers: { id: string; code: string; name: string }[] = [];
  const failedRows: { rowNumber: number; sku: string; name: string; reason: string }[] = [];
  let createdProductsCount = 0;
  let updatedProductsCount = 0;
  let skippedProductsCount = 0;
  let createdBatchesCount = 0;
  let reusedSuppliersCount = 0;

  const resolvedSupplierByKey = new Map<string, { id: string; code: string; name: string }>();

  // Helper to get a unique barcode avoiding existing and in-batch collisions
  const existingProductsRaw = await getProducts(true);
  const existingProducts: Product[] = Array.isArray(existingProductsRaw)
    ? existingProductsRaw
    : (existingProductsRaw?.products || []);
  const usedBarcodes = new Set<string>(
    existingProducts.map(p => (p.barcode || '').trim()).filter(Boolean)
  );

  const allocateUniqueBarcode = (requested: string, sku: string, rowNum: number): string => {
    const cleaned = requested.trim();
    if (cleaned && !usedBarcodes.has(cleaned)) {
      usedBarcodes.add(cleaned);
      return cleaned;
    }
    let attempt = 0;
    while (attempt < 25) {
      const candidate = generateEan13Barcode('890', `${sku}-${rowNum}-${attempt}-${Date.now()}`);
      if (!usedBarcodes.has(candidate)) {
        usedBarcodes.add(candidate);
        return candidate;
      }
      attempt += 1;
    }
    const fallback = `${Date.now()}${String(rowNum).padStart(3, '0')}`.slice(-13);
    usedBarcodes.add(fallback);
    return fallback;
  };

  const applyWithPrisma = async () => {
    await ensureProductSchema();
    await ensureSupplierSchema();

    await prisma.$transaction(
      async (tx) => {
        // 1. Create or map suppliers first so every valid product links cleanly
        for (const supPlan of analysis.suppliers) {
          if (supPlan.action === 'reuse' && supPlan.existingSupplierId) {
            resolvedSupplierByKey.set(supPlan.supplierKey, {
              id: supPlan.existingSupplierId,
              code: supPlan.existingSupplierCode || supPlan.code,
              name: supPlan.existingSupplierName || supPlan.name,
            });
            reusedSuppliersCount += 1;
          } else if (supPlan.action === 'create_new') {
            const newId = `sup-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
            const createdSup = await (tx as any).supplier.create({
              data: {
                id: newId,
                code: supPlan.code,
                name: supPlan.name,
                category: supPlan.category || 'General Merchandise',
                contactPerson: supPlan.contactPerson || supPlan.name,
                phone: supPlan.phone,
                email: supPlan.email,
                address: supPlan.address || null,
                city: supPlan.city || null,
                state: supPlan.state || null,
                gstin: supPlan.gstin || null,
                paymentTerms: supPlan.paymentTerms || 'Net 30',
                rating: 5,
                status: 'active',
                notes: 'Auto-created via Excel Bulk Product Import',
                branchId,
                branchName,
                createdAt: new Date(),
              },
            });
            const rec = { id: createdSup.id, code: createdSup.code, name: createdSup.name };
            resolvedSupplierByKey.set(supPlan.supplierKey, rec);
            createdSuppliers.push(rec);
          }
        }

        // 2. Process product rows
        for (let i = 0; i < analysis.rows.length; i += 1) {
          const row = analysis.rows[i];
          const r = row.raw;

          if (row.status === 'error') {
            failedRows.push({
              rowNumber: row.rowNumber,
              sku: r.sku,
              name: r.name,
              reason: row.errors.join(' '),
            });
            onProgress?.({
              type: 'progress',
              processed: i + 1,
              total: totalRows,
              percent: Math.round(((i + 1) / Math.max(1, totalRows)) * 100),
              message: `Skipped invalid row ${row.rowNumber} (${r.sku || 'Missing SKU'})`,
            });
            continue;
          }

          const linkedSupplier = resolvedSupplierByKey.get(row.supplierKey);
          if (row.supplierAction === 'needs_review' && !linkedSupplier) {
            failedRows.push({
              rowNumber: row.rowNumber,
              sku: r.sku,
              name: r.name,
              reason: 'Supplier requires contact details (Phone, Email, or GSTIN) before creation.',
            });
            onProgress?.({
              type: 'progress',
              processed: i + 1,
              total: totalRows,
              percent: Math.round(((i + 1) / Math.max(1, totalRows)) * 100),
              message: `Skipped row ${row.rowNumber}: flagged supplier needs review`,
            });
            continue;
          }

          if (row.status === 'duplicate_existing') {
            if (duplicateMode === 'skip') {
              skippedProductsCount += 1;
              onProgress?.({
                type: 'progress',
                processed: i + 1,
                total: totalRows,
                percent: Math.round(((i + 1) / Math.max(1, totalRows)) * 100),
                message: `Skipped existing SKU ${r.sku}`,
              });
              continue;
            }

            if (duplicateMode === 'update' && row.existingProductId) {
              const existingProd = existingProducts.find(p => p.id === row.existingProductId);
              const targetStock = r.openingStock > 0 ? r.openingStock : (existingProd?.stock ?? 0);
              const targetStatus =
                targetStock <= 0 ? 'out_of_stock' : targetStock <= r.minStock ? 'low_stock' : 'in_stock';

              await (tx.product as any).update({
                where: { id: row.existingProductId },
                data: {
                  name: r.name,
                  category: r.category,
                  subcategory: r.subcategory || null,
                  unit: r.unit || 'PCS',
                  description: r.description || existingProd?.description || null,
                  cost: Number(r.cost),
                  price: Number(r.price),
                  taxRate: Number(r.taxRate),
                  hsnCode: r.hsnCode || null,
                  minStock: Number(r.minStock),
                  stock: targetStock,
                  status: targetStatus,
                  warehouseZone: r.warehouseZone || existingProd?.warehouseZone || 'Zone A — Main Retail Floor',
                  supplier: linkedSupplier ? linkedSupplier.name : (r.supplierName || existingProd?.supplier || ''),
                  supplierId: linkedSupplier ? linkedSupplier.id : (existingProd?.supplierId || null),
                  lastUpdated: new Date(),
                },
              });
              updatedProductsCount += 1;
              onProgress?.({
                type: 'progress',
                processed: i + 1,
                total: totalRows,
                percent: Math.round(((i + 1) / Math.max(1, totalRows)) * 100),
                message: `Updated SKU ${r.sku}`,
              });
              continue;
            }
          }

          // Create new product
          const prodId = `prod-${Date.now()}-${Math.random().toString(36).substring(2, 7)}-${i}`;
          const batchTag = r.batchNo || `BAT-${new Date().getFullYear()}-${String(1000 + i).slice(-4)}`;
          const resolvedBarcode = allocateUniqueBarcode(r.barcode, r.sku, row.rowNumber);
          const stockQty = Math.max(0, r.openingStock);
          const stockStatus =
            stockQty === 0 ? 'out_of_stock' : stockQty <= r.minStock ? 'low_stock' : 'in_stock';

          await (tx.product as any).create({
            data: {
              id: prodId,
              sku: r.sku,
              name: r.name,
              category: r.category,
              subcategory: r.subcategory || null,
              unit: r.unit || 'PCS',
              description: r.description || null,
              cost: Number(r.cost),
              price: Number(r.price),
              taxRate: Number(r.taxRate),
              hsnCode: r.hsnCode || null,
              stock: stockQty,
              minStock: Number(r.minStock),
              warehouseZone: r.warehouseZone || 'Zone A — Main Retail Floor',
              batchNo: batchTag,
              barcode: resolvedBarcode,
              imageUrl: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=500&auto=format&fit=crop&q=80',
              status: stockStatus,
              supplier: linkedSupplier ? linkedSupplier.name : r.supplierName,
              supplierId: linkedSupplier ? linkedSupplier.id : null,
              rating: 5,
              tags: r.subcategory ? [r.subcategory] : [],
              branchId,
              branchName,
              isDeleted: false,
            },
          });

          await tx.inventoryBatch.create({
            data: {
              id: `batch-${Date.now()}-${Math.random().toString(36).substring(2, 7)}-${i}`,
              sku: r.sku,
              batchNo: batchTag,
              receivedDate: new Date().toISOString().slice(0, 10),
              costPrice: Number(r.cost),
              sellingPrice: Number(r.price),
              totalQuantity: stockQty,
              remainingQuantity: stockQty,
              status: stockQty > 0 ? 'in_stock' : 'out_of_stock',
              branchId,
              branchName,
              createdAt: new Date(),
            },
          });
          createdBatchesCount += 1;

          await tx.barcodeRecord.create({
            data: {
              id: `bar-${Date.now()}-${Math.random().toString(36).substring(2, 7)}-${i}`,
              sku: r.sku,
              productName: r.name,
              barcodeValue: resolvedBarcode,
              batchNo: batchTag,
              format: 'code128',
              template: 'retail_tag_1x2',
              generatedAt: new Date().toISOString(),
              printCount: Math.max(1, stockQty || 1),
              purchaseCost: Number(r.cost),
              sellingPrice: Number(r.price),
            },
          });

          if (stockQty > 0) {
            await tx.stockMovement.create({
              data: {
                id: `mov-${Date.now()}-${Math.random().toString(36).substring(2, 7)}-${i}`,
                type: 'inward_grn',
                sku: r.sku,
                productName: r.name,
                qtyDelta: stockQty,
                toZone: r.warehouseZone || 'Zone A — Main Retail Floor',
                branchId,
                branchName,
                operator: operatorName,
                referenceNo: `IMP-${new Date().toISOString().slice(0, 10)}`,
                batchNo: batchTag,
              },
            });
          }

          createdProductsCount += 1;
          onProgress?.({
            type: 'progress',
            processed: i + 1,
            total: totalRows,
            percent: Math.round(((i + 1) / Math.max(1, totalRows)) * 100),
            message: `Imported ${r.sku} (${r.name})`,
          });
        }

        // 3. Audit trail record
        await tx.auditLog.create({
          data: {
            userId: operatorId || 'admin',
            staffName: operatorName,
            role: operatorRole,
            branch: branchName,
            branchId,
            action: 'Excel Bulk Product Import',
            module: 'products',
            referenceNo: `BULK-${Date.now()}`,
            details: `Bulk imported ${createdProductsCount} products, updated ${updatedProductsCount}, skipped ${skippedProductsCount}, failed ${failedRows.length}, auto-created ${createdSuppliers.length} suppliers.`,
          },
        });
      },
      { maxWait: 10000, timeout: 60000 }
    );
  };

  const applyWithMemorySnapshot = () => {
    const snapSuppliers = [...MemoryDb.suppliers];
    const snapProducts = [...MemoryDb.products];
    const snapBatches = [...MemoryDb.batches];
    const snapBarcodes = [...MemoryDb.barcodeRecords];
    const snapMovements = [...MemoryDb.stockMovements];
    const snapAudit = [...MemoryDb.auditLogs];

    try {
      for (const supPlan of analysis.suppliers) {
        if (supPlan.action === 'reuse' && supPlan.existingSupplierId) {
          resolvedSupplierByKey.set(supPlan.supplierKey, {
            id: supPlan.existingSupplierId,
            code: supPlan.existingSupplierCode || supPlan.code,
            name: supPlan.existingSupplierName || supPlan.name,
          });
          reusedSuppliersCount += 1;
        } else if (supPlan.action === 'create_new') {
          const newSup: Supplier = {
            id: `sup-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            code: supPlan.code,
            name: supPlan.name,
            category: supPlan.category || 'General Merchandise',
            contactPerson: supPlan.contactPerson || supPlan.name,
            phone: supPlan.phone,
            email: supPlan.email,
            address: supPlan.address,
            city: supPlan.city,
            state: supPlan.state,
            gstin: supPlan.gstin,
            paymentTerms: supPlan.paymentTerms || 'Net 30',
            rating: 5,
            status: 'active',
            notes: 'Auto-created via Excel Bulk Product Import',
            branchId,
            branchName,
            createdAt: new Date().toISOString(),
          };
          MemoryDb.suppliers.unshift(newSup);
          const rec = { id: newSup.id, code: newSup.code, name: newSup.name };
          resolvedSupplierByKey.set(supPlan.supplierKey, rec);
          createdSuppliers.push(rec);
        }
      }

      for (let i = 0; i < analysis.rows.length; i += 1) {
        const row = analysis.rows[i];
        const r = row.raw;

        if (row.status === 'error') {
          failedRows.push({
            rowNumber: row.rowNumber,
            sku: r.sku,
            name: r.name,
            reason: row.errors.join(' '),
          });
          onProgress?.({
            type: 'progress',
            processed: i + 1,
            total: totalRows,
            percent: Math.round(((i + 1) / Math.max(1, totalRows)) * 100),
            message: `Skipped invalid row ${row.rowNumber}`,
          });
          continue;
        }

        const linkedSupplier = resolvedSupplierByKey.get(row.supplierKey);
        if (row.supplierAction === 'needs_review' && !linkedSupplier) {
          failedRows.push({
            rowNumber: row.rowNumber,
            sku: r.sku,
            name: r.name,
            reason: 'Supplier requires contact details (Phone, Email, or GSTIN) before creation.',
          });
          onProgress?.({
            type: 'progress',
            processed: i + 1,
            total: totalRows,
            percent: Math.round(((i + 1) / Math.max(1, totalRows)) * 100),
            message: `Skipped row ${row.rowNumber}: supplier needs review`,
          });
          continue;
        }

        if (row.status === 'duplicate_existing') {
          if (duplicateMode === 'skip') {
            skippedProductsCount += 1;
            onProgress?.({
              type: 'progress',
              processed: i + 1,
              total: totalRows,
              percent: Math.round(((i + 1) / Math.max(1, totalRows)) * 100),
              message: `Skipped existing SKU ${r.sku}`,
            });
            continue;
          }

          if (duplicateMode === 'update' && row.existingProductId) {
            const idx = MemoryDb.products.findIndex(p => p.id === row.existingProductId);
            if (idx !== -1) {
              const cur = MemoryDb.products[idx];
              const targetStock = r.openingStock > 0 ? r.openingStock : cur.stock;
              MemoryDb.products[idx] = {
                ...cur,
                name: r.name,
                category: r.category,
                subcategory: r.subcategory || cur.subcategory,
                unit: r.unit || cur.unit || 'PCS',
                description: r.description || cur.description,
                cost: Number(r.cost),
                price: Number(r.price),
                taxRate: Number(r.taxRate),
                hsnCode: r.hsnCode || cur.hsnCode,
                minStock: Number(r.minStock),
                stock: targetStock,
                status: targetStock <= 0 ? 'out_of_stock' : targetStock <= r.minStock ? 'low_stock' : 'in_stock',
                warehouseZone: r.warehouseZone || cur.warehouseZone,
                supplier: linkedSupplier ? linkedSupplier.name : (r.supplierName || cur.supplier),
                supplierId: linkedSupplier ? linkedSupplier.id : cur.supplierId,
                lastUpdated: new Date().toISOString(),
              };
              updatedProductsCount += 1;
            }
            onProgress?.({
              type: 'progress',
              processed: i + 1,
              total: totalRows,
              percent: Math.round(((i + 1) / Math.max(1, totalRows)) * 100),
              message: `Updated SKU ${r.sku}`,
            });
            continue;
          }
        }

        const prodId = `prod-${Date.now()}-${Math.random().toString(36).substring(2, 7)}-${i}`;
        const batchTag = r.batchNo || `BAT-${new Date().getFullYear()}-${String(1000 + i).slice(-4)}`;
        const resolvedBarcode = allocateUniqueBarcode(r.barcode, r.sku, row.rowNumber);
        const stockQty = Math.max(0, r.openingStock);
        const stockStatus =
          stockQty === 0 ? 'out_of_stock' : stockQty <= r.minStock ? 'low_stock' : 'in_stock';

        const newProd: Product = {
          id: prodId,
          sku: r.sku,
          name: r.name,
          category: r.category,
          subcategory: r.subcategory || undefined,
          unit: r.unit || 'PCS',
          description: r.description || undefined,
          cost: Number(r.cost),
          price: Number(r.price),
          taxRate: Number(r.taxRate),
          hsnCode: r.hsnCode || undefined,
          stock: stockQty,
          minStock: Number(r.minStock),
          warehouseZone: r.warehouseZone || 'Zone A — Main Retail Floor',
          batchNo: batchTag,
          barcode: resolvedBarcode,
          imageUrl: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=500&auto=format&fit=crop&q=80',
          status: stockStatus,
          lastUpdated: new Date().toISOString(),
          supplier: linkedSupplier ? linkedSupplier.name : r.supplierName,
          supplierId: linkedSupplier ? linkedSupplier.id : undefined,
          rating: 5,
          tags: r.subcategory ? [r.subcategory] : [],
          branchId,
          branchName,
          isDeleted: false,
        };
        MemoryDb.products.unshift(newProd);

        const newBatch: InventoryBatch = {
          id: `batch-${Date.now()}-${Math.random().toString(36).substring(2, 7)}-${i}`,
          sku: r.sku,
          batchNo: batchTag,
          receivedDate: new Date().toISOString().slice(0, 10),
          costPrice: Number(r.cost),
          sellingPrice: Number(r.price),
          totalQuantity: stockQty,
          remainingQuantity: stockQty,
          status: stockQty > 0 ? 'in_stock' : 'out_of_stock',
          branchId,
          branchName,
          createdAt: new Date().toISOString(),
        };
        MemoryDb.batches.unshift(newBatch);
        createdBatchesCount += 1;

        const newBarcode: BarcodeRecord = {
          id: `bar-${Date.now()}-${Math.random().toString(36).substring(2, 7)}-${i}`,
          sku: r.sku,
          productName: r.name,
          barcodeValue: resolvedBarcode,
          format: 'code128',
          template: 'retail_tag_1x2',
          generatedAt: new Date().toISOString(),
          batchNo: batchTag,
          purchaseCost: Number(r.cost),
          sellingPrice: Number(r.price),
          printCount: Math.max(1, stockQty || 1),
          branchId,
          branchName,
        };
        MemoryDb.barcodeRecords.unshift(newBarcode);

        if (stockQty > 0) {
          const mov: StockMovement = {
            id: `mov-${Date.now()}-${Math.random().toString(36).substring(2, 7)}-${i}`,
            type: 'inward_grn',
            sku: r.sku,
            productName: r.name,
            qtyDelta: stockQty,
            toZone: r.warehouseZone || 'Zone A — Main Retail Floor',
            branchId,
            branchName,
            timestamp: new Date().toISOString(),
            operator: operatorName,
            referenceNo: `IMP-${new Date().toISOString().slice(0, 10)}`,
            batchNo: batchTag,
          };
          MemoryDb.stockMovements.unshift(mov);
        }

        createdProductsCount += 1;
        onProgress?.({
          type: 'progress',
          processed: i + 1,
          total: totalRows,
          percent: Math.round(((i + 1) / Math.max(1, totalRows)) * 100),
          message: `Imported ${r.sku} (${r.name})`,
        });
      }

      const log: AuditLog = {
        id: `log-${Date.now()}`,
        userId: operatorId || 'admin',
        staffName: operatorName,
        role: operatorRole,
        branch: branchName,
        branchId,
        action: 'Excel Bulk Product Import',
        module: 'products',
        referenceNo: `BULK-${Date.now()}`,
        details: `Bulk imported ${createdProductsCount} products, updated ${updatedProductsCount}, skipped ${skippedProductsCount}, failed ${failedRows.length}, auto-created ${createdSuppliers.length} suppliers.`,
        timestamp: new Date().toISOString(),
      };
      MemoryDb.auditLogs.unshift(log);
    } catch (err) {
      MemoryDb.suppliers = snapSuppliers;
      MemoryDb.products = snapProducts;
      MemoryDb.batches = snapBatches;
      MemoryDb.barcodeRecords = snapBarcodes;
      MemoryDb.stockMovements = snapMovements;
      MemoryDb.auditLogs = snapAudit;
      throw err;
    }
  };

  let dbUsed = false;
  if (canUseDatabase()) {
    try {
      await applyWithPrisma();
      dbUsed = true;
    } catch (error: any) {
      if (isDbUnreachableError(error)) {
        markDbUnreachable();
      } else {
        throw error;
      }
    }
  }

  if (!dbUsed) {
    applyWithMemorySnapshot();
  }

  return {
    success: true,
    createdProductsCount,
    updatedProductsCount,
    skippedProductsCount,
    failedRowsCount: failedRows.length,
    createdSuppliersCount: createdSuppliers.length,
    reusedSuppliersCount,
    createdBatchesCount,
    createdSuppliers,
    failedRows,
    branchId,
    branchName,
  };
}

export function buildTemplateWorkbookBuffer(): Buffer {
  const sampleRows = [
    {
      'Product Name': 'Bhagavad-gita As It Is (Deluxe Hardcover)',
      'Product Code / SKU': 'BOOK-BG-DELUXE-01',
      Category: 'Books & Scriptures',
      Subcategory: 'Vedic Classics',
      Description: 'Hardcover Deluxe Edition with full-color illustrations.',
      'Unit of Measurement': 'PCS',
      'Purchase Price': 240,
      'Selling Price': 450,
      'GST / Tax': 0,
      'HSN Code': '4901',
      'Vendor / Supplier Name': 'BBT South India Publishing',
      'Supplier ID / Code': 'SUP-1001',
      'Supplier Contact Details': '',
      Phone: '',
      Email: '',
      GSTIN: '',
      'Opening Stock': 50,
      'Min Stock': 10,
      'Warehouse Zone': 'Zone A — Main Retail Floor',
    },
    {
      'Product Name': 'Organic Vrindavan Tulasi Mala (108 Beads)',
      'Product Code / SKU': 'MALA-TUL-108-NEW',
      Category: 'Japa Malas & Beads',
      Subcategory: 'Prayer Beads',
      Description: 'Hand-carved sacred Tulasi wood japa mala.',
      'Unit of Measurement': 'PCS',
      'Purchase Price': 95,
      'Selling Price': 220,
      'GST / Tax': 5,
      'HSN Code': '4420',
      'Vendor / Supplier Name': 'Mathura Sacred Beads Collective',
      'Supplier ID / Code': '',
      'Supplier Contact Details': 'Raghav Das | +91 98112 34567 | sales@mathurabeads.in | 09AABCM4421K1Z5',
      Phone: '+91 98112 34567',
      Email: 'sales@mathurabeads.in',
      GSTIN: '09AABCM4421K1Z5',
      'Opening Stock': 120,
      'Min Stock': 20,
      'Warehouse Zone': 'Zone B — Spiritual Crafts',
    },
  ];

  const instructionsRows = [
    { Column: 'Product Name', Required: 'Yes', Notes: 'Display title for Product Catalog & POS.' },
    { Column: 'Product Code / SKU', Required: 'Yes', Notes: 'Unique SKU identifier.' },
    { Column: 'Category', Required: 'Recommended', Notes: 'Catalog category (defaults to General Merchandise).' },
    { Column: 'Subcategory', Required: 'Optional', Notes: 'Granular subcategory tag.' },
    { Column: 'Unit of Measurement', Required: 'Optional', Notes: 'PCS, KG, BOX, SET, LTR, etc. (default PCS).' },
    { Column: 'Purchase Price', Required: 'Yes', Notes: 'Unit procurement cost (>= 0).' },
    { Column: 'Selling Price', Required: 'Yes', Notes: 'Retail selling price (> 0).' },
    { Column: 'GST / Tax', Required: 'Optional', Notes: 'GST percentage 0–100 (default 5).' },
    { Column: 'HSN Code', Required: 'Optional', Notes: 'HSN/SAC tax code.' },
    { Column: 'Vendor / Supplier Name', Required: 'Recommended', Notes: 'Matched against existing suppliers or auto-created.' },
    { Column: 'Supplier Contact Details', Required: 'For new vendors', Notes: 'Supports combined text e.g. Name | Phone | Email | GSTIN, or separate Phone/Email/GSTIN columns.' },
    { Column: 'Opening Stock', Required: 'Optional', Notes: 'Creates initial inventory batch & movement when > 0.' },
  ];

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.json_to_sheet(sampleRows);
  const ws2 = XLSX.utils.json_to_sheet(instructionsRows);
  XLSX.utils.book_append_sheet(wb, ws1, 'Bulk_Product_Import');
  XLSX.utils.book_append_sheet(wb, ws2, 'Column_Instructions');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function buildErrorReportWorkbookBuffer(
  items: { rowNumber: number; sku: string; name: string; supplier?: string; reason: string }[]
): Buffer {
  const safeRows = items.map(it => ({
    'Row #': it.rowNumber,
    SKU: sanitizeSpreadsheetCell(it.sku),
    'Product Name': sanitizeSpreadsheetCell(it.name),
    Supplier: sanitizeSpreadsheetCell(it.supplier || ''),
    'Error / Flag Reason': sanitizeSpreadsheetCell(it.reason),
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(safeRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Import_Error_Report');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
