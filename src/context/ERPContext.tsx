'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  ModuleType,
  Branch,
  Product,
  MaterialInwardNote,
  WarehouseZone,
  WarehouseRack,
  POSOrder,
  SalesEvent,
  StockMovement,
  NotificationItem,
  UserProfile,
  BarcodeRecord,
  CartItem,
  SalesTag,
  InventoryBatch,
  SystemSettings,
  AuditLog,
  RecycleBinItem,
  RecycleItemType,
  Supplier,
  InwardItem,
  EventAllocation,
  EventStall,
  CategoryItem
} from '../types';
import { GLOBAL_ALL_BRANCHES, isSuperAdmin, isBranchAdmin, isEventStaff, getDefaultPermissionsForRole } from '../lib/authUtils';
import { isProductInZone, allocateFifoCartItems, getActiveBatchPrice, getActiveBatch } from '../lib/warehouseUtils';
import { generateEan13Barcode } from '../lib/barcodeUtils';

const EMPTY_USER: UserProfile = {
  id: '',
  name: '',
  email: '',
  role: 'Store Executive',
  avatar: '',
  branch: '',
  branchId: '',
  accessibleBranchIds: [],
  shift: '',
  isActive: false,
  permissions: [],
};

const EMPTY_BRANCH: Branch = {
  id: '',
  code: '',
  name: 'No Branch Selected',
  location: '',
  city: '',
  state: '',
  isActive: false,
};

function sanitizeUserForClient(u: any): UserProfile {
  if (!u || typeof u !== 'object') return EMPTY_USER;
  const { password: _omit, ...rest } = u;
  return rest as UserProfile;
}

interface ERPContextType {
  activeModule: ModuleType | 'audit';
  setActiveModule: (mod: ModuleType | 'audit', updateUrl?: boolean) => void;
  branches: Branch[];
  currentBranch: Branch;
  setCurrentBranch: (branch: Branch) => void;
  addBranch: (branch: Omit<Branch, 'id'>) => Promise<Branch | null>;
  updateBranch: (id: string, updates: Partial<Branch>) => Promise<Branch | null>;
  deleteBranch: (id: string) => Promise<boolean>;
  refreshBranches: () => Promise<Branch[]>;
  userAccessibleBranches: (targetUser?: UserProfile) => Branch[];
  products: Product[];
  addProduct: (product: Omit<Product, 'id'>) => void;
  updateProduct: (id: string, updates: Partial<Product> & { syncActiveBatchPrice?: boolean }) => void;
  deleteProduct: (id: string) => void;
  refreshProducts: () => Promise<Product[]>;
  categories: CategoryItem[];
  addCategory: (data: Partial<CategoryItem>) => Promise<CategoryItem>;
  deleteCategory: (id: string) => Promise<boolean>;
  inwardNotes: MaterialInwardNote[];
  addInwardNote: (note: Omit<MaterialInwardNote, 'id'>) => Promise<void> | void;
  updateInwardNote: (id: string, updates: Partial<MaterialInwardNote>) => Promise<void>;
  deleteInwardNote: (id: string) => Promise<void>;
  suppliers: Supplier[];
  setSuppliers: React.Dispatch<React.SetStateAction<Supplier[]>>;
  addSupplier: (supplier: Omit<Supplier, 'id' | 'createdAt' | 'code'> & { id?: string; code?: string }) => Supplier;
  updateSupplier: (id: string, updates: Partial<Supplier>) => void;
  deleteSupplier: (id: string) => void;
  refreshSuppliers: () => Promise<Supplier[]>;
  batches: InventoryBatch[];
  setBatches: React.Dispatch<React.SetStateAction<InventoryBatch[]>>;
  refreshBatches: () => Promise<InventoryBatch[]>;
  updateBatchPricing: (batchId: string, updates: { sellingPrice?: number; costPrice?: number; edition?: string }) => Promise<InventoryBatch | null>;
  zones: WarehouseZone[];
  fetchNextZoneCode: () => Promise<string | null>;
  addZone: (zone: Omit<WarehouseZone, 'id' | 'currentOccupancy' | 'activeSKUs' | 'racks'> & { id?: string; racks?: Array<{ name: string; code: string; description?: string }> }) => Promise<WarehouseZone | null>;
  updateZone: (id: string, updates: Partial<WarehouseZone>) => Promise<WarehouseZone | null>;
  deleteZone: (id: string) => Promise<boolean>;
  addWarehouseRack: (warehouseId: string, rack: { name: string; code: string; description?: string }) => Promise<WarehouseRack | null>;
  updateWarehouseRack: (rackId: string, updates: { name?: string; code?: string; description?: string }) => Promise<WarehouseRack | null>;
  deleteWarehouseRack: (warehouseId: string, rackId: string) => Promise<boolean>;
  orders: POSOrder[];
  addOrder: (order: Omit<POSOrder, 'id'>) => void;
  transferStock: (sku: string, fromZone: string, toZone: string, qty: number, batchNo: string, refNo: string) => void;
  adjustStock: (sku: string, zone: string, qtyDelta: number, batchNo: string, reason: string, refNo: string) => void;
  events: SalesEvent[];
  addEvent: (event: Omit<SalesEvent, 'id' | 'currentRevenue' | 'booksSoldQty' | 'booksSoldRevenue' | 'giftsSoldQty' | 'giftsSoldRevenue'>) => void | Promise<void>;
  updateEvent: (id: string, updates: Partial<SalesEvent>) => void | Promise<void>;
  deleteEvent: (id: string) => void | Promise<void>;
  setEvents: React.Dispatch<React.SetStateAction<SalesEvent[]>>;
  allocations: EventAllocation[];
  setAllocations: React.Dispatch<React.SetStateAction<EventAllocation[]>>;
  fetchAllocations: (eventId?: string) => Promise<EventAllocation[]>;
  recordStallSale: (stallId: string, sku: string, quantity: number, orderTotal?: number, isBook?: boolean) => Promise<void>;
  activeStall: EventStall | null;
  setActiveStall: (stall: EventStall | null) => void;
  isStallRestricted: boolean;
  movements: StockMovement[];
  notifications: NotificationItem[];
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  barcodes: BarcodeRecord[];
  addBarcodeRecord: (record: Omit<BarcodeRecord, 'id'>) => void;
  salesTags: SalesTag[];
  addSalesTag: (tag: Omit<SalesTag, 'id'>) => Promise<SalesTag | null>;
  updateSalesTag: (tag: SalesTag) => Promise<SalesTag | null>;
  deleteSalesTag: (id: string) => Promise<boolean>;
  refreshSalesTags: () => Promise<SalesTag[]>;
  user: UserProfile;
  users: UserProfile[];
  addUser: (newUser: Omit<UserProfile, 'id'>) => Promise<UserProfile | null>;
  updateUser: (id: string, updates: Partial<UserProfile>) => Promise<UserProfile | null>;
  deleteUser: (id: string) => Promise<boolean>;
  cart: CartItem[];
  addToCart: (product: Product, quantity?: number, batchId?: string) => void;
  removeFromCart: (productId: string, batchId?: string) => void;
  updateCartQuantity: (productId: string, quantity: number, batchId?: string) => void;
  updateCartDiscount: (productId: string, discount: number) => void;
  clearCart: () => void;
  isSearchModalOpen: boolean;
  setIsSearchModalOpen: (open: boolean) => void;
  theme: 'light' | 'dark' | 'system';
  setTheme: (theme: 'light' | 'dark' | 'system') => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;
  quickNotification: (title: string, message: string, type?: 'alert' | 'success' | 'warning' | 'info') => void;
  isAuthenticated: boolean;
  login: (email: string, pass: string, branchId?: string, overrideUser?: UserProfile, authToken?: string) => Promise<boolean>;
  logout: () => void;
  refreshUsers: (userList?: UserProfile[]) => Promise<UserProfile[]>;
  resetUserPassword: (email: string, newPass: string, securityPin?: string) => Promise<boolean>;
  settings: SystemSettings;
  updateSettings: (updates: Partial<SystemSettings>) => Promise<void>;
  auditLogs: AuditLog[];
  logActivity: (action: string, module: string, referenceNo?: string, details?: string) => Promise<void>;
  recycleBinItems: RecycleBinItem[];
  fetchRecycleBin: () => Promise<void>;
  restoreItem: (type: RecycleItemType, id: string) => Promise<boolean>;
  permanentDeleteItem: (type: RecycleItemType, id: string) => Promise<boolean>;
  emptyRecycleBin: (type?: RecycleItemType) => Promise<boolean>;
  getAuthHeaders: (extra?: Record<string, string>) => Record<string, string>;
  refreshAuditData: () => Promise<void>;
  isInitialLoading: boolean;
}

const ERPContext = createContext<ERPContextType | undefined>(undefined);

export const ERPProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeModule, setActiveModuleState] = useState<ModuleType | 'audit'>(() => {
    if (typeof window !== 'undefined') {
      const storedUserStr = localStorage.getItem('iskcon_erp_user');
      if (storedUserStr) {
        try {
          const parsedUser = JSON.parse(storedUserStr);
          if (parsedUser?.role === 'Event Staff / Stall Manager' || isEventStaff(parsedUser)) {
            const path = window.location.pathname.replace(/^\//, '');
            if (path === 'pos' || path === 'events') return path as ModuleType;
            return 'events';
          }
        } catch (e) {}
      }
      const path = window.location.pathname.replace(/^\//, '');
      const validModules: (ModuleType | 'audit')[] = ['dashboard', 'products', 'inward', 'suppliers', 'inventory', 'branch_transfer', 'stock_audit', 'warehouse_config', 'pos', 'barcode', 'events', 'discount_ledger', 'reports', 'users', 'settings', 'audit', 'recycle_bin'];
      if (validModules.includes(path as ModuleType | 'audit')) {
        return path as ModuleType | 'audit';
      }
    }
    return 'dashboard';
  });

  // Route-based URL history navigation sync
  const setActiveModule = (mod: ModuleType | 'audit', updateUrl: boolean = true) => {
    setActiveModuleState(mod);
    setMobileMenuOpen(false);
    if (updateUrl && typeof window !== 'undefined') {
      const targetPath = mod === 'dashboard' ? '/' : `/${mod}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ module: mod }, '', targetPath);
      }
    }
  };

  // Listen to browser Back/Forward navigation (popstate)
  useEffect(() => {
    const handlePopState = () => {
      if (typeof window === 'undefined') return;
      const path = window.location.pathname.replace(/^\//, '');
      const validModules: (ModuleType | 'audit')[] = ['dashboard', 'products', 'inward', 'suppliers', 'inventory', 'branch_transfer', 'stock_audit', 'warehouse_config', 'pos', 'barcode', 'events', 'discount_ledger', 'reports', 'users', 'settings', 'audit', 'recycle_bin'];
      if (validModules.includes(path as ModuleType | 'audit')) {
        setActiveModuleState(path as ModuleType | 'audit');
      } else {
        setActiveModuleState('dashboard');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const [settings, setSettings] = useState<SystemSettings>({
    orgName: 'ISKCON Retail',
    appTitle: 'ISKCON Retail ERP',
    brandingColor: '#D97706',
    currencySymbol: '₹',
    taxId: '',
    address: '',
    phone: '',
    email: '',
    logoUrl: '',
  });

  useEffect(() => {
    let active = true;
    const fetchSettings = async () => {
      try {
        const res = await fetch('/api/settings', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (active && data.success && data.settings) {
          setSettings(data.settings);
        }
      } catch (err) {
        if (active) {
          console.warn('Error fetching settings from PostgreSQL:', err);
        }
      }
    };
    fetchSettings();
    return () => {
      active = false;
    };
  }, []);

  const updateSettings = async (updates: Partial<SystemSettings>) => {
    const previous = settings;
    const newSettings = { ...settings, ...updates };
    setSettings(newSettings);
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setSettings(previous);
        quickNotification('Settings Update Failed', data?.error || 'Could not save settings to PostgreSQL.', 'alert');
        return;
      }
      if (data.settings) {
        setSettings(data.settings);
      }
      quickNotification('Branding Updated', 'Organization configuration has been saved to PostgreSQL.', 'success');
    } catch (err: any) {
      setSettings(previous);
      console.error('Error updating settings:', err);
      quickNotification('Settings Update Failed', err?.message || 'Could not reach PostgreSQL.', 'alert');
    }
  };

  const [isDbMode, setIsDbMode] = useState(false);

  // Branch management states (strictly populated from PostgreSQL)
  const [branches, setBranches] = useState<Branch[]>([]);

  const [currentBranch, setCurrentBranchState] = useState<Branch>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('iskcon_erp_current_branch');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (parsed && parsed.id) return parsed;
        } catch (e) {}
      }
    }
    return EMPTY_BRANCH;
  });

  const setCurrentBranch = (branch: Branch) => {
    if (user && !isSuperAdmin(user)) {
      const allowed = userAccessibleBranches(user);
      const isAllowed = allowed.some(b => b.id === branch.id || (b.code && b.code === branch.code));
      if (!isAllowed) {
        quickNotification('Access Denied', `You do not have permission to switch to "${branch.name}". Your access is restricted to your assigned operating branch.`, 'alert');
        return;
      }
    }
    setCurrentBranchState(branch);
    if (typeof window !== 'undefined') {
      localStorage.setItem('iskcon_erp_current_branch', JSON.stringify(branch));
    }
    quickNotification('Branch Switched', `Active workspace switched to "${branch.name}" (${branch.code}).`, 'info');
  };

  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const activeFetchIdRef = React.useRef<number>(0);
  const hasSyncedUsersFromServerRef = React.useRef<boolean>(false);
  const sessionTokenRef = React.useRef<string | null>(null);
  if (typeof window !== 'undefined' && sessionTokenRef.current === null) {
    sessionTokenRef.current = localStorage.getItem('iskcon_erp_token');
  }

  const authHeaders = React.useCallback((extra?: Record<string, string>): Record<string, string> => {
    const headers: Record<string, string> = { ...(extra || {}) };
    if (!sessionTokenRef.current && typeof window !== 'undefined') {
      sessionTokenRef.current = localStorage.getItem('iskcon_erp_token');
    }
    if (sessionTokenRef.current) {
      headers['Authorization'] = `Bearer ${sessionTokenRef.current}`;
    }
    return headers;
  }, []);

  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [allInwardNotes, setAllInwardNotes] = useState<MaterialInwardNote[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [batches, setBatches] = useState<InventoryBatch[]>([]);
  const [allZones, setAllZones] = useState<WarehouseZone[]>([]);
  const [allOrders, setAllOrders] = useState<POSOrder[]>([]);
  const [allEvents, setAllEvents] = useState<SalesEvent[]>([]);
  const [allMovements, setAllMovements] = useState<StockMovement[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [allocations, setAllocations] = useState<EventAllocation[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [barcodes, setBarcodes] = useState<BarcodeRecord[]>([]);
  const [salesTags, setSalesTags] = useState<SalesTag[]>([]);

  const [user, setUser] = useState<UserProfile>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('iskcon_erp_user');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (parsed && parsed.name) {
            const isEventUser = parsed.role === 'Event Staff / Stall Manager' || isEventStaff(parsed);
            const perms = Array.isArray(parsed.permissions) && parsed.permissions.length > 0
              ? [...parsed.permissions]
              : (getDefaultPermissionsForRole(parsed.role) as ModuleType[]);

            const updatedUser = sanitizeUserForClient({
              ...parsed,
              permissions: isEventUser ? perms.filter(p => p === 'events' || p === 'pos') : perms
            });
            localStorage.setItem('iskcon_erp_user', JSON.stringify(updatedUser));
            return updatedUser;
          }
        } catch (e) {}
      }
    }
    return EMPTY_USER;
  });
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);

  const userRef = React.useRef(user);
  userRef.current = user;

  const [activeStall, setActiveStall] = useState<EventStall | null>(null);
  const [isStallRestricted, setIsStallRestricted] = useState<boolean>(false);

  const isUserAssignedToEvent = React.useCallback((evt: SalesEvent, targetUser?: UserProfile | null): boolean => {
    if (!evt || !targetUser) return false;
    const uid = (targetUser.id || '').trim();
    const uemail = (targetUser.email || '').trim().toLowerCase();
    if (!uid && !uemail) return false;
    return (evt.stalls || []).some(s =>
      (uid && s.managerId && s.managerId.trim() === uid) ||
      (uemail && s.managerEmail && s.managerEmail.trim().toLowerCase() === uemail)
    );
  }, []);

  // Strict & Robust Branch Matcher
  const isItemInActiveBranch = React.useCallback((item: any, branch: Branch): boolean => {
    if (!item || !branch) return false;
    // Super Admin combined global data view override
    if (branch.id === 'all-branches' || branch.id === 'all' || branch.code === 'GLOBAL' || branch.id === 'branch-all') {
      return true;
    }
    if (item.branchId === branch.id || item.branchId === branch.code || item.branchId === 'all-branches') return true;

    const sku = (item.sku || '').toUpperCase();
    const bName = (item.branchName || '').toLowerCase();
    const zone = (item.warehouseZone || item.warehouse || '').toLowerCase();

    if (branch.id === 'branch-bangalore' || branch.code === 'BLR-SK-05' || branch.code === 'BLR-05') {
      return sku.startsWith('BLR-') || bName.includes('bangalore') || zone.includes('bangalore') || item.branchId === 'branch-bangalore' || item.branchId === 'BLR-05';
    }
    if (branch.id === 'branch-mangalore' || branch.code === 'IXE-JM-06' || branch.code === 'IXE-06') {
      return sku.startsWith('MGL-') || bName.includes('mangalore') || zone.includes('mangalore') || item.branchId === 'branch-mangalore' || item.branchId === 'IXE-06';
    }
    if (branch.id === 'branch-vrindavan-store' || branch.code === 'VRN-KB-02') {
      return sku.startsWith('VRN-') || bName.includes('vrindavan') || zone.includes('vrindavan');
    }
    if (branch.id === 'branch-mumbai-juhu' || branch.code === 'BOM-JH-03') {
      return sku.startsWith('BOM-') || bName.includes('mumbai') || zone.includes('mumbai') || zone.includes('juhu');
    }
    if (branch.id === 'branch-delhi-glory' || branch.code === 'DEL-GI-04') {
      return sku.startsWith('DEL-') || bName.includes('delhi') || zone.includes('delhi');
    }
    if (branch.id === 'branch-mayapur-hq') {
      if (item.branchId && item.branchId !== 'branch-mayapur-hq' && item.branchId !== branch.code) return false;
      if (sku.startsWith('BLR-') || sku.startsWith('MGL-') || sku.startsWith('VRN-') || sku.startsWith('BOM-') || sku.startsWith('DEL-')) return false;
      return true;
    }
    return false;
  }, []);

  const branchBatchSkus = React.useMemo(() => {
    const set = new Set<string>();
    for (const b of batches) {
      if (b.sku && isItemInActiveBranch(b, currentBranch)) {
        set.add(b.sku.trim().toUpperCase());
      }
    }
    return set;
  }, [batches, currentBranch, isItemInActiveBranch]);

  // Filtered collections strictly scoped to the active currentBranch (with stall-allocation, assigned-event, & branch-held batch bypass)
  const products = React.useMemo(() => {
    const isStaffUser = isEventStaff(user);
    const branchItems = allProducts.filter(p =>
      isStaffUser ||
      Boolean(p?.stallAllocation) ||
      isItemInActiveBranch(p, currentBranch) ||
      branchBatchSkus.has((p.sku || '').trim().toUpperCase())
    );
    const seen = new Set<string>();
    const deduplicated: Product[] = [];
    for (const p of branchItems) {
      const key = (p.sku || p.id).trim().toUpperCase();
      if (!seen.has(key)) {
        seen.add(key);
        deduplicated.push(p);
      }
    }
    return deduplicated;
  }, [allProducts, currentBranch, isItemInActiveBranch, branchBatchSkus, user]);

  const inwardNotes = React.useMemo(() => {
    return allInwardNotes.filter(n => isItemInActiveBranch(n, currentBranch));
  }, [allInwardNotes, currentBranch, isItemInActiveBranch]);

  const orders = React.useMemo(() => {
    if (isEventStaff(user)) return allOrders;
    return allOrders.filter(o => isItemInActiveBranch(o, currentBranch));
  }, [allOrders, currentBranch, isItemInActiveBranch, user]);

  const events = React.useMemo(() => {
    const isStaffUser = isEventStaff(user);
    return allEvents.filter(e => {
      if (isUserAssignedToEvent(e, user)) return true;
      if (isStaffUser) return false;
      return isItemInActiveBranch(e, currentBranch);
    });
  }, [allEvents, currentBranch, isItemInActiveBranch, user, isUserAssignedToEvent]);

  const zones = React.useMemo(() => {
    return allZones.filter(z => isItemInActiveBranch(z, currentBranch) || z.branchId === 'all-branches');
  }, [allZones, currentBranch, isItemInActiveBranch]);

  const movements = React.useMemo(() => {
    return allMovements.filter(m => isItemInActiveBranch(m, currentBranch));
  }, [allMovements, currentBranch, isItemInActiveBranch]);

  // Backward compatibility setters that operate on master collections with deduplication
  const setProducts = (action: React.SetStateAction<Product[]>) => {
    if (typeof action === 'function') {
      setAllProducts(prevAll => {
        const branchSubset = prevAll.filter(p => isItemInActiveBranch(p, currentBranch));
        const nonBranchSubset = prevAll.filter(p => !isItemInActiveBranch(p, currentBranch));
        const updatedBranchSubset = action(branchSubset);
        const combined = [...updatedBranchSubset, ...nonBranchSubset];
        const seen = new Set<string>();
        return combined.filter(p => {
          const key = (p.sku || p.id).trim().toUpperCase();
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      });
    } else {
      setAllProducts(prevAll => {
        const nonBranchSubset = prevAll.filter(p => !isItemInActiveBranch(p, currentBranch));
        const combined = [...action, ...nonBranchSubset];
        const seen = new Set<string>();
        return combined.filter(p => {
          const key = (p.sku || p.id).trim().toUpperCase();
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      });
    }
  };

  const setInwardNotes = (action: React.SetStateAction<MaterialInwardNote[]>) => {
    if (typeof action === 'function') {
      setAllInwardNotes(prevAll => {
        const branchSubset = prevAll.filter(n => isItemInActiveBranch(n, currentBranch));
        const nonBranchSubset = prevAll.filter(n => !isItemInActiveBranch(n, currentBranch));
        const updated = action(branchSubset);
        return [...updated, ...nonBranchSubset];
      });
    } else {
      setAllInwardNotes(prevAll => {
        const nonBranchSubset = prevAll.filter(n => !isItemInActiveBranch(n, currentBranch));
        return [...action, ...nonBranchSubset];
      });
    }
  };

  const setOrders = (action: React.SetStateAction<POSOrder[]>) => {
    if (typeof action === 'function') {
      setAllOrders(prevAll => {
        const branchSubset = prevAll.filter(o => isItemInActiveBranch(o, currentBranch));
        const nonBranchSubset = prevAll.filter(o => !isItemInActiveBranch(o, currentBranch));
        const updated = action(branchSubset);
        return [...updated, ...nonBranchSubset];
      });
    } else {
      setAllOrders(prevAll => {
        const nonBranchSubset = prevAll.filter(o => !isItemInActiveBranch(o, currentBranch));
        return [...action, ...nonBranchSubset];
      });
    }
  };

  const setEvents = (action: React.SetStateAction<SalesEvent[]>) => {
    const isStaffUser = isEventStaff(user);
    const inCurrentScope = (e: SalesEvent) =>
      isUserAssignedToEvent(e, user) || (!isStaffUser && isItemInActiveBranch(e, currentBranch));

    if (typeof action === 'function') {
      setAllEvents(prevAll => {
        const branchSubset = prevAll.filter(inCurrentScope);
        const nonBranchSubset = prevAll.filter(e => !inCurrentScope(e));
        const updated = action(branchSubset);
        return [...updated, ...nonBranchSubset];
      });
    } else {
      setAllEvents(prevAll => {
        const nonBranchSubset = prevAll.filter(e => !inCurrentScope(e));
        return [...action, ...nonBranchSubset];
      });
    }
  };

  const setZones = (action: React.SetStateAction<WarehouseZone[]>) => {
    if (typeof action === 'function') {
      setAllZones(prevAll => {
        const branchSubset = prevAll.filter(z => isItemInActiveBranch(z, currentBranch));
        const nonBranchSubset = prevAll.filter(z => !isItemInActiveBranch(z, currentBranch));
        const updated = action(branchSubset);
        return [...updated, ...nonBranchSubset];
      });
    } else {
      setAllZones(prevAll => {
        const nonBranchSubset = prevAll.filter(z => !isItemInActiveBranch(z, currentBranch));
        return [...action, ...nonBranchSubset];
      });
    }
  };

  const setMovements = (action: React.SetStateAction<StockMovement[]>) => {
    if (typeof action === 'function') {
      setAllMovements(prevAll => {
        const branchSubset = prevAll.filter(m => isItemInActiveBranch(m, currentBranch));
        const nonBranchSubset = prevAll.filter(m => !isItemInActiveBranch(m, currentBranch));
        const updated = action(branchSubset);
        return [...updated, ...nonBranchSubset];
      });
    } else {
      setAllMovements(prevAll => {
        const nonBranchSubset = prevAll.filter(m => !isItemInActiveBranch(m, currentBranch));
        return [...action, ...nonBranchSubset];
      });
    }
  };

  // Authoritative domain state lives in PostgreSQL rather than localStorage caches

  const [recycleBinItems, setRecycleBinItems] = useState<RecycleBinItem[]>([]);

  const [categories, setCategories] = useState<CategoryItem[]>([]);

  const fetchCategories = async () => {
    try {
      const res = await fetch('/api/categories').then(r => r.json());
      if (res.success && Array.isArray(res.categories)) {
        setCategories(res.categories);
      }
    } catch (err) {
      console.warn('Failed to fetch categories:', err);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const addCategory = async (data: Partial<CategoryItem>): Promise<CategoryItem> => {
    const res = await fetch('/api/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success || !json.category) {
      const errMsg = json?.error || 'Could not save category to PostgreSQL database.';
      quickNotification('Category Save Failed', errMsg, 'alert');
      throw new Error(errMsg);
    }

    setCategories(prev => {
      if (prev.some(c => c.name.toLowerCase() === json.category.name.toLowerCase())) {
        return prev;
      }
      return [...prev, json.category];
    });
    quickNotification('Category Saved', `New category "${json.category.name}" saved permanently to master catalog.`, 'success');
    return json.category;
  };

  const deleteCategory = async (id: string): Promise<boolean> => {
    const target = categories.find(c => c.id === id);
    try {
      const res = await fetch(
        `/api/categories?id=${encodeURIComponent(id)}&deletedBy=${encodeURIComponent(user?.name || 'Administrator')}`,
        { method: 'DELETE' }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        quickNotification('Category Delete Failed', json?.error || 'Could not delete category from PostgreSQL.', 'alert');
        return false;
      }
      setCategories(prev => prev.filter(c => c.id !== id));
      await fetchRecycleBin();
      if (target) {
        logActivity('Moved Category to Recycle Bin', 'products', id, `Moved category "${target.name}" to Recycle Bin.`);
        quickNotification('Category Moved to Recycle Bin', `"${target.name}" moved to Recycle Bin. You can restore it anytime.`, 'warning');
      }
      return true;
    } catch (e: any) {
      quickNotification('Category Delete Failed', e?.message || 'Database error while deleting category.', 'alert');
      return false;
    }
  };

  const fetchRecycleBin = async () => {
    try {
      const res = await fetch('/api/recycle-bin', { credentials: 'include', headers: authHeaders(), cache: 'no-store' }).then(r => r.json());
      if (res.success && Array.isArray(res.items)) {
        setRecycleBinItems(res.items);
      }
    } catch (err) {
      console.warn('Failed to fetch recycle bin:', err);
    }
  };

  // Intelligent Branch Resolver with phonetic & fuzzy matching for typo tolerance (e.g. 'banglore', 'manglore', 'blr', 'mgl')
  const resolveBranchForUser = (u: Partial<UserProfile> | undefined, branchList: Branch[]): Branch => {
    const list = branchList && branchList.length > 0 ? branchList : [];
    if (!u) return list[0] || EMPTY_BRANCH;

    // 0. Super Admin global consolidated view
    if (isSuperAdmin(u as UserProfile) && (u.branchId === 'all-branches' || u.branch?.toLowerCase().includes('all') || u.branch?.toLowerCase().includes('global'))) {
      return GLOBAL_ALL_BRANCHES;
    }

    // 1. Match direct branchId
    if (u.branchId && u.branchId !== 'all-branches') {
      const found = list.find(b => b.id === u.branchId);
      if (found) return found;
    }

    // 2. Match branch name / city / code / phonetic variants
    if (u.branch) {
      const raw = u.branch.toLowerCase().trim();
      const clean = raw.replace(/[^a-z0-9]/g, '');

      if ((raw.includes('all branch') || raw.includes('global')) && isSuperAdmin(u as UserProfile)) {
        return GLOBAL_ALL_BRANCHES;
      }

      const isBlr = clean.includes('bang') || clean.includes('blr') || clean.includes('bengaluru');
      const isMgl = clean.includes('mang') || clean.includes('ixe') || clean.includes('mgl') || clean.includes('mangaluru');
      const isMayapur = clean.includes('mayapur') || clean.includes('hq') || clean.includes('nadia');
      const isVrn = clean.includes('vrin') || clean.includes('vrn') || clean.includes('mathura') || clean.includes('reti');
      const isMumbai = clean.includes('mumbai') || clean.includes('juhu') || clean.includes('bom') || clean.includes('bombay');
      const isDelhi = clean.includes('delhi') || clean.includes('del') || clean.includes('kailash');

      const found = list.find(b => {
        const bClean = b.name.toLowerCase().replace(/[^a-z0-9]/g, '');
        const cClean = b.city.toLowerCase().replace(/[^a-z0-9]/g, '');
        const codeClean = b.code.toLowerCase().replace(/[^a-z0-9]/g, '');
        const idClean = b.id.toLowerCase().replace(/[^a-z0-9]/g, '');

        if (isBlr && (idClean.includes('bangalore') || cClean.includes('bangalore') || codeClean.includes('blr'))) return true;
        if (isMgl && (idClean.includes('mangalore') || cClean.includes('mangalore') || codeClean.includes('ixe') || codeClean.includes('mgl'))) return true;
        if (isMayapur && (idClean.includes('mayapur') || cClean.includes('mayapur') || codeClean.includes('may'))) return true;
        if (isVrn && (idClean.includes('vrindavan') || cClean.includes('vrindavan') || codeClean.includes('vrn'))) return true;
        if (isMumbai && (idClean.includes('mumbai') || idClean.includes('juhu') || cClean.includes('mumbai') || codeClean.includes('bom'))) return true;
        if (isDelhi && (idClean.includes('delhi') || cClean.includes('delhi') || codeClean.includes('del'))) return true;

        return bClean.includes(clean) || clean.includes(bClean) || cClean.includes(clean) || clean.includes(cClean);
      });

      if (found) return found;

      // 3. Fallback: synthesize a dedicated branch so it never collides with Mayapur HQ
      return {
        id: `branch-${clean || 'store'}`,
        code: (u.branch.slice(0, 3) || 'LOC').toUpperCase() + '-01',
        name: u.branch.charAt(0).toUpperCase() + u.branch.slice(1) + ' Store',
        location: `${u.branch} Temple Center`,
        city: u.branch.charAt(0).toUpperCase() + u.branch.slice(1),
        state: 'Karnataka',
        isActive: true,
        status: 'active'
      };
    }

    return list[0] || EMPTY_BRANCH;
  };

  // Branch CRUD & Access Helpers
  const userAccessibleBranches = (targetUser?: UserProfile): Branch[] => {
    const u = targetUser || user;
    if (!u) return branches;
    if (isSuperAdmin(u)) {
      return [GLOBAL_ALL_BRANCHES, ...branches];
    }
    if (u.accessibleBranchIds && u.accessibleBranchIds.length > 0 && !u.accessibleBranchIds.includes('*')) {
      const filtered = branches.filter(b => u.accessibleBranchIds?.includes(b.id));
      if (filtered.length > 0) return filtered;
    }
    const resolved = resolveBranchForUser(u, branches);
    return [resolved];
  };

  const refreshBranches = async (): Promise<Branch[]> => {
    try {
      const res = await fetch('/api/branches', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.success && Array.isArray(data.branches)) {
        setBranches(data.branches);
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_branches', JSON.stringify(data.branches));
        }
        return data.branches;
      }
    } catch (e) {
      console.warn('Failed to refresh branches:', e);
    }
    return branches;
  };

  const addBranch = async (branchData: Omit<Branch, 'id'>): Promise<Branch | null> => {
    try {
      const res = await fetch('/api/branches', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(branchData)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.branch) {
        quickNotification('Branch Creation Failed', data?.error || 'Could not save new branch to the database.', 'alert');
        return null;
      }

      const savedBranch: Branch = data.branch;
      setBranches(prev => {
        const filtered = prev.filter(b => b.id !== savedBranch.id);
        const updated = [...filtered, savedBranch];
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_branches', JSON.stringify(updated));
        }
        return updated;
      });

      quickNotification('Branch Created', `Branch "${savedBranch.name}" (${savedBranch.code}) saved to database.`, 'success');
      return savedBranch;
    } catch (e: any) {
      console.error('Failed to save branch to server:', e);
      quickNotification('Branch Creation Failed', e?.message || 'Network error while saving branch.', 'alert');
      return null;
    }
  };

  const updateBranch = async (id: string, updates: Partial<Branch>): Promise<Branch | null> => {
    try {
      const res = await fetch('/api/branches', {
        method: 'PUT',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id, ...updates })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.branch) {
        quickNotification('Branch Update Failed', data?.error || 'Could not update branch in the database.', 'alert');
        return null;
      }

      const savedBranch: Branch = data.branch;
      setBranches(prev => {
        const updated = prev.map(b => (b.id === id ? savedBranch : b));
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_branches', JSON.stringify(updated));
        }
        return updated;
      });

      if (currentBranch.id === id) {
        setCurrentBranchState(savedBranch);
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_current_branch', JSON.stringify(savedBranch));
        }
      }

      quickNotification('Branch Updated', `Branch "${savedBranch.name}" changes saved.`, 'success');
      return savedBranch;
    } catch (e: any) {
      console.error('Failed to update branch on server:', e);
      quickNotification('Branch Update Failed', e?.message || 'Network error while updating branch.', 'alert');
      return null;
    }
  };

  const deleteBranch = async (id: string): Promise<boolean> => {
    if (branches.length <= 1) {
      quickNotification('Action Blocked', 'Cannot delete the only branch in the system.', 'alert');
      return false;
    }
    if (currentBranch.id === id) {
      quickNotification('Action Blocked', 'Cannot delete the currently active operating branch.', 'alert');
      return false;
    }

    try {
      const res = await fetch(
        `/api/branches?id=${encodeURIComponent(id)}&deletedBy=${encodeURIComponent(user?.name || 'Administrator')}`,
        { method: 'DELETE', credentials: 'include', headers: authHeaders() }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        quickNotification('Branch Delete Failed', data?.error || 'Could not delete branch from the database.', 'alert');
        return false;
      }

      setBranches(prev => {
        const updated = prev.filter(b => b.id !== id);
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_branches', JSON.stringify(updated));
        }
        return updated;
      });

      await fetchRecycleBin();
      quickNotification('Branch Moved to Recycle Bin', 'The branch was archived to the Recycle Bin and removed from active branches.', 'warning');
      return true;
    } catch (e: any) {
      console.error('Failed to delete branch on server:', e);
      quickNotification('Branch Delete Failed', e?.message || 'Network error while deleting branch.', 'alert');
      return false;
    }
  };

  useEffect(() => {
    // Load initial users, branches, and suppliers directly from PostgreSQL
    fetch('/api/users', { cache: 'no-store' })
      .then(r => r.json())
      .then(data => {
        if (data.success && Array.isArray(data.users)) {
          hasSyncedUsersFromServerRef.current = true;
          const sanitizedUsers = data.users.map(sanitizeUserForClient);
          setUsers(sanitizedUsers);
          setUser(currentUser => {
            if (!currentUser || !currentUser.email) return currentUser;
            const fresh = sanitizedUsers.find((u: UserProfile) => u.id === currentUser.id || u.email.toLowerCase().trim() === currentUser.email.toLowerCase().trim());
            if (fresh) {
              const perms = Array.isArray(fresh.permissions) && fresh.permissions.length > 0
                ? fresh.permissions
                : getDefaultPermissionsForRole(fresh.role);
              const merged = sanitizeUserForClient({ ...currentUser, ...fresh, permissions: perms });
              if (typeof window !== 'undefined') {
                localStorage.setItem('iskcon_erp_user', JSON.stringify(merged));
              }
              return merged;
            }
            return currentUser;
          });
        }
      })
      .catch(() => {});

    fetch('/api/branches', { cache: 'no-store' })
      .then(r => r.json())
      .then(data => {
        if (data.success && Array.isArray(data.branches)) {
          setBranches(data.branches);
        }
      })
      .catch(() => {});

    fetch('/api/suppliers', { cache: 'no-store' })
      .then(r => r.json())
      .then(data => {
        if (data.success && Array.isArray(data.suppliers)) {
          setSuppliers(data.suppliers);
        }
      })
      .catch(() => {});

    fetch('/api/sales-tags', { cache: 'no-store' })
      .then(r => r.json())
      .then(data => {
        if (data.success && Array.isArray(data.salesTags)) {
          setSalesTags(data.salesTags);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const fetchId = ++activeFetchIdRef.current;
    setIsInitialLoading(true);

    const fetchJsonWithStatus = async (url: string, options?: RequestInit) => {
      try {
        const r = await fetch(url, { credentials: 'include', ...(options || {}) });
        const data = await r.json().catch(() => ({ success: false }));
        return { status: r.status, data };
      } catch {
        return { status: 0, data: { success: false } };
      }
    };

    const fetchAllData = async () => {
      try {
        const bId = currentBranch?.id;
        const branchQuery = bId ? `?branchId=${encodeURIComponent(bId)}` : '';
        const branchHeaders = authHeaders(bId ? { 'x-branch-id': bId } : undefined);
        const authOnlyHeaders = authHeaders();

        if (!isAuthenticated || !user || !user.id || user.id.trim() === '') {
          const [usersWrap, branchesWrap, suppliersWrap, salesTagsWrap] = await Promise.all([
            fetchJsonWithStatus('/api/users', { cache: 'no-store' }),
            fetchJsonWithStatus('/api/branches', { cache: 'no-store' }),
            fetchJsonWithStatus('/api/suppliers', { cache: 'no-store' }),
            fetchJsonWithStatus('/api/sales-tags', { cache: 'no-store' }),
          ]);
          if (fetchId !== activeFetchIdRef.current) return;
          if (usersWrap.data.success && Array.isArray(usersWrap.data.users)) {
            hasSyncedUsersFromServerRef.current = true;
            setUsers(usersWrap.data.users.map(sanitizeUserForClient));
          }
          if (branchesWrap.data.success && Array.isArray(branchesWrap.data.branches)) {
            setBranches(branchesWrap.data.branches);
          }
          if (suppliersWrap.data.success && Array.isArray(suppliersWrap.data.suppliers)) {
            setSuppliers(suppliersWrap.data.suppliers);
          }
          if (salesTagsWrap.data.success && Array.isArray(salesTagsWrap.data.salesTags)) {
            setSalesTags(salesTagsWrap.data.salesTags);
          }
          setIsDbMode(Boolean(branchesWrap.data.dbConnected || usersWrap.data.dbConnected));
          return;
        }

        // Batch initial loads into small waves to avoid overwhelming PostgreSQL session poolers
        const [branchesWrap, usersWrap, salesTagsWrap, suppliersWrap, eventsWrap] = await Promise.all([
          fetchJsonWithStatus('/api/branches', { headers: authOnlyHeaders, cache: 'no-store' }),
          fetchJsonWithStatus('/api/users', { headers: authOnlyHeaders, cache: 'no-store' }),
          fetchJsonWithStatus('/api/sales-tags', { headers: authOnlyHeaders, cache: 'no-store' }),
          fetchJsonWithStatus('/api/suppliers', { headers: authOnlyHeaders, cache: 'no-store' }),
          fetchJsonWithStatus(`/api/events${branchQuery}`, { headers: branchHeaders, cache: 'no-store' }),
        ]);

        if (fetchId !== activeFetchIdRef.current) {
          return;
        }

        // Recover gracefully if localStorage had iskcon_erp_auth=true without a valid server session cookie/token
        if (eventsWrap.status === 401) {
          sessionTokenRef.current = null;
          setIsAuthenticated(false);
          setUser(EMPTY_USER);
          if (typeof window !== 'undefined') {
            localStorage.removeItem('iskcon_erp_auth');
            localStorage.removeItem('iskcon_erp_user');
            localStorage.removeItem('iskcon_erp_token');
          }
          return;
        }

        const [zonesWrap, productsWrap, batchesWrap, barcodesWrap, inwardWrap] = await Promise.all([
          fetchJsonWithStatus(`/api/zones${branchQuery}`, { headers: branchHeaders, cache: 'no-store' }),
          fetchJsonWithStatus(`/api/products${branchQuery}`, { headers: branchHeaders, cache: 'no-store' }),
          fetchJsonWithStatus(`/api/batches${branchQuery}`, { headers: branchHeaders, cache: 'no-store' }),
          fetchJsonWithStatus(`/api/barcodes${branchQuery}`, { headers: branchHeaders, cache: 'no-store' }),
          fetchJsonWithStatus(`/api/inward${branchQuery}`, { headers: branchHeaders, cache: 'no-store' }),
        ]);

        if (fetchId !== activeFetchIdRef.current) {
          return;
        }

        const [ordersWrap, allocsWrap, auditWrap, recycleWrap] = await Promise.all([
          fetchJsonWithStatus(`/api/orders${branchQuery}`, { headers: branchHeaders, cache: 'no-store' }),
          fetchJsonWithStatus('/api/events/allocations', { headers: authOnlyHeaders, cache: 'no-store' }),
          fetchJsonWithStatus(`/api/audit${branchQuery}`, { headers: branchHeaders, cache: 'no-store' }),
          fetchJsonWithStatus('/api/recycle-bin', { headers: authOnlyHeaders, cache: 'no-store' }),
        ]);

        if (fetchId !== activeFetchIdRef.current) {
          return;
        }

        if (allocsWrap.status === 401) {
          sessionTokenRef.current = null;
          setIsAuthenticated(false);
          setUser(EMPTY_USER);
          if (typeof window !== 'undefined') {
            localStorage.removeItem('iskcon_erp_auth');
            localStorage.removeItem('iskcon_erp_user');
            localStorage.removeItem('iskcon_erp_token');
          }
          return;
        }

        const auditRes = auditWrap.data;
        const productsRes = productsWrap.data;
        const inwardRes = inwardWrap.data;
        const ordersRes = ordersWrap.data;
        const eventsRes = eventsWrap.data;
        const usersRes = usersWrap.data;
        const recycleRes = recycleWrap.data;
        const branchesRes = branchesWrap.data;
        const barcodesRes = barcodesWrap.data;
        const batchesRes = batchesWrap.data;
        const allocsRes = allocsWrap.data;
        const suppliersRes = suppliersWrap.data;
        const zonesRes = zonesWrap.data;
        const salesTagsRes = salesTagsWrap.data;

        if (salesTagsRes.success && Array.isArray(salesTagsRes.salesTags)) {
          setSalesTags(salesTagsRes.salesTags);
        }

        if (suppliersRes.success && Array.isArray(suppliersRes.suppliers)) {
          setSuppliers(suppliersRes.suppliers);
        }

        if (usersRes.success && Array.isArray(usersRes.users)) {
          hasSyncedUsersFromServerRef.current = true;
          setUsers(usersRes.users.map(sanitizeUserForClient));
        }

        if (branchesRes.success && Array.isArray(branchesRes.branches)) {
          setBranches(branchesRes.branches);
        }

        if (zonesRes.success && Array.isArray(zonesRes.zones)) {
          setAllZones(zonesRes.zones);
        }

        if (auditRes.success) {
          if (Array.isArray(auditRes.logs)) {
            setAuditLogs(auditRes.logs);
          }
          if (Array.isArray(auditRes.movements)) {
            setAllMovements(auditRes.movements);
          }
        }

        if (productsRes.success && Array.isArray(productsRes.products)) {
          setAllProducts(productsRes.products);
        }

        if (inwardRes.success && Array.isArray(inwardRes.inwardNotes)) {
          setAllInwardNotes(inwardRes.inwardNotes);
        }

        if (ordersRes.success && Array.isArray(ordersRes.orders)) {
          setAllOrders(ordersRes.orders);
        }

        if (eventsRes.success && Array.isArray(eventsRes.events)) {
          const dbEvents = eventsRes.events.map((e: any) => ({
            ...e,
            status: e?.status || 'upcoming',
            currentRevenue: Number(e?.currentRevenue || 0),
            targetRevenue: Number(e?.targetRevenue || 0),
            allocatedSKUs: Number(e?.allocatedSKUs || 0),
            stalls: e?.stalls || []
          }));
          setAllEvents(dbEvents);
        }

        if (recycleRes.success && Array.isArray(recycleRes.items)) {
          setRecycleBinItems(recycleRes.items);
        }

        if (barcodesRes.success && Array.isArray(barcodesRes.barcodes)) {
          setBarcodes(barcodesRes.barcodes);
        }

        if (allocsRes.success && Array.isArray(allocsRes.allocations)) {
          setAllocations(allocsRes.allocations);
        }

        if (batchesRes.success && Array.isArray(batchesRes.batches)) {
          setBatches(batchesRes.batches);
        }

        const dbConnected = Boolean(
          productsRes.dbConnected ||
          inwardRes.dbConnected ||
          ordersRes.dbConnected ||
          eventsRes.dbConnected ||
          branchesRes.dbConnected ||
          usersRes.dbConnected
        );
        setIsDbMode(dbConnected);
      } catch (err) {
        console.error('Failed to fetch data records:', err);
        setIsDbMode(false);
      } finally {
        if (fetchId === activeFetchIdRef.current) {
          setIsInitialLoading(false);
        }
      }
    };
    fetchAllData();
  }, [currentBranch?.id, isAuthenticated, user?.id, user?.email, authHeaders]);


  const fetchAllocations = async (eventId?: string): Promise<EventAllocation[]> => {
    try {
      const q = eventId ? `?eventId=${encodeURIComponent(eventId)}` : '';
      const res = await fetch(`/api/events/allocations${q}`, {
        credentials: 'include',
        headers: authHeaders(),
        cache: 'no-store',
      }).then(r => r.json());
      if (res.success && Array.isArray(res.allocations)) {
        if (eventId) {
          setAllocations(prev => {
            const others = prev.filter(a => a.eventId !== eventId);
            return [...others, ...res.allocations];
          });
        } else {
          setAllocations(res.allocations);
        }
        return res.allocations;
      }
    } catch (e) {
      console.warn('Failed to fetch allocations:', e);
    }
    return allocations;
  };

  const recordStallSale = async (
    stallId: string,
    sku: string,
    quantity: number,
    orderTotal: number = 0,
    isBook: boolean = false
  ) => {
    const normSku = (sku || '').trim().toUpperCase();
    let targetEventId: string | undefined;

    setAllocations(prev =>
      prev.map(a => {
        const aSku = (a.sku || '').trim().toUpperCase();
        if ((a.stallId === stallId || (!a.stallId && stallId)) && aSku === normSku) {
          targetEventId = a.eventId;
          return { ...a, soldQty: (a.soldQty || 0) + quantity };
        }
        return a;
      })
    );

    if (targetEventId) {
      setAllEvents(prev => prev.map(evt => {
        if (evt.id === targetEventId) {
          return {
            ...evt,
            currentRevenue: (evt.currentRevenue || 0) + orderTotal,
            booksSoldQty: isBook ? (evt.booksSoldQty || 0) + quantity : evt.booksSoldQty,
            booksSoldRevenue: isBook ? (evt.booksSoldRevenue || 0) + orderTotal : evt.booksSoldRevenue,
            giftsSoldQty: !isBook ? (evt.giftsSoldQty || 0) + quantity : evt.giftsSoldQty,
            giftsSoldRevenue: !isBook ? (evt.giftsSoldRevenue || 0) + orderTotal : evt.giftsSoldRevenue,
          };
        }
        return evt;
      }));
    }
  };

  const logActivity = async (action: string, module: string, referenceNo?: string, details?: string) => {
    const newLog: AuditLog = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      userId: user?.id || 'unauthenticated',
      staffName: user?.name || 'Guest / System',
      role: user?.role || 'Guest',
      branch: user?.branch || 'Main Temple Store — Mayapur HQ',
      action,
      module,
      referenceNo,
      details,
      timestamp: new Date().toISOString()
    };

    setAuditLogs(prev => [newLog, ...prev]);

    try {
      await fetch('/api/audit', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(newLog),
      });
    } catch (e) {
      console.warn('Failed to persist audit log on server:', e);
    }
  };

  // User and auth states initialized at top of provider for hook dependency ordering

  // Keep active logged-in session RBAC, branch assignments, and active status synchronized with live server user list
  useEffect(() => {
    if (!hasSyncedUsersFromServerRef.current || !Array.isArray(users) || users.length === 0) return;
    const currentUser = userRef.current;
    if (!currentUser || !currentUser.email) return;

    const fresh = users.find(
      u => u.id === currentUser.id || u.email.toLowerCase().trim() === currentUser.email.toLowerCase().trim()
    );

    if (!fresh || !fresh.isActive || fresh.isDeleted) {
      if (isAuthenticated) {
        setIsAuthenticated(false);
        if (typeof window !== 'undefined') {
          localStorage.removeItem('iskcon_erp_auth');
          localStorage.removeItem('iskcon_erp_user');
        }
      }
      return;
    }

    const perms = Array.isArray(fresh.permissions) && fresh.permissions.length > 0
      ? fresh.permissions
      : getDefaultPermissionsForRole(fresh.role);

    const hasChanged =
      currentUser.id !== fresh.id ||
      currentUser.name !== fresh.name ||
      currentUser.role !== fresh.role ||
      currentUser.branch !== fresh.branch ||
      currentUser.branchId !== fresh.branchId ||
      currentUser.isActive !== fresh.isActive ||
      JSON.stringify(currentUser.permissions || []) !== JSON.stringify(perms) ||
      JSON.stringify(currentUser.accessibleBranchIds || []) !== JSON.stringify(fresh.accessibleBranchIds || []);

    if (hasChanged) {
      const merged = sanitizeUserForClient({ ...currentUser, ...fresh, permissions: perms });
      setUser(merged);
      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_user', JSON.stringify(merged));
      }
    }
  }, [users, isAuthenticated]);


  useEffect(() => {
    if (typeof window !== 'undefined') {
      const auth = localStorage.getItem('iskcon_erp_auth') === 'true';
      const token = localStorage.getItem('iskcon_erp_token');
      const validAuth = auth && Boolean(token);
      setIsAuthenticated(validAuth);
      if (!validAuth && auth) {
        localStorage.removeItem('iskcon_erp_auth');
        localStorage.removeItem('iskcon_erp_user');
      }
      const storedUser = localStorage.getItem('iskcon_erp_user');
      if (storedUser) {
        try {
          const parsedUser = JSON.parse(storedUser);
          if (parsedUser) {
            const perms = Array.isArray(parsedUser.permissions) && parsedUser.permissions.length > 0
              ? parsedUser.permissions
              : getDefaultPermissionsForRole(parsedUser.role);
            const updatedUser = sanitizeUserForClient({ ...parsedUser, permissions: perms });
            setUser(updatedUser);
            localStorage.setItem('iskcon_erp_user', JSON.stringify(updatedUser));
            
            // Respect already stored active working branch if valid and permitted
            const savedBranchStr = localStorage.getItem('iskcon_erp_current_branch');
            let branchToSet: Branch | null = null;
            if (savedBranchStr) {
              try {
                const parsedBranch = JSON.parse(savedBranchStr);
                if (parsedBranch?.id === 'all-branches' && isSuperAdmin(updatedUser)) {
                  branchToSet = GLOBAL_ALL_BRANCHES;
                } else if (parsedBranch?.id && parsedBranch?.id !== 'all-branches') {
                  const allowed = userAccessibleBranches(updatedUser);
                  const found = allowed.find(b => b.id === parsedBranch?.id);
                  if (found) branchToSet = found;
                }
              } catch (e) {}
            }
            if (!branchToSet) {
              branchToSet = resolveBranchForUser(updatedUser, branches);
            }
            if (branchToSet) {
              setCurrentBranchState(branchToSet);
              localStorage.setItem('iskcon_erp_current_branch', JSON.stringify(branchToSet));
            }
          }
        } catch (e) {
          // ignore
        }
      }
    }
  }, [branches]);

  // Requirement 1: Session-Based Stall Mapping
  // Cross-reference logged-in user's ID and email with active event stall assignments and allocations
  useEffect(() => {
    if (!user || (!user.email && !user.id)) {
      setIsStallRestricted(false);
      setActiveStall(null);
      return;
    }

    const uid = (user.id || '').trim();
    const emailNorm = (user.email || '').toLowerCase().trim();
    const isSuper = isSuperAdmin(user);

    // Collect all stalls from active events
    const allStalls: EventStall[] = [];
    for (const evt of allEvents) {
      if (evt.stalls && evt.stalls.length > 0) {
        for (const s of evt.stalls) {
          allStalls.push({ ...s, eventId: evt.id });
        }
      }
    }

    // Also collect stall references from allocations if not explicitly listed in event.stalls
    for (const a of allocations) {
      if (a.stallId && !allStalls.some(s => s.id === a.stallId)) {
        allStalls.push({
          id: a.stallId,
          eventId: a.eventId,
          stallName: a.stallName || 'Event Stall',
          managerId: a.managerId,
          managerName: user.name,
          managerContact: user.shift || '',
          managerEmail: a.managerEmail || user.email,
        });
      }
    }

    // Check if user is a designated stall manager (match managerId OR case-insensitive managerEmail)
    const matchingStalls = allStalls.filter(s =>
      (uid && s.managerId && s.managerId.trim() === uid) ||
      (emailNorm && (s.managerEmail || '').toLowerCase().trim() === emailNorm)
    );

    if (!isSuper && matchingStalls.length > 0) {
      // Non-admin stall manager: strictly restrict to their assigned stall
      setIsStallRestricted(true);
      setActiveStall(prev => {
        if (prev && matchingStalls.some(s => s.id === prev.id)) return prev;
        return matchingStalls[0];
      });
    } else if (isSuper) {
      // Super admin is NOT locked by default, but can pick a stall view
      setIsStallRestricted(false);
    } else {
      setIsStallRestricted(false);
      setActiveStall(null);
    }
  }, [user, allEvents, allocations]);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [theme, setThemeState] = useState<'light' | 'dark' | 'system'>('light');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Handle dark mode DOM classes
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Handle keyboard shortcut for Cmd/Ctrl+K search modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchModalOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const setTheme = (newTheme: 'light' | 'dark' | 'system') => {
    setThemeState(newTheme);
  };

  const toggleSidebar = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileMenuOpen(prev => !prev);
    } else {
      setSidebarCollapsed(prev => !prev);
    }
  };

  const quickNotification = (
    title: string,
    message: string,
    type: 'alert' | 'success' | 'warning' | 'info' = 'info'
  ) => {
    const newNotif: NotificationItem = {
      id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      title,
      message,
      type,
      timestamp: 'Just now',
      read: false
    };
    setNotifications(prev => [newNotif, ...prev]);
  };

  const addProduct = async (prodData: Omit<Product, 'id'>) => {
    const normSku = (prodData.sku || '').trim().toUpperCase();
    const existing = allProducts.find(p => (p.sku || '').trim().toUpperCase() === normSku);
    if (existing) {
      updateProduct(existing.id, prodData);
      quickNotification('Product Updated', `SKU ${prodData.sku} already existed; updated its record instead of creating a duplicate.`, 'info');
      return;
    }

    const autoBarcode = prodData.barcode && prodData.barcode.trim() !== ''
      ? prodData.barcode.trim()
      : generateEan13Barcode('890', prodData.sku);

    const initialStock = prodData.stock !== undefined ? Number(prodData.stock) : 0;
    const minStock = prodData.minStock !== undefined ? Number(prodData.minStock) : 0;
    let computedStatus: Product['status'] = 'in_stock';
    if (prodData.status && (prodData.status as string) !== 'Pending Stock Receipt') {
      computedStatus = prodData.status as Product['status'];
    } else if (initialStock === 0) {
      computedStatus = 'out_of_stock';
    } else if (initialStock <= minStock) {
      computedStatus = 'low_stock';
    } else {
      computedStatus = 'in_stock';
    }

    const batchTag = prodData.batchNo && prodData.batchNo.trim() !== ''
      ? prodData.batchNo.trim()
      : `BAT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const newProd: Product = {
      ...prodData,
      barcode: autoBarcode,
      batchNo: batchTag,
      stock: initialStock,
      minStock: minStock,
      status: computedStatus,
      id: `prod-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      branchId: prodData.branchId || currentBranch?.id || '',
      branchName: prodData.branchName || currentBranch?.name || '',
      lastUpdated: new Date().toISOString(),
    };
    setAllProducts(prev => {
      const filtered = prev.filter(p => (p.sku || '').trim().toUpperCase() !== normSku);
      return [newProd, ...filtered];
    });

    const newBatch: InventoryBatch = {
      id: `batch-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      sku: newProd.sku,
      batchNo: batchTag,
      receivedDate: new Date().toISOString().slice(0, 10),
      costPrice: Number(newProd.cost) || 0,
      sellingPrice: Number(newProd.price) || 0,
      totalQuantity: initialStock,
      remainingQuantity: initialStock,
      status: initialStock > 0 ? 'in_stock' : 'out_of_stock',
      branchId: newProd.branchId,
      branchName: newProd.branchName,
      warehouseZone: newProd.warehouseZone,
      warehouseId: newProd.warehouseId,
      warehouseName: newProd.warehouseName,
      rackId: newProd.rackId,
      rackName: newProd.rackName,
      rackCode: newProd.rackCode,
    };
    setBatches(prev => [newBatch, ...prev]);

    // Auto-create BarcodeRecord for this newly created product
    const newBarcodeRecord: BarcodeRecord = {
      id: `bar-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      sku: newProd.sku,
      productName: newProd.name,
      barcodeValue: autoBarcode,
      batchNo: batchTag,
      format: 'code128',
      template: 'retail_tag_1x2',
      generatedAt: new Date().toISOString(),
      printCount: 24,
      branchId: newProd.branchId,
      branchName: newProd.branchName,
      purchaseCost: Number(newProd.cost) || undefined,
      sellingPrice: Number(newProd.price) || undefined,
    };
    setBarcodes(prev => [newBarcodeRecord, ...prev.filter(b => b.barcodeValue !== autoBarcode)]);

    try {
      const res = await fetch('/api/products', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(newProd)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setAllProducts(prev => prev.filter(p => p.id !== newProd.id));
        setBatches(prev => prev.filter(b => b.id !== newBatch.id));
        setBarcodes(prev => prev.filter(b => b.id !== newBarcodeRecord.id));
        quickNotification('Database Error', data?.error || 'Could not save product to PostgreSQL.', 'alert');
        return;
      }
      if (data.product) {
        setAllProducts(prev => prev.map(p => (p.sku || '').trim().toUpperCase() === normSku ? { ...p, ...data.product } : p));
      }
      await Promise.all([refreshBatches(), refreshBarcodes()]);
    } catch (e: any) {
      setAllProducts(prev => prev.filter(p => p.id !== newProd.id));
      setBatches(prev => prev.filter(b => b.id !== newBatch.id));
      setBarcodes(prev => prev.filter(b => b.id !== newBarcodeRecord.id));
      quickNotification('Database Error', e?.message || 'Could not save product to PostgreSQL.', 'alert');
      return;
    }

    logActivity(
      'Created Product',
      'products',
      newProd.sku,
      `Created product "${newProd.name}" under category "${newProd.category}" at branch "${newProd.branchName}" with cost ₹${newProd.cost} and price ₹${newProd.price}. Barcode assigned: ${autoBarcode}.`
    );
    quickNotification('Product Catalog Updated', `Added SKU ${newProd.sku} (${newProd.name}) with barcode ${autoBarcode}.`, 'success');
  };

  const updateProduct = (id: string, updates: Partial<Product> & { syncActiveBatchPrice?: boolean }) => {
    const { syncActiveBatchPrice, ...cleanProductUpdates } = updates;
    let previousSnapshot: Product | undefined;

    setAllProducts(prev =>
      prev.map(p => {
        if (p.id === id) {
          previousSnapshot = p;
          const updated = { ...p, ...cleanProductUpdates, lastUpdated: new Date().toISOString() };

          fetch('/api/products', {
            method: 'PUT',
            credentials: 'include',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ id, updates })
          })
            .then(async r => {
              const d = await r.json().catch(() => ({}));
              if (!r.ok || !d?.success) {
                if (previousSnapshot) {
                  const revertTarget = previousSnapshot;
                  setAllProducts(curr => curr.map(item => (item.id === id ? revertTarget : item)));
                }
                quickNotification('Product Update Failed', d?.error || 'Could not update product in PostgreSQL.', 'alert');
                return;
              }
              if (
                updates.price !== undefined ||
                updates.cost !== undefined ||
                updates.warehouseId !== undefined ||
                updates.rackId !== undefined ||
                updates.warehouseZone !== undefined ||
                syncActiveBatchPrice
              ) {
                await Promise.all([refreshProducts(), refreshBatches(), refreshBarcodes()]);
              }
            })
            .catch(e => {
              if (previousSnapshot) {
                const revertTarget = previousSnapshot;
                setAllProducts(curr => curr.map(item => (item.id === id ? revertTarget : item)));
              }
              quickNotification('Product Update Failed', e?.message || 'Database error while updating product.', 'alert');
            });

          logActivity(
            'Updated Product Catalog',
            'products',
            p.sku,
            `Updated properties for product "${p.name}". Fields modified: ${Object.keys(cleanProductUpdates).join(', ')}.`
          );
          return updated;
        }
        return p;
      })
    );
  };

  const deleteProduct = async (id: string) => {
    const target = allProducts.find(p => p.id === id);
    if (!target) return;
    setAllProducts(prev => prev.filter(p => p.id !== id));
    try {
      const res = await fetch(`/api/products?id=${id}&deletedBy=${encodeURIComponent(user.name || 'Store Staff')}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setAllProducts(prev => [target, ...prev]);
        quickNotification('Delete Failed', data?.error || 'Could not delete product from PostgreSQL.', 'alert');
        return;
      }
    } catch (e: any) {
      setAllProducts(prev => [target, ...prev]);
      quickNotification('Delete Failed', e?.message || 'Database error while deleting product.', 'alert');
      return;
    }

    await fetchRecycleBin();

    logActivity(
      'Moved Product to Recycle Bin',
      'products',
      target.sku,
      `Moved product "${target.name}" (SKU: ${target.sku}) to Recycle Bin. Soft-deleted by ${user.name}.`
    );
    quickNotification('Product Moved to Recycle Bin', `SKU ${target.sku} moved to Recycle Bin. You can restore it anytime.`, 'warning');
  };

  const refreshBarcodes = async () => {
    try {
      const bId = currentBranch?.id;
      const branchQuery = bId ? `?branchId=${encodeURIComponent(bId)}` : '';
      const res = await fetch(`/api/barcodes${branchQuery}`, {
        credentials: 'include',
        headers: authHeaders(bId ? { 'x-branch-id': bId } : undefined),
        cache: 'no-store',
      }).then(r => r.json());
      if (res.success && Array.isArray(res.barcodes)) {
        setBarcodes(res.barcodes);
      }
    } catch (e) {
      console.warn('Failed to refresh barcodes:', e);
    }
  };

  const refreshAuditData = async () => {
    try {
      const bId = currentBranch?.id;
      const branchQuery = bId ? `?branchId=${encodeURIComponent(bId)}` : '';
      const res = await fetch(`/api/audit${branchQuery}`, {
        credentials: 'include',
        headers: authHeaders(bId ? { 'x-branch-id': bId } : undefined),
        cache: 'no-store',
      }).then(r => r.json());
      if (res.success) {
        if (Array.isArray(res.logs)) setAuditLogs(res.logs);
        if (Array.isArray(res.movements)) setAllMovements(res.movements);
      }
    } catch (e) {
      console.warn('Failed to refresh audit/stock movements:', e);
    }
  };

  const addInwardNote = async (noteData: Omit<MaterialInwardNote, 'id'>) => {
    // 1. Consolidate duplicate line items matching both SKU and assigned storage rack
    const consolidatedMap = new Map<string, InwardItem>();
    (noteData.items || []).forEach(item => {
      const cleanSku = (item.sku || '').trim();
      if (!cleanSku) return;
      const cleanRackKey = (item.rackId || '').trim();
      const key = `${cleanSku.toUpperCase()}::${cleanRackKey}`;
      if (consolidatedMap.has(key)) {
        const ex = consolidatedMap.get(key)!;
        ex.quantity = Number(ex.quantity) + Number(item.quantity);
        ex.total = Number(ex.total) + Number(item.total);
        if (item.unitCost) ex.unitCost = item.unitCost;
        if (item.sellingPrice) ex.sellingPrice = item.sellingPrice;
        if (item.batchNo) ex.batchNo = item.batchNo;
        if (item.name && !ex.name) ex.name = item.name;
        if (item.category && !ex.category) ex.category = item.category;
        if (item.warehouseId && !ex.warehouseId) ex.warehouseId = item.warehouseId;
        if (item.warehouseName && !ex.warehouseName) ex.warehouseName = item.warehouseName;
        if (item.rackId && !ex.rackId) ex.rackId = item.rackId;
        if (item.rackName && !ex.rackName) ex.rackName = item.rackName;
        if (item.rackCode && !ex.rackCode) ex.rackCode = item.rackCode;
      } else {
        consolidatedMap.set(key, { ...item, sku: cleanSku });
      }
    });
    const consolidatedItems = Array.from(consolidatedMap.values());

    const isDraft = noteData.status === 'draft';

    const newNote: MaterialInwardNote = {
      ...noteData,
      status: isDraft ? 'draft' : (noteData.status || 'completed'),
      items: consolidatedItems,
      id: `min-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      branchId: noteData.branchId || currentBranch?.id || '',
      branchName: noteData.branchName || currentBranch?.name || '',
      createdBy: user.name,
      createdDateTime: new Date().toISOString(),
      lastUpdatedBy: user.name
    };
    setInwardNotes(prev => [newNote, ...prev]);

    let savedNote: MaterialInwardNote = newNote;
    try {
      const response = await fetch('/api/inward', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(newNote)
      });
      const resJson = await response.json().catch(() => ({}));
      if (!response.ok || !resJson?.success) {
        setInwardNotes(prev => prev.filter(n => n.id !== newNote.id));
        quickNotification('Database Error', resJson?.error || 'Failed to save GRN to PostgreSQL.', 'alert');
        return;
      }
      if (resJson.inwardNote) {
        savedNote = resJson.inwardNote;
        setInwardNotes(prev => prev.map(n => (n.id === newNote.id ? resJson.inwardNote : n)));
      }
      if (isDraft) {
        quickNotification('GRN Saved as Draft', `Draft ${savedNote.grnNumber} saved. Inventory stock remains unchanged until finalized.`, 'info');
      }
    } catch (e: any) {
      setInwardNotes(prev => prev.filter(n => n.id !== newNote.id));
      console.error('Could not post inward note:', e);
      quickNotification('Database Unavailable', e?.message || 'Failed to save GRN to PostgreSQL.', 'alert');
      return;
    }

    if (isDraft) {
      logActivity(
        'Saved Material Inward Draft',
        'inward',
        savedNote.grnNumber,
        `Draft GRN created by ${user.name} for vendor "${savedNote.vendorName || 'Draft'}" with ${consolidatedItems.length} items.`
      );
      return;
    }

    // 2. Sync authoritative PostgreSQL products, batches, barcodes, and stock movements (all persisted atomically in POST /api/inward)
    await Promise.all([
      refreshProducts(),
      refreshBatches(),
      refreshBarcodes(),
      refreshAuditData(),
    ]);

    logActivity(
      'Processed Material Inward (GRN)',
      'inward',
      savedNote.grnNumber,
      `GRN receipt processed by ${user.name} for vendor "${savedNote.vendorName}" at branch "${savedNote.branchName || currentBranch?.name}". Total value: ₹${savedNote.totalValue}. Items received: ${savedNote.items.map(i => `${i.name} (${i.quantity} units, Batch: ${i.batchNo})`).join(', ')}.`
    );

    quickNotification('GRN Created Successfully', `Document ${savedNote.grnNumber} processed and synced with PostgreSQL inventory.`, 'success');
  };

  const updateInwardNote = async (id: string, updates: Partial<MaterialInwardNote>) => {
    let wasDraft = false;
    let targetNote: MaterialInwardNote | undefined;

    setInwardNotes(prev => prev.map(n => {
      if (n.id === id) {
        targetNote = n;
        wasDraft = n.status === 'draft';
        return {
          ...n,
          ...updates,
          lastUpdatedBy: user.name
        };
      }
      return n;
    }));

    let updatedServerNote: MaterialInwardNote | undefined;
    try {
      const res = await fetch('/api/inward', {
        method: 'PUT',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id, ...updates, lastUpdatedBy: user.name })
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok || !resData?.success) {
        if (targetNote) {
          setInwardNotes(prev => prev.map(n => (n.id === id ? targetNote! : n)));
        }
        quickNotification('Database Error', resData?.error || 'Could not update GRN in PostgreSQL.', 'alert');
        return;
      }
      if (resData.inwardNote) {
        updatedServerNote = resData.inwardNote;
        setInwardNotes(prev => prev.map(n => (n.id === id ? resData.inwardNote : n)));
      }
    } catch (e: any) {
      if (targetNote) {
        setInwardNotes(prev => prev.map(n => (n.id === id ? targetNote! : n)));
      }
      console.error('Could not update inward note:', e);
      quickNotification('Database Error', e?.message || 'Could not update GRN in PostgreSQL.', 'alert');
      return;
    }

    // If finalizing a draft to 'completed', PostgreSQL already committed product stock, batches, barcodes & movements
    if (wasDraft && updates.status === 'completed') {
      const grnNum = updatedServerNote?.grnNumber || updates.grnNumber || targetNote?.grnNumber || 'GRN-2026';
      const vendor = updatedServerNote?.vendorName || updates.vendorName || targetNote?.vendorName || 'Supplier';

      await Promise.all([
        refreshProducts(),
        refreshBatches(),
        refreshBarcodes(),
        refreshAuditData(),
      ]);

      logActivity(
        'Finalized Material Inward (GRN)',
        'inward',
        grnNum,
        `Draft GRN ${grnNum} finalized and committed by ${user.name} for vendor "${vendor}".`
      );

      quickNotification('GRN Finalized & Committed', `Draft ${grnNum} successfully committed to PostgreSQL inventory.`, 'success');
    } else {
      quickNotification('Draft Updated', 'Changes saved to draft.', 'info');
    }
  };

  const deleteInwardNote = async (id: string) => {
    const existingNote = inwardNotes.find(n => n.id === id);
    setInwardNotes(prev => prev.filter(n => n.id !== id));
    try {
      const res = await fetch(`/api/inward?id=${encodeURIComponent(id)}&deletedBy=${encodeURIComponent(user?.name || 'Store Staff')}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        if (existingNote) setInwardNotes(prev => [existingNote, ...prev]);
        quickNotification('Delete Failed', data?.error || 'Could not remove GRN from PostgreSQL.', 'alert');
        return;
      }
      await fetchRecycleBin();
      quickNotification('GRN Moved to Recycle Bin', 'GRN has been moved to Recycle Bin. You can restore it anytime.', 'warning');
    } catch (e: any) {
      if (existingNote) setInwardNotes(prev => [existingNote, ...prev]);
      console.error('Could not delete inward note:', e);
      quickNotification('Delete Failed', e?.message || 'Could not remove GRN from PostgreSQL.', 'alert');
    }
  };

  const refreshSuppliers = async (): Promise<Supplier[]> => {
    try {
      const res = await fetch('/api/suppliers', { credentials: 'include', headers: authHeaders(), cache: 'no-store' }).then(r => r.json());
      if (res.success && Array.isArray(res.suppliers)) {
        setSuppliers(res.suppliers);
        return res.suppliers;
      }
    } catch (e) {
      console.warn('Failed to refresh suppliers:', e);
    }
    return suppliers;
  };

  const refreshProducts = async (): Promise<Product[]> => {
    try {
      const bId = currentBranch?.id;
      const branchQuery = bId ? `?branchId=${encodeURIComponent(bId)}` : '';
      const res = await fetch(`/api/products${branchQuery}`, {
        credentials: 'include',
        headers: authHeaders(bId ? { 'x-branch-id': bId } : undefined),
        cache: 'no-store',
      }).then(r => r.json());
      if (res.success && Array.isArray(res.products)) {
        if (bId && bId !== 'all-branches' && bId !== 'all' && bId !== 'branch-all') {
          setProducts(res.products);
        } else {
          setAllProducts(res.products);
        }
        return res.products;
      }
    } catch (e) {
      console.warn('Failed to refresh products:', e);
    }
    return allProducts;
  };

  const refreshBatches = async (): Promise<InventoryBatch[]> => {
    try {
      const bId = currentBranch?.id;
      const branchQuery = bId ? `?branchId=${encodeURIComponent(bId)}` : '';
      const res = await fetch(`/api/batches${branchQuery}`, {
        credentials: 'include',
        headers: authHeaders(bId ? { 'x-branch-id': bId } : undefined),
        cache: 'no-store',
      }).then(r => r.json());
      if (res.success && Array.isArray(res.batches)) {
        setBatches(res.batches);
        return res.batches;
      }
    } catch (e) {
      console.warn('Failed to refresh batches:', e);
    }
    return batches;
  };

  const updateBatchPricing = async (
    batchId: string,
    updates: { sellingPrice?: number; costPrice?: number; edition?: string }
  ): Promise<InventoryBatch | null> => {
    try {
      const res = await fetch('/api/batches', {
        method: 'PUT',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id: batchId, ...updates })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data.batch) {
        quickNotification('Batch Update Failed', data?.error || 'Could not update batch pricing in PostgreSQL.', 'alert');
        return null;
      }

      const savedBatch: InventoryBatch = data.batch;
      setBatches(prev => prev.map(b => (b.id === savedBatch.id ? { ...b, ...savedBatch } : b)));

      // Sync any active open POS cart lines pinned to this specific batch
      const savedSku = (savedBatch.sku || '').trim().toUpperCase();
      setCart(prev =>
        prev.map(item => {
          const itemSku = (item.product.sku || '').trim().toUpperCase();
          const matchesBatch =
            item.batchId === savedBatch.id ||
            (itemSku === savedSku && item.batchNumber && item.batchNumber === savedBatch.batchNo);
          if (!matchesBatch) return item;
          return {
            ...item,
            sellingPrice: savedBatch.sellingPrice,
            costPrice: savedBatch.costPrice,
            product: {
              ...item.product,
              price: savedBatch.sellingPrice,
              cost: savedBatch.costPrice
            }
          };
        })
      );

      await Promise.all([refreshProducts(), refreshBatches(), refreshBarcodes()]);
      quickNotification(
        'Batch Pricing Updated',
        `Saved ${savedBatch.batchNo} (Cost: ₹${savedBatch.costPrice.toFixed(2)}, Sell: ₹${savedBatch.sellingPrice.toFixed(2)}).`,
        'success'
      );
      return savedBatch;
    } catch (e: any) {
      quickNotification('Batch Update Failed', e?.message || 'Database error while updating batch pricing.', 'alert');
      return null;
    }
  };

  const addSupplier = (supplierData: Omit<Supplier, 'id' | 'createdAt' | 'code'> & { id?: string; code?: string }): Supplier => {
    const newSupplier: Supplier = {
      ...supplierData,
      id: supplierData.id || `sup-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      code: supplierData.code || `SUP-${1000 + suppliers.length + 1}`,
      createdAt: new Date().toISOString(),
      branchId: supplierData.branchId || currentBranch?.id || '',
      branchName: supplierData.branchName || currentBranch?.name || '',
      rating: supplierData.rating || 5,
      status: supplierData.status || 'active',
      paymentTerms: supplierData.paymentTerms || 'Net 30'
    };

    setSuppliers(prev => [newSupplier, ...prev]);

    fetch('/api/suppliers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newSupplier)
    })
      .then(async r => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok || !data?.success) {
          setSuppliers(prev => prev.filter(s => s.id !== newSupplier.id));
          quickNotification('Supplier Save Failed', data?.error || 'Could not persist supplier to PostgreSQL.', 'alert');
          return;
        }
        if (data.supplier) {
          setSuppliers(prev => prev.map(s => (s.id === newSupplier.id ? data.supplier : s)));
        }
        logActivity(
          'Registered New Supplier',
          'suppliers',
          newSupplier.code,
          `Registered vendor "${newSupplier.name}" (${newSupplier.category}) with ${newSupplier.paymentTerms} terms.`
        );
        quickNotification(
          'Supplier Registered',
          `"${newSupplier.name}" (${newSupplier.code}) registered in PostgreSQL.`,
          'success'
        );
      })
      .catch(e => {
        setSuppliers(prev => prev.filter(s => s.id !== newSupplier.id));
        quickNotification('Supplier Save Failed', e?.message || 'Database error while saving supplier.', 'alert');
      });

    return newSupplier;
  };

  const updateSupplier = (id: string, updates: Partial<Supplier>) => {
    const previous = suppliers.find(s => s.id === id);
    setSuppliers(prev =>
      prev.map(s => (s.id === id ? { ...s, ...updates } : s))
    );

    fetch('/api/suppliers', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, updates })
    })
      .then(async r => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok || !data?.success) {
          if (previous) setSuppliers(prev => prev.map(s => (s.id === id ? previous : s)));
          quickNotification('Supplier Update Failed', data?.error || 'Could not update supplier in PostgreSQL.', 'alert');
          return;
        }
        logActivity('Updated Supplier Details', 'suppliers', id, `Updated information for supplier ID ${id}.`);
        quickNotification('Supplier Updated', 'Vendor records updated in PostgreSQL.', 'success');
      })
      .catch(e => {
        if (previous) setSuppliers(prev => prev.map(s => (s.id === id ? previous : s)));
        quickNotification('Supplier Update Failed', e?.message || 'Database error while updating supplier.', 'alert');
      });
  };

  const deleteSupplier = (id: string) => {
    const target = suppliers.find(s => s.id === id);
    if (!target) return;
    setSuppliers(prev => prev.filter(s => s.id !== id));
    fetch(
      `/api/suppliers?id=${encodeURIComponent(id)}&deletedBy=${encodeURIComponent(user?.name || 'Administrator')}`,
      { method: 'DELETE' }
    )
      .then(async r => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok || !data?.success) {
          setSuppliers(prev => [target, ...prev]);
          quickNotification('Supplier Delete Failed', data?.error || 'Could not delete supplier from PostgreSQL.', 'alert');
          return;
        }
        await fetchRecycleBin();
        logActivity('Moved Supplier to Recycle Bin', 'suppliers', target.code, `Moved vendor "${target.name}" to Recycle Bin.`);
        quickNotification('Supplier Moved to Recycle Bin', `Vendor "${target.name}" moved to Recycle Bin.`, 'warning');
      })
      .catch(e => {
        setSuppliers(prev => [target, ...prev]);
        quickNotification('Supplier Delete Failed', e?.message || 'Database error while deleting supplier.', 'alert');
      });
  };

  const addOrder = async (orderData: Omit<POSOrder, 'id'>) => {
    const effectiveStallId = orderData.stallId || activeStall?.id;
    const effectiveStallName = orderData.stallName || activeStall?.stallName;
    const effectiveEventId = orderData.eventId || activeStall?.eventId;

    const newOrder: POSOrder = {
      ...orderData,
      id: `ord-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      terminal: effectiveStallName ? `Stall: ${effectiveStallName}` : (orderData.terminal || 'Counter-1'),
      stallId: effectiveStallId,
      stallName: effectiveStallName,
      eventId: effectiveEventId,
      branchId: orderData.branchId || currentBranch?.id || '',
      branchName: orderData.branchName || currentBranch?.name || ''
    };
    setOrders(prev => [newOrder, ...prev]);

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(newOrder)
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok || !resData?.success) {
        setOrders(prev => prev.filter(o => o.id !== newOrder.id));
        quickNotification('Order Save Failed', resData?.error || 'Could not record POS order in PostgreSQL.', 'alert');
        return;
      }
      if (resData.order) {
        setOrders(prev => prev.map(o => (o.id === newOrder.id ? resData.order : o)));
      }
    } catch (e: any) {
      setOrders(prev => prev.filter(o => o.id !== newOrder.id));
      quickNotification('Database Unavailable', e?.message || 'Could not record POS order in PostgreSQL.', 'alert');
      return;
    }

    // POST /api/orders atomically updates EventAllocation.soldQty, SalesEvent.currentRevenue, and EventTransaction in PostgreSQL
    if (effectiveStallId) {
      for (const cartItem of newOrder.items) {
        const isBook = cartItem.product.category?.toLowerCase().includes('book') || cartItem.product.category?.toLowerCase().includes('scripture');
        const itemRev = (cartItem.sellingPrice ?? cartItem.product.price) * cartItem.quantity;
        await recordStallSale(effectiveStallId, cartItem.product.sku, cartItem.quantity, itemRev, isBook);
      }

      // Refresh authoritative stall allocations and stall-scoped products from PostgreSQL without touching central warehouse stock
      await fetchAllocations();
      if (isEventStaff(user)) {
        await refreshProducts();
      } else {
        setAllProducts(prev =>
          prev.map(p => {
            const orderedQty = newOrder.items
              .filter(it => (it.product.sku || '').trim().toUpperCase() === (p.sku || '').trim().toUpperCase())
              .reduce((sum, it) => sum + it.quantity, 0);
            if (orderedQty > 0 && p.stallAllocation) {
              const nextRem = Math.max(0, p.stock - orderedQty);
              return {
                ...p,
                stock: nextRem,
                stallAllocation: {
                  ...p.stallAllocation,
                  soldQty: (p.stallAllocation.soldQty || 0) + orderedQty,
                  remainingQty: nextRem,
                },
              };
            }
            return p;
          })
        );
      }
    } else {
      // Standard central store order: POST /api/orders atomically validates & deducts central product, FIFO batches, and records StockMovement
      await Promise.all([
        refreshProducts(),
        refreshBatches(),
        refreshAuditData(),
      ]);
    }

    logActivity(
      'Completed POS Checkout Sale',
      'pos',
      newOrder.orderNumber,
      `POS Checkout processed by Cashier: ${user.name} at branch "${newOrder.branchName}". Payment Method: ${newOrder.paymentMethod.toUpperCase()}. Sale Total: ₹${newOrder.total.toFixed(2)}. Items sold: ${newOrder.items.map(i => `${i.product.name} (x${i.quantity})`).join(', ')}.`
    );

    quickNotification('POS Order Completed', `Order ${newOrder.orderNumber} (₹${newOrder.total.toFixed(2)}) processed at ${newOrder.branchName}.`, 'success');
  };

  const addEvent = async (eventData: Omit<SalesEvent, 'id' | 'currentRevenue' | 'booksSoldQty' | 'booksSoldRevenue' | 'giftsSoldQty' | 'giftsSoldRevenue'> & { id?: string }) => {
    const newEvent: SalesEvent = {
      ...eventData,
      id: eventData.id || `evt-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      branchId: eventData.branchId || currentBranch?.id || '',
      branchName: eventData.branchName || currentBranch?.name || '',
      currentRevenue: 0,
      booksSoldQty: 0,
      booksSoldRevenue: 0,
      giftsSoldQty: 0,
      giftsSoldRevenue: 0,
    };
    setEvents(prev => [newEvent, ...prev]);

    try {
      const res = await fetch('/api/events', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(newEvent)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setEvents(prev => prev.filter(e => e.id !== newEvent.id));
        quickNotification('Event Save Failed', data?.error || 'Could not create sales event in PostgreSQL.', 'alert');
        return;
      }
      if (data.event) {
        setEvents(prev => prev.map(e => e.id === newEvent.id ? { ...e, ...data.event } : e));
      }
      quickNotification('Sales Event Created', `Event "${newEvent.name}" saved to PostgreSQL.`, 'success');
    } catch (e: any) {
      setEvents(prev => prev.filter(e => e.id !== newEvent.id));
      console.warn('Could not post sales event:', e);
      quickNotification('Event Save Failed', e?.message || 'Could not create sales event in PostgreSQL.', 'alert');
    }
  };

  const updateEvent = async (id: string, updates: Partial<SalesEvent>) => {
    const existing = allEvents.find(e => e.id === id);
    setEvents(prev => prev.map(evt => evt.id === id ? { ...evt, ...updates } : evt));
    try {
      const res = await fetch('/api/events', {
        method: 'PUT',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id, updates })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        if (existing) setEvents(prev => prev.map(evt => (evt.id === id ? existing : evt)));
        quickNotification('Event Update Failed', data?.error || 'Could not update sales event in PostgreSQL.', 'alert');
      }
    } catch (e: any) {
      if (existing) setEvents(prev => prev.map(evt => (evt.id === id ? existing : evt)));
      console.warn('Could not update sales event on server:', e);
      quickNotification('Event Update Failed', e?.message || 'Could not update sales event in PostgreSQL.', 'alert');
    }
  };

  const deleteEvent = async (id: string) => {
    const target = allEvents.find(e => String(e.id) === String(id)) || events.find(e => String(e.id) === String(id));
    if (!target) return;
    setAllEvents(prev => prev.filter(evt => String(evt.id) !== String(id)));
    setEvents(prev => prev.filter(evt => String(evt.id) !== String(id)));
    try {
      const res = await fetch(`/api/events?id=${id}&deletedBy=${encodeURIComponent(user?.name || 'Store Staff')}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setAllEvents(prev => [target, ...prev]);
        quickNotification('Delete Failed', data?.error || 'Could not delete sales event from PostgreSQL.', 'alert');
        return;
      }
    } catch (e: any) {
      setAllEvents(prev => [target, ...prev]);
      console.warn('Could not soft-delete event on server:', e);
      quickNotification('Delete Failed', e?.message || 'Could not delete sales event from PostgreSQL.', 'alert');
      return;
    }

    await fetchRecycleBin();

    logActivity(
      'Moved Event to Recycle Bin',
      'events',
      id,
      `Moved sales event "${target.name}" to Recycle Bin. Soft-deleted by ${user?.name || 'Store Staff'}.`
    );
    quickNotification('Event Moved to Recycle Bin', `Event "${target.name}" moved to Recycle Bin.`, 'warning');
  };

  const addToCart = (product: Product, quantity = 1, requestedBatchId?: string) => {
    const availableStock = product.stock ?? 999;
    const sku = (product.sku || '').trim().toUpperCase();

    // Check stall allocation limits if activeStall is set
    if (activeStall) {
      const emailNorm = (activeStall.managerEmail || user?.email || '').toLowerCase().trim();
      const stallAlloc = allocations.find(a => 
        (a.stallId === activeStall.id || (a.managerEmail && a.managerEmail.toLowerCase().trim() === emailNorm)) &&
        (a.sku || '').trim().toUpperCase() === sku
      );

      if (!stallAlloc) {
        quickNotification('Not In Stall Manifest', `"${product.name}" (${product.sku}) is not allocated to your stall "${activeStall.stallName}".`, 'warning');
        return;
      }

      const stallRemaining = Math.max(0, Number(stallAlloc.allocatedQty) - Number(stallAlloc.soldQty || 0) - Number(stallAlloc.damagedQty || 0));
      const existingInCart = cart
        .filter(item => (item.product.sku || '').trim().toUpperCase() === sku)
        .reduce((sum, item) => sum + item.quantity, 0);

      if (existingInCart + quantity > stallRemaining) {
        quickNotification('Stall Allocation Limit', `Cannot exceed stall allocated balance of ${stallRemaining} units for "${product.name}".`, 'warning');
        return;
      }
    }

    const existingTotalInCart = cart
      .filter(item => (item.product.sku || '').trim().toUpperCase() === sku)
      .reduce((sum, item) => sum + item.quantity, 0);

    if (existingTotalInCart + quantity > availableStock) {
      quickNotification('Stock Limit Reached', `Cannot exceed available stock of ${availableStock}`, 'warning');
      return;
    }

    setCart(prev => {
      // If cashier explicitly selected/scanned a specific batch ID with available stock:
      const targetBatch = requestedBatchId
        ? batches.find(b => b.id === requestedBatchId && Number(b.remainingQuantity) > 0)
        : undefined;
      if (targetBatch) {
        const bId = targetBatch.id;
        const bNum = targetBatch.batchNo || product.batchNo;
        const bPrice = targetBatch.sellingPrice;
        const bCost = targetBatch.costPrice;

        const existingIndex = prev.findIndex(item => 
          (item.product.sku || '').trim().toUpperCase() === sku &&
          (
            (bId && item.batchId === bId) ||
            (bNum && item.batchNumber === bNum)
          )
        );

        let updatedCart = [...prev];
        if (existingIndex !== -1) {
          updatedCart[existingIndex] = {
            ...updatedCart[existingIndex],
            quantity: updatedCart[existingIndex].quantity + quantity
          };
        } else {
          const batchScopedProduct: Product = {
            ...product,
            price: bPrice,
            cost: bCost,
            batchNo: bNum
          };
          updatedCart.push({
            product: batchScopedProduct,
            quantity,
            discountPercent: 0,
            batchId: bId,
            batchNumber: bNum,
            costPrice: bCost,
            sellingPrice: bPrice
          });
        }
        return updatedCart;
      }

      // Default FIFO multi-batch auto-allocation:
      const totalNewQuantity = existingTotalInCart + quantity;
      const fifoAllocations = allocateFifoCartItems(product, totalNewQuantity, batches);

      const newCartItemsForSku: CartItem[] = fifoAllocations.map(alloc => ({
        product: alloc.batchProduct,
        quantity: alloc.quantity,
        discountPercent: 0,
        batchId: alloc.batchId,
        batchNumber: alloc.batchNumber,
        costPrice: alloc.costPrice ?? product.cost,
        sellingPrice: alloc.sellingPrice
      }));

      const otherItems = prev.filter(item => (item.product.sku || '').trim().toUpperCase() !== sku);
      return [...otherItems, ...newCartItemsForSku];
    });
  };

  const removeFromCart = (productId: string, batchId?: string) => {
    setCart(prev => {
      if (batchId) {
        return prev.filter(item => !(item.product.id === productId && item.batchId === batchId));
      }
      return prev.filter(item => item.product.id !== productId && item.product.sku !== productId);
    });
  };

  const updateCartQuantity = (productId: string, quantity: number, batchId?: string) => {
    if (quantity <= 0) {
      removeFromCart(productId, batchId);
      return;
    }

    const cartTarget = cart.find(item => item.product.id === productId || item.product.sku === productId || item.batchId === batchId);
    const productObj = products.find(p => p.id === productId || p.sku === cartTarget?.product.sku) || cartTarget?.product;
    if (!productObj) return;

    const sku = (productObj.sku || '').trim().toUpperCase();

    // Calculate other batch rows for this SKU if modifying a specific batch row
    const otherBatchRowsTotal = cart
      .filter(item => (item.product.sku || '').trim().toUpperCase() === sku && (batchId ? item.batchId !== batchId : item.product.id !== productId))
      .reduce((sum, item) => sum + item.quantity, 0);

    const totalSkuUnits = otherBatchRowsTotal + quantity;

    if (activeStall) {
      const emailNorm = (activeStall.managerEmail || user?.email || '').toLowerCase().trim();
      const stallAlloc = allocations.find(a => 
        (a.stallId === activeStall.id || (a.managerEmail && a.managerEmail.toLowerCase().trim() === emailNorm)) &&
        (a.sku || '').trim().toUpperCase() === sku
      );

      if (stallAlloc) {
        const stallRemaining = Math.max(0, Number(stallAlloc.allocatedQty) - Number(stallAlloc.soldQty || 0) - Number(stallAlloc.damagedQty || 0));
        if (totalSkuUnits > stallRemaining) {
          quickNotification('Stall Allocation Limit', `Cannot exceed remaining stall balance of ${stallRemaining} units for "${productObj.name || sku}".`, 'warning');
          return;
        }
      }
    }

    const maxStock = productObj.stock ?? 999;
    if (totalSkuUnits > maxStock) {
      quickNotification('Stock Limit Reached', `Cannot exceed available stock of ${maxStock}`, 'warning');
      return;
    }

    setCart(prev => {
      const fifoAllocations = allocateFifoCartItems(productObj, totalSkuUnits, batches);

      const newCartItemsForSku: CartItem[] = fifoAllocations.map(alloc => ({
        product: alloc.batchProduct,
        quantity: alloc.quantity,
        discountPercent: 0,
        batchId: alloc.batchId,
        batchNumber: alloc.batchNumber,
        costPrice: alloc.costPrice ?? productObj.cost,
        sellingPrice: alloc.sellingPrice
      }));

      const otherItems = prev.filter(item => (item.product.sku || '').trim().toUpperCase() !== sku);
      return [...otherItems, ...newCartItemsForSku];
    });
  };

  const updateCartDiscount = (productId: string, discount: number) => {
    setCart(prev =>
      prev.map(item => (item.product.id === productId ? { ...item, discountPercent: discount } : item))
    );
  };

  const clearCart = () => {
    setCart([]);
  };

  const addBarcodeRecord = (recordData: Omit<BarcodeRecord, 'id'>) => {
    const newRec: BarcodeRecord = {
      ...recordData,
      id: `bar-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      branchId: recordData.branchId || currentBranch?.id || '',
      branchName: recordData.branchName || currentBranch?.name || ''
    };
    setBarcodes(prev => [newRec, ...prev]);

    fetch('/api/barcodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newRec)
    })
      .then(async res => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.success) {
          setBarcodes(prev => prev.filter(b => b.id !== newRec.id));
          quickNotification('Barcode Save Failed', data?.error || 'Could not persist barcode record to PostgreSQL.', 'alert');
          return;
        }
        if (data.barcode) {
          setBarcodes(prev => prev.map(b => (b.id === newRec.id ? data.barcode : b)));
        }
        quickNotification('Barcode Batch Generated', `Created ${newRec.printCount} labels for SKU ${newRec.sku}.`, 'success');
      })
      .catch(e => {
        setBarcodes(prev => prev.filter(b => b.id !== newRec.id));
        quickNotification('Barcode Save Failed', e?.message || 'Database error while saving barcode.', 'alert');
      });
  };

  const refreshSalesTags = async (): Promise<SalesTag[]> => {
    try {
      const res = await fetch('/api/sales-tags', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && Array.isArray(data.salesTags)) {
        setSalesTags(data.salesTags);
        return data.salesTags;
      }
    } catch (e) {
      console.warn('Failed to refresh sales tags:', e);
    }
    return salesTags;
  };

  const addSalesTag = async (tagData: Omit<SalesTag, 'id'>): Promise<SalesTag | null> => {
    try {
      const res = await fetch('/api/sales-tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tagData),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.salesTag) {
        quickNotification('Sales Tag Save Failed', data?.error || 'Could not save sales tag to PostgreSQL.', 'alert');
        return null;
      }

      const savedTag: SalesTag = data.salesTag;
      setSalesTags(prev => [...prev.filter(t => t.id !== savedTag.id), savedTag]);
      logActivity('Create Sales Tag', 'POS / Pricing', savedTag.id, `Created sales tag "${savedTag.name}" (${savedTag.discount}% discount)`);
      quickNotification('Sales Tag Created', `Saved tag "${savedTag.name}" (${savedTag.discount}% discount) to PostgreSQL.`, 'success');
      return savedTag;
    } catch (e: any) {
      quickNotification('Sales Tag Save Failed', e?.message || 'Database error while creating sales tag.', 'alert');
      return null;
    }
  };

  const updateSalesTag = async (tag: SalesTag): Promise<SalesTag | null> => {
    try {
      const res = await fetch('/api/sales-tags', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: tag.id,
          name: tag.name,
          discount: tag.discount,
          badgeColor: tag.badgeColor,
          category: tag.category,
          isDefault: tag.isDefault,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.salesTag) {
        quickNotification('Sales Tag Update Failed', data?.error || 'Could not update sales tag in PostgreSQL.', 'alert');
        return null;
      }

      const updatedTag: SalesTag = data.salesTag;
      setSalesTags(prev => prev.map(t => (t.id === updatedTag.id ? updatedTag : t)));
      logActivity('Update Sales Tag', 'POS / Pricing', updatedTag.id, `Updated sales tag "${updatedTag.name}" (${updatedTag.discount}% discount)`);
      quickNotification('Sales Tag Updated', `Updated tag "${updatedTag.name}" in PostgreSQL.`, 'success');
      return updatedTag;
    } catch (e: any) {
      quickNotification('Sales Tag Update Failed', e?.message || 'Database error while updating sales tag.', 'alert');
      return null;
    }
  };

  const deleteSalesTag = async (id: string): Promise<boolean> => {
    const target = salesTags.find(t => t.id === id);
    if (target?.isDefault || target?.name === 'Standard Retail') {
      quickNotification('Cannot Delete', 'Standard Retail default tag is required by the system.', 'alert');
      return false;
    }

    try {
      const res = await fetch(
        `/api/sales-tags?id=${encodeURIComponent(id)}&deletedBy=${encodeURIComponent(user?.name || 'Administrator')}`,
        { method: 'DELETE' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        quickNotification('Sales Tag Delete Failed', data?.error || 'Could not delete sales tag from PostgreSQL.', 'alert');
        return false;
      }

      setSalesTags(prev => prev.filter(t => t.id !== id));
      await fetchRecycleBin();
      if (target) {
        logActivity('Moved Sales Tag to Recycle Bin', 'POS / Pricing', id, `Moved sales tag "${target.name}" to Recycle Bin`);
        quickNotification('Sales Tag Moved to Recycle Bin', `Tag "${target.name}" moved to Recycle Bin.`, 'warning');
      }
      return true;
    } catch (e: any) {
      quickNotification('Sales Tag Delete Failed', e?.message || 'Database error while deleting sales tag.', 'alert');
      return false;
    }
  };

  const fetchNextZoneCode = async (): Promise<string | null> => {
    try {
      const res = await fetch('/api/zones?action=next-code', {
        credentials: 'include',
        headers: authHeaders(),
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success && data?.nextCode) {
        return String(data.nextCode);
      }
      quickNotification('Zone Code Error', data?.error || 'Could not generate next sequential Zone Code from PostgreSQL.', 'alert');
      return null;
    } catch (e: any) {
      quickNotification('Zone Code Error', e?.message || 'Unable to fetch next sequential Zone Code.', 'alert');
      return null;
    }
  };

  const addZone = async (
    newZone: Omit<WarehouseZone, 'id' | 'currentOccupancy' | 'activeSKUs' | 'racks'> & {
      id?: string;
      racks?: Array<{ name: string; code: string; description?: string }>;
    }
  ): Promise<WarehouseZone | null> => {
    const zonePayload = {
      ...newZone,
      branchId: newZone.branchId || currentBranch?.id || '',
      branchName: newZone.branchName || currentBranch?.name || '',
      warehouseName: newZone.warehouseName || `${currentBranch?.name || 'Central'} Storage`,
      tempType: newZone.tempType || 'ambient',
      description: newZone.description || '',
      capacity: Number(newZone.capacity) || 1000,
      manager: newZone.manager || user?.name || 'Store Manager',
      racks: Array.isArray(newZone.racks) ? newZone.racks : [],
    };

    try {
      const res = await fetch('/api/zones', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(zonePayload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.zone) {
        quickNotification('Warehouse Save Failed', data?.error || 'Could not create warehouse in PostgreSQL.', 'alert');
        return null;
      }

      const savedZone: WarehouseZone = data.zone;
      setAllZones(prev => [...prev.filter(z => z.id !== savedZone.id), savedZone]);
      const rackCount = Array.isArray(savedZone.racks) ? savedZone.racks.length : 0;
      logActivity(
        'Create Zone',
        'Warehouse / Zones',
        savedZone.code,
        `Created warehouse "${savedZone.name}" (${savedZone.code})${rackCount > 0 ? ` with ${rackCount} rack${rackCount > 1 ? 's' : ''}` : ''}`
      );
      quickNotification(
        'Warehouse Created',
        `Added "${savedZone.name}" (${savedZone.code})${rackCount > 0 ? ` with ${rackCount} rack${rackCount > 1 ? 's' : ''}` : ''}.`,
        'success'
      );
      return savedZone;
    } catch (e: any) {
      quickNotification('Warehouse Save Failed', e?.message || 'Database error while creating warehouse.', 'alert');
      return null;
    }
  };

  const updateZone = async (id: string, updates: Partial<WarehouseZone>): Promise<WarehouseZone | null> => {
    const previous = zones.find(z => z.id === id);
    // Preserve immutable Zone Code on edits
    const { code: _omitCode, ...safeUpdates } = updates;

    try {
      const res = await fetch('/api/zones', {
        method: 'PUT',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id, updates: safeUpdates }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.zone) {
        if (previous) setAllZones(prev => prev.map(z => (z.id === id ? previous : z)));
        quickNotification('Zone Update Failed', data?.error || 'Could not update zone in PostgreSQL.', 'alert');
        return null;
      }

      const savedZone: WarehouseZone = data.zone;
      setAllZones(prev => prev.map(z => (z.id === id ? savedZone : z)));
      logActivity('Update Zone', 'Warehouse / Zones', savedZone.code, `Updated warehouse storage zone configuration for "${savedZone.name}"`);
      quickNotification('Zone Updated', `Updated storage zone "${savedZone.name}".`, 'success');
      return savedZone;
    } catch (e: any) {
      quickNotification('Zone Update Failed', e?.message || 'Database error while updating zone.', 'alert');
      return null;
    }
  };

  const deleteZone = async (id: string): Promise<boolean> => {
    const target = zones.find(z => z.id === id);
    if (!target) return false;

    const productsInZone = products.filter(p => isProductInZone(p, target, zones));
    if (productsInZone.length > 0) {
      quickNotification(
        'Cannot Delete Zone',
        `There are ${productsInZone.length} active products stored in "${target.name}". Reassign products before deleting.`,
        'alert'
      );
      return false;
    }

    setAllZones(prev => prev.filter(z => z.id !== id));

    try {
      const res = await fetch(
        `/api/zones?id=${encodeURIComponent(id)}&deletedBy=${encodeURIComponent(user?.name || 'Administrator')}`,
        { method: 'DELETE', credentials: 'include', headers: authHeaders() }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setAllZones(prev => [...prev, target]);
        quickNotification('Zone Delete Failed', data?.error || 'Could not delete zone from PostgreSQL.', 'alert');
        return false;
      }
      await fetchRecycleBin();
      logActivity('Moved Zone to Recycle Bin', 'Warehouse / Zones', target.code, `Moved warehouse storage zone "${target.name}" (${target.code}) to Recycle Bin`);
      quickNotification('Zone Moved to Recycle Bin', `Storage zone "${target.name}" (${target.code}) moved to Recycle Bin.`, 'warning');
      return true;
    } catch (e: any) {
      setAllZones(prev => [...prev, target]);
      quickNotification('Zone Delete Failed', e?.message || 'Database error while deleting zone.', 'alert');
      return false;
    }
  };

  const addWarehouseRack = async (
    warehouseId: string,
    rack: { name: string; code: string; description?: string }
  ): Promise<WarehouseRack | null> => {
    try {
      const res = await fetch('/api/racks', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ warehouseId, ...rack }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.rack) {
        quickNotification('Rack Save Failed', data?.error || 'Could not create rack in PostgreSQL.', 'alert');
        return null;
      }
      const savedRack: WarehouseRack = data.rack;
      setAllZones(prev =>
        prev.map(z =>
          z.id === warehouseId
            ? {
                ...z,
                racks: [...(z.racks || []).filter(r => r.id !== savedRack.id), savedRack].sort((a, b) =>
                  a.code.localeCompare(b.code)
                ),
              }
            : z
        )
      );
      logActivity('Create Warehouse Rack', 'Warehouse / Racks', savedRack.code, `Added rack "${savedRack.name}" (${savedRack.code}) to warehouse ${warehouseId}`);
      quickNotification('Rack Added', `Added rack "${savedRack.name}" (${savedRack.code}).`, 'success');
      return savedRack;
    } catch (e: any) {
      quickNotification('Rack Save Failed', e?.message || 'Database error while creating rack.', 'alert');
      return null;
    }
  };

  const updateWarehouseRack = async (
    rackId: string,
    updates: { name?: string; code?: string; description?: string }
  ): Promise<WarehouseRack | null> => {
    try {
      const res = await fetch('/api/racks', {
        method: 'PUT',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id: rackId, ...updates }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.rack) {
        quickNotification('Rack Update Failed', data?.error || 'Could not update rack in PostgreSQL.', 'alert');
        return null;
      }
      const savedRack: WarehouseRack = data.rack;
      setAllZones(prev =>
        prev.map(z =>
          z.id === savedRack.warehouseId
            ? {
                ...z,
                racks: (z.racks || [])
                  .map(r => (r.id === savedRack.id ? savedRack : r))
                  .sort((a, b) => a.code.localeCompare(b.code)),
              }
            : z
        )
      );
      logActivity('Update Warehouse Rack', 'Warehouse / Racks', savedRack.code, `Updated rack "${savedRack.name}" (${savedRack.code})`);
      quickNotification('Rack Updated', `Updated rack "${savedRack.name}" (${savedRack.code}).`, 'success');
      return savedRack;
    } catch (e: any) {
      quickNotification('Rack Update Failed', e?.message || 'Database error while updating rack.', 'alert');
      return null;
    }
  };

  const deleteWarehouseRack = async (warehouseId: string, rackId: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/racks?id=${encodeURIComponent(rackId)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        quickNotification('Rack Delete Failed', data?.error || 'Could not delete rack from PostgreSQL.', 'alert');
        return false;
      }
      setAllZones(prev =>
        prev.map(z =>
          z.id === warehouseId
            ? { ...z, racks: (z.racks || []).filter(r => r.id !== rackId) }
            : z
        )
      );
      logActivity('Delete Warehouse Rack', 'Warehouse / Racks', rackId, `Deleted rack ID ${rackId} from warehouse ${warehouseId}`);
      quickNotification('Rack Deleted', 'Rack permanently removed from warehouse.', 'warning');
      return true;
    } catch (e: any) {
      quickNotification('Rack Delete Failed', e?.message || 'Database error while deleting rack.', 'alert');
      return false;
    }
  };

  const markNotificationRead = (id: string) => {
    setNotifications(prev =>
      prev.map(n => (n.id === id ? { ...n, read: true } : n))
    );
  };

  const markAllNotificationsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  };

  const addUser = async (newUser: Omit<UserProfile, 'id'>): Promise<UserProfile | null> => {
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(newUser)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.user) {
        quickNotification('Staff Creation Failed', data?.error || 'Could not save staff account to database.', 'alert');
        return null;
      }

      const savedUser: UserProfile = data.user;
      setUsers(prev => {
        const filtered = prev.filter(
          u => u.email.toLowerCase().trim() !== savedUser.email.toLowerCase().trim() && u.id !== savedUser.id
        );
        const next = [...filtered, savedUser];
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_users', JSON.stringify(next));
        }
        return next;
      });
      logActivity(
        'Created Staff Account',
        'settings',
        savedUser.id,
        `Successfully created new staff account: ${savedUser.name} with role "${savedUser.role}".`
      );
      quickNotification('User Created', `Successfully saved user "${savedUser.name}" to database.`, 'success');
      return savedUser;
    } catch (e: any) {
      console.error('Failed to create user in database:', e);
      quickNotification('Staff Creation Failed', e?.message || 'Network error while saving staff account.', 'alert');
      return null;
    }
  };

  const updateUser = async (id: string, updates: Partial<UserProfile>): Promise<UserProfile | null> => {
    try {
      const res = await fetch('/api/users', {
        method: 'PUT',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id, ...updates })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.user) {
        quickNotification('Staff Update Failed', data?.error || 'Could not update staff account in database.', 'alert');
        return null;
      }

      const savedUser: UserProfile = data.user;
      setUsers(prev => {
        const next = prev.map(u => (u.id === id ? savedUser : u));
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_users', JSON.stringify(next));
        }
        return next;
      });

      if (user.id === id) {
        const perms = Array.isArray(savedUser.permissions) && savedUser.permissions.length > 0
          ? savedUser.permissions
          : getDefaultPermissionsForRole(savedUser.role);
        const mergedUser = { ...user, ...savedUser, permissions: perms };
        setUser(mergedUser);
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_user', JSON.stringify(mergedUser));
        }
      }

      logActivity(
        'Updated Staff Account',
        'settings',
        id,
        `Updated user profile details for "${savedUser.name}".`
      );
      quickNotification('User Updated', `Saved profile and permissions for "${savedUser.name}".`, 'success');
      return savedUser;
    } catch (e: any) {
      console.error('Failed to update user in database:', e);
      quickNotification('Staff Update Failed', e?.message || 'Network error while updating user.', 'alert');
      return null;
    }
  };

  const deleteUser = async (id: string): Promise<boolean> => {
    if (id === user.id) {
      quickNotification('Action Denied', 'You cannot delete your own active session.', 'alert');
      return false;
    }
    const targetU = users.find(u => u.id === id);

    try {
      const res = await fetch(
        `/api/users?id=${encodeURIComponent(id)}&deletedBy=${encodeURIComponent(user.name || 'Administrator')}`,
        { method: 'DELETE', credentials: 'include', headers: authHeaders() }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        quickNotification('Delete Failed', data?.error || 'Could not move user to Recycle Bin.', 'alert');
        return false;
      }

      setUsers(prev => {
        const next = prev.filter(u => u.id !== id);
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_users', JSON.stringify(next));
        }
        return next;
      });

      await fetchRecycleBin();

      if (targetU) {
        logActivity(
          'Moved Staff Account to Recycle Bin',
          'settings',
          id,
          `Moved staff account for "${targetU.name}" (${targetU.role}) to Recycle Bin.`
        );
      }
      quickNotification('User Moved to Recycle Bin', 'Staff account moved to Recycle Bin. You can restore it anytime.', 'warning');
      return true;
    } catch (e: any) {
      console.error('Failed to delete user in database:', e);
      quickNotification('Delete Failed', e?.message || 'Network error while removing staff account.', 'alert');
      return false;
    }
  };

  const restoreItem = async (type: RecycleItemType, id: string): Promise<boolean> => {
    try {
      const response = await fetch('/api/recycle-bin', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ action: 'restore', type, id }),
      });
      const res = await response.json().catch(() => ({}));

      if (response.ok && res.success) {
        const bId = currentBranch?.id;
        const branchQuery = bId ? `?branchId=${encodeURIComponent(bId)}` : '';
        const branchHeaders = authHeaders(bId ? { 'x-branch-id': bId } : undefined);

        const [
          prodRes,
          usrRes,
          inwRes,
          evtRes,
          zoneRes,
          supRes,
          branchRes,
          catRes,
          tagRes,
          ordRes,
        ] = await Promise.all([
          fetch(`/api/products${branchQuery}`, { credentials: 'include', headers: branchHeaders, cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false })),
          fetch('/api/users', { credentials: 'include', headers: authHeaders(), cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false })),
          fetch(`/api/inward${branchQuery}`, { credentials: 'include', headers: branchHeaders, cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false })),
          fetch(`/api/events${branchQuery}`, { credentials: 'include', headers: branchHeaders, cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false })),
          fetch(`/api/zones${branchQuery}`, { credentials: 'include', headers: branchHeaders, cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false })),
          fetch('/api/suppliers', { credentials: 'include', headers: authHeaders(), cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false })),
          fetch('/api/branches', { credentials: 'include', headers: authHeaders(), cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false })),
          fetch('/api/categories', { credentials: 'include', headers: authHeaders(), cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false })),
          fetch('/api/sales-tags', { credentials: 'include', headers: authHeaders(), cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false })),
          fetch(`/api/orders${branchQuery}`, { credentials: 'include', headers: branchHeaders, cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false })),
          fetchRecycleBin(),
        ]);

        if (prodRes.success && Array.isArray(prodRes.products)) setAllProducts(prodRes.products);
        if (usrRes.success && Array.isArray(usrRes.users)) setUsers(usrRes.users.map(sanitizeUserForClient));
        if (inwRes.success && Array.isArray(inwRes.inwardNotes)) setAllInwardNotes(inwRes.inwardNotes);
        if (evtRes.success && Array.isArray(evtRes.events)) setAllEvents(evtRes.events);
        if (zoneRes.success && Array.isArray(zoneRes.zones)) setAllZones(zoneRes.zones);
        if (supRes.success && Array.isArray(supRes.suppliers)) setSuppliers(supRes.suppliers);
        if (branchRes.success && Array.isArray(branchRes.branches)) setBranches(branchRes.branches);
        if (catRes.success && Array.isArray(catRes.categories)) setCategories(catRes.categories);
        if (tagRes.success && Array.isArray(tagRes.salesTags)) setSalesTags(tagRes.salesTags);
        if (ordRes.success && Array.isArray(ordRes.orders)) setAllOrders(ordRes.orders);

        logActivity(
          'Restored Record from Recycle Bin',
          'recycle_bin',
          id,
          `Restored ${type} record (ID: ${id}) back into active system.`
        );
        quickNotification('Record Restored', `Successfully restored ${type} back to active module.`, 'success');
        return true;
      }

      quickNotification('Restore Failed', res?.error || 'Could not restore record. Please try again.', 'alert');
      return false;
    } catch (error: any) {
      console.error('Failed to restore item:', error);
      quickNotification('Restore Failed', error?.message || 'Could not restore record. Please try again.', 'alert');
      return false;
    }
  };

  const permanentDeleteItem = async (type: RecycleItemType, id: string): Promise<boolean> => {
    try {
      const response = await fetch(`/api/recycle-bin?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: authHeaders(),
      });
      const res = await response.json().catch(() => ({}));

      if (response.ok && res.success) {
        setRecycleBinItems(prev => prev.filter(i => !(i.type === type && i.id === id)));
        logActivity(
          'Permanently Deleted Record',
          'recycle_bin',
          id,
          `Permanently purged ${type} record (ID: ${id}) from the database.`
        );
        quickNotification('Permanently Deleted', `The record was permanently deleted from PostgreSQL.`, 'info');
        return true;
      }

      quickNotification('Action Failed', res?.error || 'Could not permanently delete record.', 'alert');
      return false;
    } catch (error: any) {
      console.error('Failed to permanently delete item:', error);
      quickNotification('Action Failed', error?.message || 'Could not permanently delete record.', 'alert');
      return false;
    }
  };

  const emptyRecycleBin = async (type?: RecycleItemType): Promise<boolean> => {
    try {
      const response = await fetch('/api/recycle-bin', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ action: 'empty', type }),
      });
      const res = await response.json().catch(() => ({}));

      if (response.ok && res.success) {
        if (type) {
          setRecycleBinItems(prev => prev.filter(i => i.type !== type));
        } else {
          setRecycleBinItems([]);
        }
        logActivity(
          'Emptied Recycle Bin',
          'recycle_bin',
          type || 'ALL',
          `Purged deleted records from the Recycle Bin (${res.deletedCount || 0} records).`
        );
        quickNotification('Recycle Bin Cleared', `Successfully purged ${res.deletedCount || 0} records.`, 'success');
        return true;
      }

      quickNotification('Action Failed', res?.error || 'Could not empty the recycle bin.', 'alert');
      return false;
    } catch (error: any) {
      console.error('Failed to empty recycle bin:', error);
      quickNotification('Action Failed', error?.message || 'Could not empty the recycle bin.', 'alert');
      return false;
    }
  };

  const transferStock = (sku: string, fromZone: string, toZone: string, qty: number, batchNo: string, refNo: string) => {
    const prod = products.find(p => p.sku === sku);
    if (!prod) return;

    // Update product's warehouse zone in React state and persist to PostgreSQL
    updateProduct(prod.id, { warehouseZone: toZone });

    // Create detailed real-time chronological audit trail record
    const mov: StockMovement = {
      id: `mov-${Date.now()}-${Math.random()}`,
      type: 'zone_transfer',
      sku,
      productName: prod.name,
      qtyDelta: qty,
      fromZone,
      toZone,
      timestamp: new Date().toISOString(),
      operator: user.name,
      referenceNo: refNo || `TRSF-${Date.now().toString().slice(-4)}`,
      batchNo: batchNo || prod.batchNo
    };
    setMovements(m => [mov, ...m]);

    // POST Stock movement to server
    fetch('/api/audit', {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ ...mov, isMovement: true, movementType: mov.type, qtyDelta: Number(qty) })
    }).catch(e => console.warn('Could not post stock movement:', e));

    logActivity(
      'Stock Transfer Between Zones',
      'inventory',
      mov.referenceNo,
      `Transferred ${qty} units of "${prod.name}" (SKU: ${sku}, Batch: ${mov.batchNo}) from zone ${fromZone} to zone ${toZone}. Action performed by: ${user.name}.`
    );

    quickNotification('Stock Transferred', `Moved ${qty} units of "${prod.name}" from ${fromZone} to ${toZone}.`, 'success');
  };

  const adjustStock = (sku: string, zone: string, qtyDelta: number, batchNo: string, reason: string, refNo: string) => {
    const prod = products.find(p => p.sku === sku);
    if (!prod) return;

    const newStock = Math.max(0, prod.stock + qtyDelta);
    const nextStatus = newStock === 0 ? 'out_of_stock' : newStock <= prod.minStock ? 'low_stock' : 'in_stock';
    updateProduct(prod.id, { stock: newStock, status: nextStatus });

    // Update specific batch remaining quantity
    setBatches(prev => prev.map(b => {
      if (b.sku === sku && b.batchNo === batchNo) {
        const newQty = Math.max(0, b.remainingQuantity + qtyDelta);
        return {
          ...b,
          remainingQuantity: newQty,
          status: newQty === 0 ? 'out_of_stock' : newQty <= 5 ? 'low_stock' : 'in_stock'
        };
      }
      return b;
    }));

    // Create detailed real-time chronological audit trail record
    const mov: StockMovement = {
      id: `mov-${Date.now()}-${Math.random()}`,
      type: 'shrinkage_adjustment',
      sku,
      productName: prod.name,
      qtyDelta,
      fromZone: qtyDelta < 0 ? zone : undefined,
      toZone: qtyDelta > 0 ? zone : undefined,
      timestamp: new Date().toISOString(),
      operator: user.name,
      referenceNo: refNo || `ADJ-${reason.toUpperCase().replace(/\s+/g, '_')}-${Date.now().toString().slice(-4)}`,
      batchNo: batchNo
    };
    setMovements(m => [mov, ...m]);

    // POST Stock movement to server
    fetch('/api/audit', {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ ...mov, isMovement: true, movementType: mov.type, qtyDelta: Number(qtyDelta) })
    }).catch(e => console.warn('Could not post stock movement:', e));

    logActivity(
      'Stock Adjustment / Shrinkage',
      'inventory',
      mov.referenceNo,
      `Adjusted stock level of "${prod.name}" (SKU: ${sku}, Batch: ${batchNo}) in zone ${zone} by ${qtyDelta > 0 ? '+' : ''}${qtyDelta} units. Reason/Adjustment Cause: "${reason}". Performed by: ${user.name}.`
    );

    quickNotification('Stock Adjusted', `Adjusted stock of "${prod.name}" by ${qtyDelta > 0 ? '+' : ''}${qtyDelta} units (${reason}).`, 'success');
  };

  const refreshUsers = async (userList?: UserProfile[]): Promise<UserProfile[]> => {
    if (userList && Array.isArray(userList)) {
      hasSyncedUsersFromServerRef.current = true;
      setUsers(userList);
      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_users', JSON.stringify(userList));
      }
      return userList;
    }
    try {
      const res = await fetch('/api/users', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.success && Array.isArray(data.users)) {
        hasSyncedUsersFromServerRef.current = true;
        setUsers(data.users);
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_users', JSON.stringify(data.users));
        }
        return data.users;
      }
    } catch (e) {
      console.warn('Failed to refresh users:', e);
    }
    return users;
  };

  const login = async (email: string, pass: string, selectedBranchId?: string, overrideUser?: UserProfile, authToken?: string): Promise<boolean> => {
    const cleanEmail = email.trim().toLowerCase();
    let foundUser: UserProfile | undefined = overrideUser;

    if (typeof authToken === 'string' && authToken) {
      sessionTokenRef.current = authToken;
      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_token', authToken);
      }
    }

    if (!foundUser || (!sessionTokenRef.current && pass)) {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, password: pass }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.success || !data?.user) {
          quickNotification('Authentication Failed', data?.error || 'Invalid email or passcode.', 'alert');
          return false;
        }
        if (typeof data.token === 'string' && data.token) {
          sessionTokenRef.current = data.token;
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_token', data.token);
          }
        }
        foundUser = data.user;
      } catch (e: any) {
        quickNotification('Authentication Failed', e?.message || 'Unable to reach PostgreSQL authentication service.', 'alert');
        return false;
      }
    }

    if (foundUser) {
      const safeUser = sanitizeUserForClient(foundUser);
      if (!safeUser.isActive) {
        quickNotification('Access Denied', 'This user account is currently deactivated.', 'alert');
        return false;
      }

      if (isSuperAdmin(safeUser) && user && user.id && !isSuperAdmin(user) && user.id !== safeUser.id && !pass) {
        quickNotification('Access Denied', 'Privilege escalation blocked. Authorized Super Admin session required.', 'alert');
        return false;
      }

      if (!users.some(u => u.id === safeUser.id || u.email.toLowerCase() === safeUser.email.toLowerCase())) {
        setUsers(prev => [...prev, safeUser]);
      }

      let targetBranch: Branch;
      if (selectedBranchId === 'all-branches') {
        targetBranch = isSuperAdmin(safeUser) ? GLOBAL_ALL_BRANCHES : resolveBranchForUser(safeUser, branches);
      } else if (selectedBranchId) {
        const allowed = userAccessibleBranches(safeUser);
        const match = allowed.find(b => b.id === selectedBranchId);
        targetBranch = match || resolveBranchForUser(safeUser, branches);
      } else {
        targetBranch = resolveBranchForUser(safeUser, branches);
      }

      setIsAuthenticated(true);
      setUser(safeUser);
      setCurrentBranchState(targetBranch);

      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_auth', 'true');
        localStorage.setItem('iskcon_erp_user', JSON.stringify(safeUser));
        localStorage.setItem('iskcon_erp_current_branch', JSON.stringify(targetBranch));
      }
      quickNotification('Hare Krishna!', `Welcome back, ${safeUser.name}. Active Branch: ${targetBranch.name}.`, 'success');

      const logData: AuditLog = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        userId: safeUser.id,
        staffName: safeUser.name,
        role: safeUser.role,
        branch: targetBranch.name,
        branchId: targetBranch.id,
        action: 'User Login',
        module: 'settings',
        referenceNo: safeUser.id,
        details: `Staff member "${safeUser.name}" (${safeUser.role}) logged in successfully to branch "${targetBranch.name}" (${targetBranch.code}).`,
        timestamp: new Date().toISOString()
      };
      setAuditLogs(prev => [logData, ...prev]);

      fetch('/api/audit', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(logData),
      }).catch(e => console.warn(e));

      const isEventUser = safeUser.role === 'Event Staff / Stall Manager' || isEventStaff(safeUser);
      const allowed = safeUser.permissions && safeUser.permissions.length > 0
        ? safeUser.permissions
        : (getDefaultPermissionsForRole(safeUser.role) as ModuleType[]);
      if (isEventUser) {
        setActiveModule('events');
      } else if (!allowed.includes('dashboard') && allowed.length > 0) {
        setActiveModule(allowed[0]);
      } else {
        setActiveModule('dashboard');
      }
      return true;
    }

    quickNotification('Authentication Failed', 'Invalid email or passcode. Please try again.', 'alert');
    return false;
  };

  const resetUserPassword = async (email: string, newPass: string, securityPin?: string): Promise<boolean> => {
    const cleanEmail = email.trim().toLowerCase();
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: cleanEmail,
        newPassword: newPass,
        securityPin: (securityPin || '').trim(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success || !data?.user) {
      const errMsg = data?.error || 'Could not reset passcode in PostgreSQL database.';
      quickNotification('Passcode Reset Failed', errMsg, 'alert');
      throw new Error(errMsg);
    }

    const savedUser = sanitizeUserForClient(data.user);
    setUsers(prev => prev.map(u => (u.id === savedUser.id ? savedUser : u)));
    if (user && user.id === savedUser.id) {
      const mergedUser = sanitizeUserForClient({ ...user, ...savedUser });
      setUser(mergedUser);
      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_user', JSON.stringify(mergedUser));
      }
    }

    const logData: AuditLog = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      userId: savedUser.id,
      staffName: savedUser.name,
      role: savedUser.role,
      branch: savedUser.branch,
      action: 'Passcode Reset',
      module: 'settings',
      referenceNo: savedUser.id,
      details: `Passcode was successfully reset for staff account "${savedUser.name}" (${savedUser.email}).`,
      timestamp: new Date().toISOString()
    };
    setAuditLogs(prev => [logData, ...prev]);

    fetch('/api/audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(logData),
    }).catch(e => console.warn(e));

    quickNotification('Passcode Reset Successful', `New passcode saved for ${savedUser.name}. You can now authenticate.`, 'success');
    return true;
  };

  const logout = () => {
    if (user && user.id) {
      const logData: AuditLog = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        userId: user.id,
        staffName: user.name,
        role: user.role,
        branch: user.branch,
        action: 'User Logout',
        module: 'settings',
        referenceNo: user.id,
        details: `Staff member "${user.name}" signed out of the system safely.`,
        timestamp: new Date().toISOString()
      };
      setAuditLogs(prev => [logData, ...prev]);

      fetch('/api/audit', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(logData),
      }).catch(e => console.warn(e));
    }

    fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});

    sessionTokenRef.current = null;
    setIsAuthenticated(false);
    setUser(EMPTY_USER);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('iskcon_erp_auth');
      localStorage.removeItem('iskcon_erp_user');
      localStorage.removeItem('iskcon_erp_token');
    }
    quickNotification('Logged Out', 'You have been safely signed out of the ERP system.', 'info');
  };

  return (
    <ERPContext.Provider
      value={{
        activeModule,
        setActiveModule,
        branches,
        currentBranch,
        setCurrentBranch,
        addBranch,
        updateBranch,
        deleteBranch,
        refreshBranches,
        userAccessibleBranches,
        products,
        addProduct,
        updateProduct,
        deleteProduct,
        refreshProducts,
        inwardNotes,
        addInwardNote,
        updateInwardNote,
        deleteInwardNote,
        suppliers,
        setSuppliers,
        addSupplier,
        updateSupplier,
        deleteSupplier,
        refreshSuppliers,
        batches,
        setBatches,
        refreshBatches,
        updateBatchPricing,
        zones,
        fetchNextZoneCode,
        addZone,
        updateZone,
        deleteZone,
        addWarehouseRack,
        updateWarehouseRack,
        deleteWarehouseRack,
        orders,
        addOrder,
        transferStock,
        adjustStock,
        events,
        addEvent,
        updateEvent,
        deleteEvent,
        setEvents,
        allocations,
        setAllocations,
        fetchAllocations,
        recordStallSale,
        activeStall,
        setActiveStall,
        isStallRestricted,
        movements,
        notifications,
        markNotificationRead,
        markAllNotificationsRead,
        barcodes,
        addBarcodeRecord,
        salesTags,
        addSalesTag,
        updateSalesTag,
        deleteSalesTag,
        refreshSalesTags,
        user,
        users,
        addUser,
        updateUser,
        deleteUser,
        cart,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        updateCartDiscount,
        clearCart,
        isSearchModalOpen,
        setIsSearchModalOpen,
        theme,
        setTheme,
        sidebarCollapsed,
        toggleSidebar,
        mobileMenuOpen,
        setMobileMenuOpen,
        quickNotification,
        isAuthenticated,
        login,
        logout,
        refreshUsers,
        resetUserPassword,
        settings,
        updateSettings,
        auditLogs,
        logActivity,
        recycleBinItems,
        fetchRecycleBin,
        restoreItem,
        permanentDeleteItem,
        emptyRecycleBin,
        getAuthHeaders: authHeaders,
        refreshAuditData,
        isInitialLoading,
        categories,
        addCategory,
        deleteCategory
      }}
    >
      {children}
    </ERPContext.Provider>
  );
};

export const useERP = () => {
  const context = useContext(ERPContext);
  if (!context) {
    throw new Error('useERP must be used within an ERPProvider');
  }
  return context;
};
