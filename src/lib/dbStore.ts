import {
  Branch,
  Product,
  MaterialInwardNote,
  POSOrder,
  SalesEvent,
  SystemSettings,
  AuditLog,
  StockMovement,
  SalesTag,
  UserProfile,
  WarehouseZone,
  EventAllocation,
  EventTransaction,
  InventoryBatch,
  CategoryItem,
  Supplier
} from '../types';

interface MemoryDbStore {
  branches: Branch[];
  products: Product[];
  suppliers: Supplier[];
  inwardNotes: MaterialInwardNote[];
  orders: POSOrder[];
  events: SalesEvent[];
  settings: SystemSettings | null;
  auditLogs: AuditLog[];
  stockMovements: StockMovement[];
  salesTags: SalesTag[];
  users: UserProfile[];
  zones: WarehouseZone[];
  eventAllocations: EventAllocation[];
  eventTransactions: EventTransaction[];
  barcodeRecords: any[];
  batches: InventoryBatch[];
  categories: CategoryItem[];
  discountLedger: any[];
}

const globalForMemoryDb = globalThis as unknown as {
  __iskconMemoryDb?: MemoryDbStore;
};

const store: MemoryDbStore = globalForMemoryDb.__iskconMemoryDb ?? {
  branches: [],
  products: [],
  suppliers: [],
  inwardNotes: [],
  orders: [],
  events: [],
  settings: null,
  auditLogs: [],
  stockMovements: [],
  salesTags: [],
  users: [],
  zones: [],
  eventAllocations: [],
  eventTransactions: [],
  barcodeRecords: [],
  batches: [],
  categories: [],
  discountLedger: []
};

if (!globalForMemoryDb.__iskconMemoryDb) {
  globalForMemoryDb.__iskconMemoryDb = store;
}

// Central in-memory DB store singleton for Next.js API Routes fallback when DATABASE_URL is absent
export class MemoryDb {
  static get branches(): Branch[] { return store.branches; }
  static set branches(v: Branch[]) { store.branches = v; }

  static get products(): Product[] { return store.products; }
  static set products(v: Product[]) { store.products = v; }

  static get suppliers(): Supplier[] { return store.suppliers; }
  static set suppliers(v: Supplier[]) { store.suppliers = v; }

  static get inwardNotes(): MaterialInwardNote[] { return store.inwardNotes; }
  static set inwardNotes(v: MaterialInwardNote[]) { store.inwardNotes = v; }

  static get orders(): POSOrder[] { return store.orders; }
  static set orders(v: POSOrder[]) { store.orders = v; }

  static get events(): SalesEvent[] { return store.events; }
  static set events(v: SalesEvent[]) { store.events = v; }

  static get settings(): SystemSettings | null { return store.settings; }
  static set settings(v: SystemSettings | null) { store.settings = v; }

  static get auditLogs(): AuditLog[] { return store.auditLogs; }
  static set auditLogs(v: AuditLog[]) { store.auditLogs = v; }

  static get stockMovements(): StockMovement[] { return store.stockMovements; }
  static set stockMovements(v: StockMovement[]) { store.stockMovements = v; }

  static get salesTags(): SalesTag[] { return store.salesTags; }
  static set salesTags(v: SalesTag[]) { store.salesTags = v; }

  static get users(): UserProfile[] { return store.users; }
  static set users(v: UserProfile[]) { store.users = v; }

  static get zones(): WarehouseZone[] { return store.zones; }
  static set zones(v: WarehouseZone[]) { store.zones = v; }

  static get eventAllocations(): EventAllocation[] { return store.eventAllocations; }
  static set eventAllocations(v: EventAllocation[]) { store.eventAllocations = v; }

  static get eventTransactions(): EventTransaction[] { return store.eventTransactions; }
  static set eventTransactions(v: EventTransaction[]) { store.eventTransactions = v; }

  static get barcodeRecords(): any[] { return store.barcodeRecords; }
  static set barcodeRecords(v: any[]) { store.barcodeRecords = v; }

  static get batches(): InventoryBatch[] { return store.batches; }
  static set batches(v: InventoryBatch[]) { store.batches = v; }

  static get categories(): CategoryItem[] { return store.categories; }
  static set categories(v: CategoryItem[]) { store.categories = v; }

  static get discountLedger(): any[] { return store.discountLedger; }
  static set discountLedger(v: any[]) { store.discountLedger = v; }
}
