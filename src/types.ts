export type ModuleType =
  | 'dashboard'
  | 'products'
  | 'inward'
  | 'suppliers'
  | 'inventory'
  | 'branch_transfer'
  | 'stock_audit'
  | 'warehouse_config'
  | 'barcode'
  | 'pos'
  | 'events'
  | 'discount_ledger'
  | 'reports'
  | 'settings'
  | 'users'
  | 'audit'
  | 'recycle_bin';

export type SupplierPaymentTerms = 'Net 15' | 'Net 30' | 'Net 45' | 'Net 60' | 'Advance' | 'COD';

export interface CategoryItem {
  id: string;
  name: string;
  description?: string;
  branchId?: string;
  branchName?: string;
  createdAt?: string;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  category: string;
  contactPerson: string;
  phone: string;
  email: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  gstin?: string;
  pan?: string;
  paymentTerms: SupplierPaymentTerms;
  rating: number; // 1 to 5
  status: 'active' | 'inactive';
  bankName?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
  notes?: string;
  createdAt?: string;
  branchId?: string;
  branchName?: string;
}

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'discontinued' | 'Pending Stock Receipt';

export interface Branch {
  id: string;
  code: string;
  name: string;
  location: string;
  city: string;
  state: string;
  phone?: string;
  email?: string;
  managerName?: string;
  status?: 'active' | 'inactive';
  isMain?: boolean;
  isActive?: boolean;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  subcategory?: string;
  unit?: string;
  price: number;
  cost: number;
  stock: number;
  minStock: number;
  warehouseZone: string;
  warehouseId?: string;
  warehouseName?: string;
  rackId?: string;
  rackName?: string;
  rackCode?: string;
  batchNo: string;
  barcode: string;
  imageUrl: string;
  status: StockStatus;
  lastUpdated: string;
  supplier: string;
  supplierId?: string;
  rating: number;
  description?: string;
  tags?: string[];
  taxRate?: number; // GST percentage e.g. 0, 5, 12, 18, 28
  hsnCode?: string;
  branchId?: string;
  branchName?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
  stallAllocation?: {
    stallId?: string;
    stallName?: string;
    allocatedQty: number;
    soldQty: number;
    remainingQty: number;
  };
}

export interface InventoryBatch {
  id: string;
  sku: string;
  batchNo: string;
  receivedDate: string;
  edition?: string;
  costPrice: number;
  sellingPrice: number;
  totalQuantity: number;
  remainingQuantity: number;
  warehouseZone?: string;
  warehouseId?: string;
  warehouseName?: string;
  rackId?: string;
  rackName?: string;
  rackCode?: string;
  status: 'in_stock' | 'low_stock' | 'out_of_stock';
  grnNumber?: string;
  branchId?: string;
  branchName?: string;
  createdAt?: string;
}

export interface InwardItem {
  id: string;
  sku: string;
  name: string;
  category?: string;
  unit?: string;
  quantity: number;
  unitCost: number;
  sellingPrice?: number; // Retail sales price entered during inward
  batchNo: string;
  expiryDate: string;
  taxRate: number; // GST percentage e.g., 5 or 12 or 18
  total: number;
  warehouseId?: string;
  warehouseName?: string;
  rackId?: string;
  rackName?: string;
  rackCode?: string;
}

export interface MaterialInwardNote {
  id: string;
  grnNumber: string;
  poNumber: string;
  vendorName: string;
  invoiceDate: string;
  warehouse: string;
  warehouseId?: string;
  warehouseName?: string;
  items: InwardItem[];
  status: 'completed' | 'draft' | 'pending_qc';
  totalValue: number;
  receivedBy: string;
  timestamp: string;
  notes?: string;
  branchId?: string;
  branchName?: string;
  createdBy?: string;
  createdDateTime?: string;
  lastUpdatedBy?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
}

export interface WarehouseRack {
  id: string;
  warehouseId: string;
  name: string;
  code: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface WarehouseZone {
  id: string;
  name: string;
  code: string;
  warehouseName?: string;
  capacity: number; // in pallet slots or units
  currentOccupancy: number;
  tempType: 'ambient' | 'cold' | 'secure_cage' | 'quarantine';
  manager: string;
  activeSKUs: number;
  description: string;
  aislesCount?: number;
  shelvesPerAisle?: number;
  location?: string;
  branchId?: string;
  branchName?: string;
  racks?: WarehouseRack[];
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
}

export type BarcodeFormat = 'code128' | 'ean13' | 'qr';
export type BarcodeLabelTemplate = 'retail_tag_1x2' | 'shelf_label_2x3' | 'jewelry_hangtag' | 'box_shipping_4x6';

export interface BarcodeRecord {
  id: string;
  sku: string;
  productName: string;
  barcodeValue: string;
  format: BarcodeFormat;
  template: BarcodeLabelTemplate;
  generatedAt: string;
  batchNo: string;
  batchId?: string;
  grnNumber?: string;
  purchaseCost?: number;
  sellingPrice?: number;
  printCount: number;
  branchId?: string;
  branchName?: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
  discountPercent: number;
  customNote?: string;
  batchId?: string;
  batchNumber?: string;
  costPrice?: number;
  sellingPrice?: number;
}

export interface SalesTag {
  id: string;
  name: string;
  discount: number; // percentage (0 to 100) or flat INR when type === 'flat'
  type?: 'percentage' | 'flat';
  isCustom?: boolean;
  isDefault?: boolean;
  badgeColor?: string;
  category?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type PaymentMethod = 'cash' | 'upi' | 'card' | 'split' | 'apple_pay';

export interface POSOrder {
  id: string;
  orderNumber: string;
  items: CartItem[];
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  total: number;
  paymentMethod: PaymentMethod;
  timestamp: string;
  cashierName: string;
  customerPhone?: string;
  customerName?: string;
  salesTag?: string;
  upiId?: string;
  terminal?: string;
  branchId?: string;
  branchName?: string;
  stallId?: string;
  stallName?: string;
  eventId?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
}

export interface EventStall {
  id: string;
  eventId?: string;
  stallName: string;
  managerId?: string;
  managerName: string;
  managerContact: string;
  managerEmail: string;
  locationSpot?: string;
}

export interface SalesEvent {
  id: string;
  name: string;
  type: 'clearance' | 'flash_sale' | 'seasonal' | 'vip_exclusive' | 'stall_booth' | 'book_fair';
  startDate: string;
  endDate: string;
  status: 'active' | 'upcoming' | 'ended';
  targetRevenue: number;
  currentRevenue: number;
  allocatedSKUs: number;
  discountRule: string;
  description: string;
  bannerColor: string;
  stallLocation?: string;
  managerName?: string;
  booksSoldQty?: number;
  booksSoldRevenue?: number;
  giftsSoldQty?: number;
  giftsSoldRevenue?: number;
  branchId?: string;
  branchName?: string;
  stalls?: EventStall[];
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
}

export interface StockMovement {
  id: string;
  type: 'inward_grn' | 'pos_sale' | 'zone_transfer' | 'shrinkage_adjustment' | 'branch_transfer_out' | 'branch_transfer_in';
  sku: string;
  productName: string;
  qtyDelta: number;
  fromZone?: string;
  toZone?: string;
  warehouseId?: string;
  warehouseName?: string;
  rackId?: string;
  rackName?: string;
  rackCode?: string;
  fromRackName?: string;
  toRackName?: string;
  timestamp: string;
  operator: string;
  referenceNo: string;
  batchNo?: string;
  branchId?: string;
  branchName?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: 'alert' | 'success' | 'warning' | 'info';
  timestamp: string;
  read: boolean;
  linkModule?: ModuleType;
}

export type UserRole =
  | 'Super Admin'
  | 'Branch Admin'
  | 'Store Manager'
  | 'Store Executive'
  | 'Event Staff / Stall Manager'
  | 'Warehouse Manager'
  | 'Lead Cashier'
  | 'Cashier'
  | 'Administrator'
  | 'System Admin';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatar: string;
  branch: string;
  branchId?: string;
  accessibleBranchIds?: string[];
  shift: string;
  isActive: boolean;
  permissions: ModuleType[];
  password?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
}

export type RecycleItemType =
  | 'warehouse'
  | 'product'
  | 'supplier'
  | 'category'
  | 'branch'
  | 'sales_tag'
  | 'user'
  | 'event'
  | 'inward'
  | 'order';

export interface RecycleBinItem {
  id: string;
  recycleBinId?: string;
  type: RecycleItemType;
  name: string;
  codeOrSku: string;
  categoryOrRole: string;
  deletedAt: string;
  deletedBy: string;
  details?: string;
  originalData: any;
}

export interface SystemSettings {
  logoUrl?: string;
  orgName: string;
  appTitle: string;
  brandingColor: string;
  currencySymbol: string;
  taxId?: string;
  address?: string;
  phone?: string;
  email?: string;
}

export interface AuditLog {
  id: string;
  userId?: string;
  staffName: string;
  role: string;
  branch?: string;
  branchId?: string;
  action: string;
  module: string;
  referenceNo?: string;
  details?: string;
  timestamp: string; // ISO string or local date-time
}

export interface EventAllocation {
  id: string;
  eventId: string;
  sku: string;
  productName: string;
  category: string;
  allocatedQty: number;
  soldQty: number;
  damagedQty: number;
  returnedQty: number;
  price: number;
  regularPrice?: number;
  stallMemberDiscount?: number;
  stallMemberPurchasePrice?: number;
  stallId?: string;
  stallName?: string;
  managerId?: string;
  managerEmail?: string;
  productBarcode?: string;
  productImageUrl?: string;
  taxRate?: number;
  eventName?: string;
  eventStatus?: string;
}

export interface EventTransaction {
  id: string;
  eventId: string;
  orderNumber: string;
  items: { sku: string; name: string; quantity: number; price: number; discountPercent: number; total: number }[];
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  total: number;
  paymentMethod: 'cash' | 'upi';
  timestamp: string;
  cashierName: string;
}

export type BranchTransferStatus =
  | 'Pending'
  | 'Approved'
  | 'Rejected'
  | 'Dispatched'
  | 'Partially Received'
  | 'Received'
  | 'Cancelled';

export interface BranchTransferItem {
  id: string;
  transferId: string;
  productId: string;
  sku: string;
  productName: string;
  category?: string;
  unit?: string;
  sourceBatchId: string;
  batchNo: string;
  sourceZone?: string;
  grnNumber?: string;
  availableQty: number;
  transferQty: number;
  dispatchedQty: number;
  receivedQty: number;
  costPrice: number;
  sellingPrice: number;
  destinationBatchId?: string;
  destinationZone?: string;
  remarks?: string;
}

export interface BranchTransferLog {
  id: string;
  transferId: string;
  action: string;
  fromStatus?: string;
  toStatus: string;
  actorId?: string;
  actorName: string;
  actorRole?: string;
  actorBranchId?: string;
  notes?: string;
  createdAt: string;
}

export interface BranchTransfer {
  id: string;
  transferNumber: string;
  sourceBranchId: string;
  sourceBranchName: string;
  destinationBranchId: string;
  destinationBranchName: string;
  transferDate: string;
  status: BranchTransferStatus;
  remarks?: string;
  rejectionReason?: string;
  totalProducts: number;
  totalQuantity: number;
  totalDispatchedQty: number;
  totalReceivedQty: number;
  createdById?: string;
  createdByName: string;
  createdByRole?: string;
  approvedById?: string;
  approvedByName?: string;
  approvedAt?: string;
  rejectedById?: string;
  rejectedByName?: string;
  rejectedAt?: string;
  dispatchedById?: string;
  dispatchedByName?: string;
  dispatchedAt?: string;
  receivedById?: string;
  receivedByName?: string;
  receivedAt?: string;
  cancelledById?: string;
  cancelledByName?: string;
  cancelledAt?: string;
  createdAt: string;
  updatedAt: string;
  items: BranchTransferItem[];
  logs: BranchTransferLog[];
}


