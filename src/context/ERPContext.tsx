'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  ModuleType,
  Branch,
  Product,
  MaterialInwardNote,
  WarehouseZone,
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
import {
  INITIAL_BRANCHES,
  INITIAL_PRODUCTS,
  INITIAL_INWARD_NOTES,
  INITIAL_ZONES,
  INITIAL_ORDERS,
  INITIAL_EVENTS,
  INITIAL_ALLOCATIONS,
  INITIAL_MOVEMENTS,
  INITIAL_NOTIFICATIONS,
  INITIAL_USER,
  INITIAL_USERS,
  INITIAL_BARCODES,
  INITIAL_BATCHES,
  INITIAL_AUDIT_LOGS,
  INITIAL_SALES_TAGS,
  INITIAL_SUPPLIERS
} from '../data/initialData';
import { GLOBAL_ALL_BRANCHES, isSuperAdmin, isBranchAdmin, isEventStaff, getDefaultPermissionsForRole } from '../lib/authUtils';
import { isProductInZone, allocateFifoCartItems, getActiveBatchPrice, getActiveBatch } from '../lib/warehouseUtils';
import { generateEan13Barcode } from '../lib/barcodeUtils';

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
  updateProduct: (id: string, updates: Partial<Product>) => void;
  deleteProduct: (id: string) => void;
  refreshProducts: () => Promise<Product[]>;
  categories: CategoryItem[];
  addCategory: (data: Partial<CategoryItem>) => Promise<CategoryItem>;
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
  zones: WarehouseZone[];
  addZone: (zone: Omit<WarehouseZone, 'id' | 'currentOccupancy' | 'activeSKUs'> & { id?: string }) => void;
  updateZone: (id: string, updates: Partial<WarehouseZone>) => void;
  deleteZone: (id: string) => void;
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
  addSalesTag: (tag: Omit<SalesTag, 'id'>) => void;
  updateSalesTag: (tag: SalesTag) => void;
  deleteSalesTag: (id: string) => void;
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
  login: (email: string, pass: string, branchId?: string, overrideUser?: UserProfile) => boolean;
  logout: () => void;
  refreshUsers: (userList?: UserProfile[]) => Promise<UserProfile[]>;
  resetUserPassword: (email: string, newPass: string) => Promise<boolean>;
  settings: SystemSettings;
  updateSettings: (updates: Partial<SystemSettings>) => Promise<void>;
  auditLogs: AuditLog[];
  logActivity: (action: string, module: string, referenceNo?: string, details?: string) => Promise<void>;
  recycleBinItems: RecycleBinItem[];
  fetchRecycleBin: () => Promise<void>;
  restoreItem: (type: RecycleItemType, id: string) => Promise<boolean>;
  permanentDeleteItem: (type: RecycleItemType, id: string) => Promise<boolean>;
  emptyRecycleBin: (type?: RecycleItemType) => Promise<boolean>;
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
      const validModules: (ModuleType | 'audit')[] = ['dashboard', 'products', 'inward', 'suppliers', 'inventory', 'stock_audit', 'warehouse_config', 'pos', 'barcode', 'events', 'discount_ledger', 'reports', 'users', 'settings', 'audit', 'recycle_bin'];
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
      const validModules: (ModuleType | 'audit')[] = ['dashboard', 'products', 'inward', 'suppliers', 'inventory', 'stock_audit', 'warehouse_config', 'pos', 'barcode', 'events', 'discount_ledger', 'reports', 'users', 'settings', 'audit', 'recycle_bin'];
      if (validModules.includes(path as ModuleType | 'audit')) {
        setActiveModuleState(path as ModuleType | 'audit');
      } else {
        setActiveModuleState('dashboard');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const [settings, setSettings] = useState<SystemSettings>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('iskcon_erp_settings');
      if (stored) {
        try { return JSON.parse(stored); } catch (e) { }
      }
    }
    return {
      orgName: 'ISKCON Foundation',
      appTitle: 'ISKCON Retail ERP',
      brandingColor: '#D97706',
      currencySymbol: '₹',
      taxId: '27AAAAA1111A1Z1',
      address: 'Hare Krishna Land, Juhu, Mumbai, 400049',
      phone: '+91 22 2620 6860',
      email: 'contact@iskconmumbai.com',
      logoUrl: '',
    };
  });

  useEffect(() => {
    let active = true;
    const fetchSettings = async (retries = 3, delay = 1500) => {
      try {
        const res = await fetch('/api/settings');
        if (!res.ok) {
          throw new Error(`HTTP error! status: ${res.status}`);
        }
        const data = await res.json();
        if (active && data.success && data.settings) {
          setSettings(data.settings);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_settings', JSON.stringify(data.settings));
          }
        }
      } catch (err) {
        if (active) {
          console.warn(`Error fetching settings (${retries} retries left):`, err);
          if (retries > 0) {
            setTimeout(() => {
              if (active) fetchSettings(retries - 1, delay * 1.5);
            }, delay);
          } else {
            console.error('Final error fetching settings:', err);
          }
        }
      }
    };
    fetchSettings();
    return () => {
      active = false;
    };
  }, []);

  const updateSettings = async (updates: Partial<SystemSettings>) => {
    const newSettings = { ...settings, ...updates };
    setSettings(newSettings);
    if (typeof window !== 'undefined') {
      localStorage.setItem('iskcon_erp_settings', JSON.stringify(newSettings));
    }
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (data.success && data.settings) {
        setSettings(data.settings);
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_settings', JSON.stringify(data.settings));
        }
      }
    } catch (err) {
      console.error('Error updating settings:', err);
    }
    quickNotification('Branding Updated', 'Organization configuration has been updated and synchronized.', 'success');
  };

  const [isDbMode, setIsDbMode] = useState(false);

  // Branch management states
  const [branches, setBranches] = useState<Branch[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('iskcon_erp_branches');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (e) {}
      }
    }
    return INITIAL_BRANCHES;
  });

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
    return INITIAL_BRANCHES[0];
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

  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [allInwardNotes, setAllInwardNotes] = useState<MaterialInwardNote[]>([]);

  const [suppliers, setSuppliers] = useState<Supplier[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('iskcon_erp_suppliers');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (e) {}
      }
    }
    return INITIAL_SUPPLIERS;
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('iskcon_erp_suppliers', JSON.stringify(suppliers));
    }
  }, [suppliers]);

  const [batches, setBatches] = useState<InventoryBatch[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('iskcon_erp_batches');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (e) {}
      }
    }
    return INITIAL_BATCHES;
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('iskcon_erp_batches', JSON.stringify(batches));
    }
  }, [batches]);

  const [allZones, setAllZones] = useState<WarehouseZone[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('iskcon_erp_zones');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (e) {
          console.error(e);
        }
      }
    }
    return INITIAL_ZONES;
  });

  const [allOrders, setAllOrders] = useState<POSOrder[]>([]);
  const [allEvents, setAllEvents] = useState<SalesEvent[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('iskcon_erp_all_events');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (e) {}
      }
    }
    return [];
  });
  const [allMovements, setAllMovements] = useState<StockMovement[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [allocations, setAllocations] = useState<EventAllocation[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('iskcon_erp_allocations');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (e) {}
      }
    }
    return INITIAL_ALLOCATIONS;
  });

  const [activeStall, setActiveStall] = useState<EventStall | null>(null);
  const [isStallRestricted, setIsStallRestricted] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('iskcon_erp_allocations', JSON.stringify(allocations));
    }
  }, [allocations]);

  // Strict & Robust Branch Matcher
  const isItemInActiveBranch = React.useCallback((item: any, branch: Branch): boolean => {
    if (!item || !branch) return false;
    // Super Admin combined global data view override
    if (branch.id === 'all-branches' || branch.id === 'all' || branch.code === 'GLOBAL' || branch.id === 'branch-all') {
      return true;
    }
    if (item.branchId === branch.id || item.branchId === branch.code) return true;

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
    if (branch.id === 'branch-mayapur-hq' || branch.isMain) {
      if (item.branchId && item.branchId !== 'branch-mayapur-hq' && item.branchId !== branch.code) return false;
      if (sku.startsWith('BLR-') || sku.startsWith('MGL-') || sku.startsWith('VRN-') || sku.startsWith('BOM-') || sku.startsWith('DEL-')) return false;
      return true;
    }
    return false;
  }, []);

  // Filtered collections strictly scoped to the active currentBranch with strict deduplication
  const products = React.useMemo(() => {
    const branchItems = allProducts.filter(p => isItemInActiveBranch(p, currentBranch));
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
  }, [allProducts, currentBranch, isItemInActiveBranch]);

  const inwardNotes = React.useMemo(() => {
    return allInwardNotes.filter(n => isItemInActiveBranch(n, currentBranch));
  }, [allInwardNotes, currentBranch, isItemInActiveBranch]);

  const orders = React.useMemo(() => {
    return allOrders.filter(o => isItemInActiveBranch(o, currentBranch));
  }, [allOrders, currentBranch, isItemInActiveBranch]);

  const events = React.useMemo(() => {
    return allEvents.filter(e => isItemInActiveBranch(e, currentBranch));
  }, [allEvents, currentBranch, isItemInActiveBranch]);

  const zones = React.useMemo(() => {
    return allZones.filter(z => isItemInActiveBranch(z, currentBranch));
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
    if (typeof action === 'function') {
      setAllEvents(prevAll => {
        const branchSubset = prevAll.filter(e => isItemInActiveBranch(e, currentBranch));
        const nonBranchSubset = prevAll.filter(e => !isItemInActiveBranch(e, currentBranch));
        const updated = action(branchSubset);
        return [...updated, ...nonBranchSubset];
      });
    } else {
      setAllEvents(prevAll => {
        const nonBranchSubset = prevAll.filter(e => !isItemInActiveBranch(e, currentBranch));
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

  useEffect(() => {
    if (typeof window !== 'undefined' && branches.length > 0) {
      localStorage.setItem('iskcon_erp_branches', JSON.stringify(branches));
    }
  }, [branches]);

  useEffect(() => {
    if (typeof window !== 'undefined' && allZones.length > 0) {
      localStorage.setItem('iskcon_erp_zones', JSON.stringify(allZones));
    }
  }, [allZones]);

  useEffect(() => {
    if (typeof window !== 'undefined' && allProducts.length > 0) {
      localStorage.setItem('iskcon_erp_all_products', JSON.stringify(allProducts));
    }
  }, [allProducts]);

  useEffect(() => {
    if (typeof window !== 'undefined' && allInwardNotes.length > 0) {
      localStorage.setItem('iskcon_erp_all_inward_notes', JSON.stringify(allInwardNotes));
    }
  }, [allInwardNotes]);

  useEffect(() => {
    if (typeof window !== 'undefined' && allOrders.length > 0) {
      localStorage.setItem('iskcon_erp_all_orders', JSON.stringify(allOrders));
    }
  }, [allOrders]);

  useEffect(() => {
    if (typeof window !== 'undefined' && allEvents.length > 0) {
      localStorage.setItem('iskcon_erp_all_events', JSON.stringify(allEvents));
    }
  }, [allEvents]);

  useEffect(() => {
    if (typeof window !== 'undefined' && allMovements.length > 0) {
      localStorage.setItem('iskcon_erp_all_movements', JSON.stringify(allMovements));
    }
  }, [allMovements]);

  useEffect(() => {
    if (typeof window !== 'undefined' && !isDbMode && auditLogs.length > 0) {
      localStorage.setItem('iskcon_erp_audit_logs', JSON.stringify(auditLogs));
    }
  }, [auditLogs, isDbMode]);

  useEffect(() => {
    if (typeof window !== 'undefined' && !isDbMode && batches.length > 0) {
      localStorage.setItem('iskcon_erp_batches', JSON.stringify(batches));
    }
  }, [batches, isDbMode]);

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
    try {
      const res = await fetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      const json = await res.json();
      if (json.success && json.category) {
        setCategories(prev => {
          if (prev.some(c => c.name.toLowerCase() === json.category.name.toLowerCase())) {
            return prev;
          }
          return [...prev, json.category];
        });
        quickNotification('Category Saved', `New category "${json.category.name}" saved permanently to master catalog.`, 'success');
        return json.category;
      }
    } catch (err) {
      console.error('Error adding category:', err);
    }
    const fallbackCat: CategoryItem = {
      id: `cat-${Date.now()}`,
      name: data.name || 'New Category',
      description: data.description,
      branchId: data.branchId,
      branchName: data.branchName,
      createdAt: new Date().toISOString()
    };
    setCategories(prev => [...prev, fallbackCat]);
    quickNotification('Category Saved', `Category "${fallbackCat.name}" added to catalog.`, 'success');
    return fallbackCat;
  };

  const fetchRecycleBin = async () => {
    try {
      const res = await fetch('/api/recycle-bin').then(r => r.json());
      if (res.success && Array.isArray(res.items)) {
        setRecycleBinItems(res.items);
      }
    } catch (err) {
      console.warn('Failed to fetch recycle bin:', err);
    }
  };

  // Intelligent Branch Resolver with phonetic & fuzzy matching for typo tolerance (e.g. 'banglore', 'manglore', 'blr', 'mgl')
  const resolveBranchForUser = (u: Partial<UserProfile> | undefined, branchList: Branch[]): Branch => {
    const list = branchList && branchList.length > 0 ? branchList : INITIAL_BRANCHES;
    if (!u) return list[0];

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

    return list[0];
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
        headers: { 'Content-Type': 'application/json' },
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
        headers: { 'Content-Type': 'application/json' },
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
      const res = await fetch(`/api/branches?id=${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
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

      quickNotification('Branch Removed', 'The branch was deleted from the database.', 'warning');
      return true;
    } catch (e: any) {
      console.error('Failed to delete branch on server:', e);
      quickNotification('Branch Delete Failed', e?.message || 'Network error while deleting branch.', 'alert');
      return false;
    }
  };

  useEffect(() => {
    // Fast initial load of users and branches for immediate login readiness
    fetch('/api/users', { cache: 'no-store' })
      .then(r => r.json())
      .then(data => {
        if (data.success && Array.isArray(data.users)) {
          hasSyncedUsersFromServerRef.current = true;
          setUsers(data.users);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_users', JSON.stringify(data.users));
          }
          setUser(currentUser => {
            if (!currentUser || !currentUser.email) return currentUser;
            const fresh = data.users.find((u: UserProfile) => u.id === currentUser.id || u.email.toLowerCase().trim() === currentUser.email.toLowerCase().trim());
            if (fresh) {
              const perms = Array.isArray(fresh.permissions) && fresh.permissions.length > 0
                ? fresh.permissions
                : getDefaultPermissionsForRole(fresh.role);
              const merged = { ...currentUser, ...fresh, permissions: perms };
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
        if (data.success && Array.isArray(data.branches) && data.branches.length > 0) {
          setBranches(data.branches);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_branches', JSON.stringify(data.branches));
          }
        }
      })
      .catch(() => {});

    fetch('/api/suppliers', { cache: 'no-store' })
      .then(r => r.json())
      .then(data => {
        if (data.success && Array.isArray(data.suppliers) && data.suppliers.length > 0) {
          setSuppliers(data.suppliers);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_suppliers', JSON.stringify(data.suppliers));
          }
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const fetchId = ++activeFetchIdRef.current;
    setIsInitialLoading(true);

    const fetchAllData = async () => {
      try {
        const bId = currentBranch?.id;
        const branchQuery = bId ? `?branchId=${encodeURIComponent(bId)}` : '';
        const branchHeaders: Record<string, string> = bId ? { 'x-branch-id': bId } : {};

        const [auditRes, productsRes, inwardRes, ordersRes, eventsRes, usersRes, recycleRes, branchesRes, barcodesRes, batchesRes, allocsRes, suppliersRes] = await Promise.all([
          fetch(`/api/audit${branchQuery}`, { headers: branchHeaders }).then(r => r.json()).catch(() => ({ success: false })),
          fetch(`/api/products${branchQuery}`, { headers: branchHeaders }).then(r => r.json()).catch(() => ({ success: false })),
          fetch(`/api/inward${branchQuery}`, { headers: branchHeaders }).then(r => r.json()).catch(() => ({ success: false })),
          fetch(`/api/orders${branchQuery}`, { headers: branchHeaders }).then(r => r.json()).catch(() => ({ success: false })),
          fetch(`/api/events${branchQuery}`, { headers: branchHeaders }).then(r => r.json()).catch(() => ({ success: false })),
          fetch('/api/users', { cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false })),
          fetch('/api/recycle-bin').then(r => r.json()).catch(() => ({ success: false })),
          fetch('/api/branches', { cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false })),
          fetch(`/api/barcodes${branchQuery}`, { headers: branchHeaders }).then(r => r.json()).catch(() => ({ success: false })),
          fetch(`/api/batches${branchQuery}`, { headers: branchHeaders }).then(r => r.json()).catch(() => ({ success: false })),
          fetch('/api/events/allocations').then(r => r.json()).catch(() => ({ success: false })),
          fetch('/api/suppliers', { cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false }))
        ]);

        if (fetchId !== activeFetchIdRef.current) {
          return;
        }

        if (suppliersRes.success && Array.isArray(suppliersRes.suppliers) && suppliersRes.suppliers.length > 0) {
          setSuppliers(suppliersRes.suppliers);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_suppliers', JSON.stringify(suppliersRes.suppliers));
          }
        }

        if (usersRes.success && Array.isArray(usersRes.users)) {
          hasSyncedUsersFromServerRef.current = true;
          setUsers(usersRes.users);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_users', JSON.stringify(usersRes.users));
          }
        }

        if (branchesRes.success && Array.isArray(branchesRes.branches) && branchesRes.branches.length > 0) {
          setBranches(branchesRes.branches);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_branches', JSON.stringify(branchesRes.branches));
          }
        }

        if (auditRes.success) {
          if (auditRes.logs && auditRes.logs.length > 0) {
            setAuditLogs(auditRes.logs);
          }
          if (auditRes.movements && auditRes.movements.length > 0) {
            setMovements(auditRes.movements);
          }
        }

        if (productsRes.success && Array.isArray(productsRes.products)) {
          setAllProducts(productsRes.products);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_all_products', JSON.stringify(productsRes.products));
          }
        }

        if (inwardRes.success && Array.isArray(inwardRes.inwardNotes)) {
          setAllInwardNotes(inwardRes.inwardNotes);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_all_inward_notes', JSON.stringify(inwardRes.inwardNotes));
          }
        }

        if (ordersRes.success && Array.isArray(ordersRes.orders)) {
          setAllOrders(ordersRes.orders);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_all_orders', JSON.stringify(ordersRes.orders));
          }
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
          setAllEvents(prev => {
            const dbMap = new Map<string, SalesEvent>();
            dbEvents.forEach((ev: SalesEvent) => dbMap.set(ev.id, ev));

            const merged = [...dbEvents];
            for (const localEv of prev) {
              if (!dbMap.has(localEv.id)) {
                merged.push(localEv);
                // Background sync unpersisted event to DB
                fetch('/api/events', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(localEv)
                }).catch(() => {});
              } else {
                // If local event has stalls and DB event stalls are missing, sync stalls to DB
                const dbEv = dbMap.get(localEv.id)!;
                if ((!dbEv.stalls || dbEv.stalls.length === 0) && localEv.stalls && localEv.stalls.length > 0) {
                  dbEv.stalls = localEv.stalls;
                  fetch('/api/events', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: dbEv.id, updates: { stalls: localEv.stalls } })
                  }).catch(() => {});
                }
              }
            }

            if (typeof window !== 'undefined') {
              localStorage.setItem('iskcon_erp_all_events', JSON.stringify(merged));
            }
            return merged;
          });
        }

        if (recycleRes.success && Array.isArray(recycleRes.items)) {
          setRecycleBinItems(recycleRes.items);
        }

        if (barcodesRes.success && Array.isArray(barcodesRes.barcodes)) {
          setBarcodes(barcodesRes.barcodes);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_barcodes', JSON.stringify(barcodesRes.barcodes));
          }
        }

        if (allocsRes.success && Array.isArray(allocsRes.allocations)) {
          setAllocations(prev => {
            const dbMap = new Map<string, EventAllocation>();
            allocsRes.allocations.forEach((a: EventAllocation) => dbMap.set(a.id, a));

            // Any local allocation not yet in DB should be preserved and synced
            const unsynced = prev.filter(p => !dbMap.has(p.id));
            unsynced.forEach(a => {
              fetch('/api/events/allocations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(a)
              }).catch(() => {});
            });

            const merged = [...allocsRes.allocations, ...unsynced];
            if (typeof window !== 'undefined') {
              localStorage.setItem('iskcon_erp_allocations', JSON.stringify(merged));
            }
            return merged;
          });
        }

        if (batchesRes.success && Array.isArray(batchesRes.batches) && batchesRes.batches.length > 0) {
          setBatches(batchesRes.batches);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_batches', JSON.stringify(batchesRes.batches));
          }
        }

        const dbConnected = productsRes.dbConnected || inwardRes.dbConnected || ordersRes.dbConnected || eventsRes.dbConnected;
        setIsDbMode(!!dbConnected);
      } catch (err) {
        console.error('Failed to fetch data records:', err);
      } finally {
        if (fetchId === activeFetchIdRef.current) {
          setIsInitialLoading(false);
        }
      }
    };
    fetchAllData();
  }, [currentBranch?.id]);


  const fetchAllocations = async (eventId?: string): Promise<EventAllocation[]> => {
    try {
      const q = eventId ? `?eventId=${encodeURIComponent(eventId)}` : '';
      const res = await fetch(`/api/events/allocations${q}`).then(r => r.json());
      if (res.success && Array.isArray(res.allocations)) {
        setAllocations(res.allocations);
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_allocations', JSON.stringify(res.allocations));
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
    let updatedAlloc: EventAllocation | null = null;

    setAllocations(prev => {
      const updated = prev.map(a => {
        const aSku = (a.sku || '').trim().toUpperCase();
        if ((a.stallId === stallId || (!a.stallId && stallId)) && aSku === normSku) {
          const newSold = (a.soldQty || 0) + quantity;
          updatedAlloc = { ...a, soldQty: newSold };
          return updatedAlloc;
        }
        return a;
      });
      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_allocations', JSON.stringify(updated));
      }
      return updated;
    });

    if (updatedAlloc) {
      fetch('/api/events/allocations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedAlloc)
      }).catch(e => console.warn('Failed to sync stall allocation sale:', e));
    }

    if (updatedAlloc && (updatedAlloc as any).eventId) {
      const eventId = (updatedAlloc as any).eventId;
      setAllEvents(prev => prev.map(evt => {
        if (evt.id === eventId) {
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newLog),
      });
    } catch (e) {
      console.warn('Failed to persist audit log on server:', e);
    }
  };

  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [barcodes, setBarcodes] = useState<BarcodeRecord[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('iskcon_erp_barcodes');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (e) {}
      }
    }
    return INITIAL_BARCODES;
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('iskcon_erp_barcodes', JSON.stringify(barcodes));
    }
  }, [barcodes]);
  const [salesTags, setSalesTags] = useState<SalesTag[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('iskcon_erp_sales_tags');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        } catch (e) {
          console.error("Error loading sales tags from storage:", e);
        }
      }
    }
    return INITIAL_SALES_TAGS;
  });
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
            
            const updatedUser = {
              ...parsed,
              permissions: isEventUser ? perms.filter(p => p === 'events' || p === 'pos') : perms
            };
            localStorage.setItem('iskcon_erp_user', JSON.stringify(updatedUser));
            return updatedUser;
          }
        } catch (e) {}
      }
    }
    return INITIAL_USER;
  });
  const [users, setUsers] = useState<UserProfile[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('iskcon_erp_users');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        } catch (e) {
          console.error("Error loading users from storage:", e);
        }
      }
    }
    return INITIAL_USERS;
  });
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);

  const userRef = React.useRef(user);
  userRef.current = user;

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('iskcon_erp_users', JSON.stringify(users));
    }
  }, [users]);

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
      const merged: UserProfile = { ...currentUser, ...fresh, permissions: perms };
      setUser(merged);
      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_user', JSON.stringify(merged));
      }
    }
  }, [users, isAuthenticated]);

  useEffect(() => {
    if (typeof window !== 'undefined' && salesTags && salesTags.length > 0) {
      localStorage.setItem('iskcon_erp_sales_tags', JSON.stringify(salesTags));
    }
  }, [salesTags]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const auth = localStorage.getItem('iskcon_erp_auth') === 'true';
      setIsAuthenticated(auth);
      const storedUser = localStorage.getItem('iskcon_erp_user');
      if (storedUser) {
        try {
          const parsedUser = JSON.parse(storedUser);
          if (parsedUser) {
            const perms = Array.isArray(parsedUser.permissions) && parsedUser.permissions.length > 0
              ? parsedUser.permissions
              : getDefaultPermissionsForRole(parsedUser.role);
            const updatedUser = { ...parsedUser, permissions: perms };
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
  // Cross-reference logged-in user's email with active event stall assignments and allocations
  useEffect(() => {
    if (!user || !user.email) {
      setIsStallRestricted(false);
      setActiveStall(null);
      return;
    }

    const emailNorm = user.email.toLowerCase().trim();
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
          managerName: user.name,
          managerContact: user.shift || '',
          managerEmail: a.managerEmail || user.email,
        });
      }
    }

    // Check if user is a designated stall manager
    const matchingStalls = allStalls.filter(s => (s.managerEmail || '').toLowerCase().trim() === emailNorm);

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
      branchId: prodData.branchId || currentBranch?.id || 'branch-mayapur-hq',
      branchName: prodData.branchName || currentBranch?.name || 'Mayapur HQ Central',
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

    // Persist barcode record to server
    fetch('/api/barcodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newBarcodeRecord)
    }).catch(e => console.warn('Could not save barcode to server:', e));

    try {
      const res = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newProd)
      });
      const data = await res.json();
      if (data.success && data.product) {
        setAllProducts(prev => prev.map(p => (p.sku || '').trim().toUpperCase() === normSku ? { ...p, ...data.product } : p));
      }
    } catch (e) {
      console.warn('Could not save product to database:', e);
    }

    logActivity(
      'Created Product',
      'products',
      newProd.sku,
      `Created product "${newProd.name}" under category "${newProd.category}" at branch "${newProd.branchName}" with cost ₹${newProd.cost} and price ₹${newProd.price}. Barcode assigned: ${autoBarcode}.`
    );
    quickNotification('Product Catalog Updated', `Added SKU ${newProd.sku} (${newProd.name}) with barcode ${autoBarcode}.`, 'success');
  };

  const updateProduct = (id: string, updates: Partial<Product>) => {
    setAllProducts(prev =>
      prev.map(p => {
        if (p.id === id) {
          const updated = { ...p, ...updates, lastUpdated: new Date().toISOString() };
          
          fetch('/api/products', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, updates })
          }).catch(e => console.warn('Could not update product on server:', e));

          logActivity(
            'Updated Product Catalog',
            'products',
            p.sku,
            `Updated properties for product "${p.name}". Fields modified: ${Object.keys(updates).join(', ')}.`
          );
          return updated;
        }
        return p;
      })
    );
  };

  const deleteProduct = async (id: string) => {
    const target = allProducts.find(p => p.id === id);
    setAllProducts(prev => prev.filter(p => p.id !== id));
    if (target) {
      try {
        await fetch(`/api/products?id=${id}&deletedBy=${encodeURIComponent(user.name || 'Store Staff')}`, {
          method: 'DELETE'
        });
      } catch (e) {
        console.warn('Could not soft-delete product on server:', e);
      }

      await fetchRecycleBin();

      logActivity(
        'Moved Product to Recycle Bin',
        'products',
        target.sku,
        `Moved product "${target.name}" (SKU: ${target.sku}) to Recycle Bin. Soft-deleted by ${user.name}.`
      );
      quickNotification('Product Moved to Recycle Bin', `SKU ${target.sku} moved to Recycle Bin. You can restore it anytime.`, 'warning');
    }
  };

  const addInwardNote = async (noteData: Omit<MaterialInwardNote, 'id'>) => {
    // 1. Strictly deduplicate & consolidate line items by SKU before processing
    const consolidatedMap = new Map<string, InwardItem>();
    (noteData.items || []).forEach(item => {
      const key = (item.sku || '').trim().toUpperCase();
      if (!key) return;
      if (consolidatedMap.has(key)) {
        const ex = consolidatedMap.get(key)!;
        ex.quantity = Number(ex.quantity) + Number(item.quantity);
        ex.total = Number(ex.total) + Number(item.total);
        if (item.unitCost) ex.unitCost = item.unitCost;
        if (item.sellingPrice) ex.sellingPrice = item.sellingPrice;
        if (item.batchNo) ex.batchNo = item.batchNo;
      } else {
        consolidatedMap.set(key, { ...item });
      }
    });
    const consolidatedItems = Array.from(consolidatedMap.values());

    const isDraft = noteData.status === 'draft';

    const newNote: MaterialInwardNote = {
      ...noteData,
      status: isDraft ? 'draft' : (noteData.status || 'completed'),
      items: consolidatedItems,
      id: `min-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      branchId: noteData.branchId || currentBranch?.id || 'branch-mayapur-hq',
      branchName: noteData.branchName || currentBranch?.name || 'Mayapur HQ Central',
      createdBy: user.name,
      createdDateTime: new Date().toISOString(),
      lastUpdatedBy: user.name
    };
    setInwardNotes(prev => [newNote, ...prev]);

    try {
      const response = await fetch('/api/inward', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newNote)
      });
      if (!response.ok) {
        throw new Error('Failed to save GRN to server');
      }
      if (isDraft) {
        quickNotification('GRN Saved as Draft', `Draft ${newNote.grnNumber} saved. Inventory stock remains unchanged until finalized.`, 'info');
      } else {
        quickNotification('GRN Saved', 'Document successfully saved to server.', 'success');
      }
    } catch (e) {
      console.error('Could not post inward note:', e);
      quickNotification('Sync Warning', 'Saved locally, failed to sync with server.', 'alert');
    }

    if (isDraft) {
      logActivity(
        'Saved Material Inward Draft',
        'inward',
        newNote.grnNumber,
        `Draft GRN created by ${user.name} for vendor "${newNote.vendorName || 'Draft'}" with ${consolidatedItems.length} items.`
      );
      return;
    }

    // 2. Adjust inventory stock levels for existing products or register new product in catalog (Completed GRNs only)
    consolidatedItems.forEach(item => {
      // Create a new inventory batch
      const newBatch: InventoryBatch = {
        id: `bat-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        sku: item.sku,
        batchNo: item.batchNo || `BAT-${newNote.invoiceDate ? newNote.invoiceDate.slice(0, 4) : new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
        receivedDate: newNote.invoiceDate || new Date().toISOString().slice(0, 10),
        edition: item.sku.includes('2022') ? '2022 Edition' : item.sku.includes('2025') ? '2025 Edition' : item.sku.includes('DELUXE') ? 'Deluxe Edition' : 'Standard Edition',
        costPrice: item.unitCost,
        sellingPrice: item.sellingPrice && item.sellingPrice > 0 ? item.sellingPrice : (item.unitCost * 1.5),
        totalQuantity: item.quantity,
        remainingQuantity: item.quantity,
        status: 'in_stock',
        grnNumber: newNote.grnNumber
      };
      setBatches(prev => [newBatch, ...prev]);

      // Generate a unique batch-bound barcode value (EAN-13 compliant 13-digit identifier)
      const uniqueBarcodeVal = generateEan13Barcode('890', `${item.sku}-${newBatch.batchNo}-${newNote.grnNumber}-${Math.floor(item.unitCost)}`);

      setProducts(prev => {
        const exists = prev.some(p => (p.sku || '').trim().toUpperCase() === item.sku.trim().toUpperCase());
        if (exists) {
          return prev.map(p => {
            if ((p.sku || '').trim().toUpperCase() === item.sku.trim().toUpperCase()) {
              const newStock = p.stock + item.quantity;
              const finalBarcode = (!p.barcode || p.barcode.trim() === '' || p.barcode === p.sku)
                ? uniqueBarcodeVal
                : p.barcode;

              const newCost = item.unitCost > 0 ? item.unitCost : p.cost;

              fetch('/api/products', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  id: p.id,
                  updates: {
                    barcode: finalBarcode,
                    stock: newStock,
                    cost: newCost,
                    batchNo: item.batchNo || p.batchNo
                  }
                })
              }).catch(() => {});

              return {
                ...p,
                stock: newStock,
                cost: item.unitCost > 0 ? item.unitCost : p.cost,
                batchNo: p.batchNo || item.batchNo,
                barcode: finalBarcode,
                status: newStock <= p.minStock ? 'low_stock' : 'in_stock',
                lastUpdated: new Date().toISOString()
              };
            }
            return p;
          });
        } else {
          // If product doesn't exist in active branch, add it cleanly with valid barcode
          const newProductEntry: Product = {
            id: `prod-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            sku: item.sku,
            name: item.name || 'Inwarded Product',
            category: 'General Merchandise',
            price: item.sellingPrice && item.sellingPrice > 0 ? item.sellingPrice : (item.unitCost * 1.5),
            cost: item.unitCost,
            stock: item.quantity,
            minStock: 5,
            warehouseZone: newNote.warehouse || 'Zone A — Main Retail Floor',
            batchNo: item.batchNo || '',
            barcode: uniqueBarcodeVal,
            imageUrl: 'https://images.unsplash.com/photo-1582515073490-39981397c445?w=500&auto=format&fit=crop&q=60',
            supplier: newNote.vendorName || 'General Supplier',
            rating: 5,
            status: item.quantity > 5 ? 'in_stock' : 'low_stock',
            lastUpdated: new Date().toISOString(),
            branchId: newNote.branchId,
            branchName: newNote.branchName
          };

          fetch('/api/products', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newProductEntry)
          }).catch(() => {});

          return [newProductEntry, ...prev];
        }
      });

      const newBarcodeRec: BarcodeRecord = {
        id: `bar-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        sku: item.sku,
        productName: item.name,
        barcodeValue: uniqueBarcodeVal,
        format: 'code128',
        template: 'retail_tag_1x2',
        generatedAt: new Date().toISOString(),
        batchNo: newBatch.batchNo,
        batchId: newBatch.id,
        grnNumber: newNote.grnNumber,
        purchaseCost: item.unitCost,
        sellingPrice: newBatch.sellingPrice,
        printCount: item.quantity,
        branchId: newNote.branchId,
        branchName: newNote.branchName
      };
      setBarcodes(prev => [newBarcodeRec, ...prev]);

      // Persist barcode record to backend
      fetch('/api/barcodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newBarcodeRec)
      }).catch(e => console.warn('Could not save barcode to server:', e));

      // Add audit movement
      const mov: StockMovement = {
        id: `mov-${Date.now()}-${Math.random()}`,
        type: 'inward_grn',
        sku: item.sku,
        productName: item.name,
        qtyDelta: item.quantity,
        toZone: newNote.warehouse,
        branchId: newNote.branchId,
        branchName: newNote.branchName,
        timestamp: new Date().toISOString(),
        operator: user.name,
        referenceNo: newNote.grnNumber,
        batchNo: item.batchNo || undefined
      };
      setMovements(m => [mov, ...m]);

      // POST Stock movement to server
      fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...mov, isMovement: true, movementType: mov.type, qtyDelta: Number(item.quantity) })
      }).catch(e => console.warn('Could not post stock movement:', e));
    });

    logActivity(
      'Processed Material Inward (GRN)',
      'inward',
      newNote.grnNumber,
      `GRN receipt processed by ${user.name} for vendor "${newNote.vendorName}" at branch "${newNote.branchName}". Total value: ₹${newNote.totalValue}. Items received: ${newNote.items.map(i => `${i.name} (${i.quantity} units, Batch: ${i.batchNo})`).join(', ')}.`
    );

    // Fetch latest authoritative batches and products from server to keep POS & catalog in sync
    try {
      const [bRes, pRes] = await Promise.all([
        fetch('/api/batches').then(r => r.json()),
        fetch('/api/products').then(r => r.json())
      ]);
      if (bRes.success && Array.isArray(bRes.batches) && bRes.batches.length > 0) {
        setBatches(bRes.batches);
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_batches', JSON.stringify(bRes.batches));
        }
      }
      if (pRes.success && Array.isArray(pRes.products) && pRes.products.length > 0) {
        setAllProducts(pRes.products);
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_all_products', JSON.stringify(pRes.products));
        }
      }
    } catch (e) {}

    quickNotification('GRN Created Successfully', `Document ${newNote.grnNumber} processed for branch ${newNote.branchName}.`, 'success');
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

    try {
      await fetch('/api/inward', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...updates, lastUpdatedBy: user.name })
      });
    } catch (e) {
      console.error('Could not update inward note:', e);
    }

    // If finalizing a draft to 'completed', apply stock, batches, and movements
    if (wasDraft && updates.status === 'completed') {
      const itemsToProcess = updates.items || targetNote?.items || [];
      const grnNum = updates.grnNumber || targetNote?.grnNumber || 'GRN-2026';
      const whZone = updates.warehouse || targetNote?.warehouse || 'Zone A — Main Retail Floor';
      const vendor = updates.vendorName || targetNote?.vendorName || 'Supplier';

      itemsToProcess.forEach(item => {
        setProducts(prev => {
          const exists = prev.some(p => (p.sku || '').trim().toUpperCase() === item.sku.trim().toUpperCase());
          if (exists) {
            return prev.map(p => {
              if ((p.sku || '').trim().toUpperCase() === item.sku.trim().toUpperCase()) {
                const newStock = p.stock + item.quantity;
                const newCost = item.unitCost > 0 ? item.unitCost : p.cost;

                fetch('/api/products', {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    id: p.id,
                    updates: {
                      stock: newStock,
                      cost: newCost,
                      batchNo: item.batchNo || p.batchNo
                    }
                  })
                }).catch(() => {});

                return {
                  ...p,
                  stock: newStock,
                  cost: newCost,
                  batchNo: item.batchNo || p.batchNo,
                  status: newStock <= p.minStock ? 'low_stock' : 'in_stock',
                  lastUpdated: new Date().toISOString()
                };
              }
              return p;
            });
          }
          return prev;
        });

        // Add inventory batch
        const newBatch: InventoryBatch = {
          id: `bat-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
          sku: item.sku,
          batchNo: item.batchNo || `BAT-2026-${Math.floor(100 + Math.random() * 900)}`,
          receivedDate: updates.invoiceDate || new Date().toISOString().slice(0, 10),
          costPrice: item.unitCost,
          sellingPrice: item.sellingPrice || (item.unitCost * 1.5),
          totalQuantity: item.quantity,
          remainingQuantity: item.quantity,
          status: 'in_stock',
          grnNumber: grnNum
        };
        setBatches(prev => [newBatch, ...prev]);

        // Add movement
        const mov: StockMovement = {
          id: `mov-${Date.now()}-${Math.random()}`,
          type: 'inward_grn',
          sku: item.sku,
          productName: item.name,
          qtyDelta: item.quantity,
          toZone: whZone,
          branchId: targetNote?.branchId || currentBranch?.id || 'branch-mayapur-hq',
          branchName: targetNote?.branchName || currentBranch?.name || 'Mayapur HQ Central',
          timestamp: new Date().toISOString(),
          operator: user.name,
          referenceNo: grnNum,
          batchNo: item.batchNo || undefined
        };
        setMovements(m => [mov, ...m]);
      });

      logActivity(
        'Finalized Material Inward (GRN)',
        'inward',
        grnNum,
        `Draft GRN ${grnNum} finalized and committed by ${user.name} for vendor "${vendor}".`
      );

      // Fetch latest authoritative batches and products from server to keep POS & catalog in sync
      try {
        const [bRes, pRes] = await Promise.all([
          fetch('/api/batches').then(r => r.json()),
          fetch('/api/products').then(r => r.json())
        ]);
        if (bRes.success && Array.isArray(bRes.batches) && bRes.batches.length > 0) {
          setBatches(bRes.batches);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_batches', JSON.stringify(bRes.batches));
          }
        }
        if (pRes.success && Array.isArray(pRes.products) && pRes.products.length > 0) {
          setAllProducts(pRes.products);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_all_products', JSON.stringify(pRes.products));
          }
        }
      } catch (e) {}

      quickNotification('GRN Finalized & Committed', `Draft ${grnNum} successfully committed to inventory.`, 'success');
    } else {
      quickNotification('Draft Updated', 'Changes saved to draft.', 'info');
    }
  };

  const deleteInwardNote = async (id: string) => {
    setInwardNotes(prev => prev.filter(n => n.id !== id));
    try {
      await fetch(`/api/inward?id=${encodeURIComponent(id)}&deletedBy=${encodeURIComponent(user.name)}`, {
        method: 'DELETE'
      });
      quickNotification('Draft Discarded', 'GRN draft has been removed.', 'info');
    } catch (e) {
      console.error('Could not delete inward note:', e);
    }
  };

  const refreshSuppliers = async (): Promise<Supplier[]> => {
    try {
      const res = await fetch('/api/suppliers', { cache: 'no-store' }).then(r => r.json());
      if (res.success && Array.isArray(res.suppliers)) {
        setSuppliers(res.suppliers);
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_suppliers', JSON.stringify(res.suppliers));
        }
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
      const branchHeaders: Record<string, string> = bId ? { 'x-branch-id': bId } : {};
      const res = await fetch(`/api/products${branchQuery}`, { headers: branchHeaders, cache: 'no-store' }).then(r => r.json());
      if (res.success && Array.isArray(res.products)) {
        setAllProducts(res.products);
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_all_products', JSON.stringify(res.products));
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
      const branchHeaders: Record<string, string> = bId ? { 'x-branch-id': bId } : {};
      const res = await fetch(`/api/batches${branchQuery}`, { headers: branchHeaders, cache: 'no-store' }).then(r => r.json());
      if (res.success && Array.isArray(res.batches)) {
        setBatches(res.batches);
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_batches', JSON.stringify(res.batches));
        }
        return res.batches;
      }
    } catch (e) {
      console.warn('Failed to refresh batches:', e);
    }
    return batches;
  };

  const addSupplier = (supplierData: Omit<Supplier, 'id' | 'createdAt' | 'code'> & { id?: string; code?: string }): Supplier => {
    const newSupplier: Supplier = {
      ...supplierData,
      id: supplierData.id || `sup-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      code: supplierData.code || `SUP-${1000 + suppliers.length + 1}`,
      createdAt: new Date().toISOString(),
      branchId: supplierData.branchId || currentBranch?.id || 'branch-bangalore',
      branchName: supplierData.branchName || currentBranch?.name || 'Bangalore ISKCON Sri Radha Krishna Temple',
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
      .then(r => r.json())
      .then(data => {
        if (data?.success && data?.supplier) {
          setSuppliers(prev => prev.map(s => (s.id === newSupplier.id ? data.supplier : s)));
        }
      })
      .catch(e => console.warn('Could not persist supplier to server:', e));

    logActivity(
      'Registered New Supplier',
      'suppliers',
      newSupplier.code,
      `Registered vendor "${newSupplier.name}" (${newSupplier.category}) with ${newSupplier.paymentTerms} terms.`
    );
    quickNotification(
      'Supplier Registered',
      `"${newSupplier.name}" (${newSupplier.code}) registered successfully.`,
      'success'
    );
    return newSupplier;
  };

  const updateSupplier = (id: string, updates: Partial<Supplier>) => {
    setSuppliers(prev =>
      prev.map(s => {
        if (s.id === id) {
          return { ...s, ...updates };
        }
        return s;
      })
    );

    fetch('/api/suppliers', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, updates })
    }).catch(e => console.warn('Could not update supplier on server:', e));

    logActivity('Updated Supplier Details', 'suppliers', id, `Updated information for supplier ID ${id}.`);
    quickNotification('Supplier Updated', 'Vendor records updated successfully.', 'success');
  };

  const deleteSupplier = (id: string) => {
    const target = suppliers.find(s => s.id === id);
    if (target) {
      setSuppliers(prev => prev.filter(s => s.id !== id));
      fetch(`/api/suppliers?id=${encodeURIComponent(id)}`, {
        method: 'DELETE'
      }).catch(e => console.warn('Could not delete supplier on server:', e));
      logActivity('Deleted Supplier', 'suppliers', target.code, `Removed vendor "${target.name}".`);
      quickNotification('Supplier Removed', `Vendor "${target.name}" removed from registry.`, 'info');
    }
  };

  const addOrder = (orderData: Omit<POSOrder, 'id'>) => {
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
      branchId: orderData.branchId || currentBranch?.id || 'branch-mayapur-hq',
      branchName: orderData.branchName || currentBranch?.name || 'Mayapur HQ Central'
    };
    setOrders(prev => [newOrder, ...prev]);

    fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newOrder)
    }).catch(e => console.warn('Could not post POS order:', e));

    // Deduct sold quantities directly from stall's allocation ledger upon bill completion
    if (effectiveStallId) {
      for (const cartItem of newOrder.items) {
        const isBook = cartItem.product.category?.toLowerCase().includes('book') || cartItem.product.category?.toLowerCase().includes('scripture');
        const itemRev = (cartItem.sellingPrice ?? cartItem.product.price) * cartItem.quantity;
        recordStallSale(effectiveStallId, cartItem.product.sku, cartItem.quantity, itemRev, isBook);
      }

      if (effectiveEventId) {
        fetch('/api/events/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventId: effectiveEventId,
            orderNumber: newOrder.orderNumber,
            items: newOrder.items.map(it => ({
              sku: it.product.sku,
              name: it.product.name,
              quantity: it.quantity,
              price: it.sellingPrice ?? it.product.price,
              discountPercent: it.discountPercent || 0,
              total: (it.sellingPrice ?? it.product.price) * it.quantity
            })),
            subtotal: newOrder.subtotal,
            taxAmount: newOrder.taxAmount,
            discountAmount: newOrder.discountAmount,
            total: newOrder.total,
            paymentMethod: newOrder.paymentMethod === 'card' ? 'cash' : newOrder.paymentMethod,
            timestamp: new Date().toISOString(),
            cashierName: user.name
          })
        }).catch(e => console.warn('Could not post event transaction:', e));
      }
    }

    // Deduct inventory batches in FIFO order
    setBatches(prevBatches => {
      let updatedBatches = [...prevBatches];

      for (const cartItem of newOrder.items) {
        let qtyToDeduct = cartItem.quantity;

        // 1. If batchId is specified on cartItem, deduct from that batch first
        if (cartItem.batchId) {
          const target = updatedBatches.find(b => b.id === cartItem.batchId);
          if (target && target.remainingQuantity > 0) {
            const take = Math.min(qtyToDeduct, target.remainingQuantity);
            const rem = target.remainingQuantity - take;
            updatedBatches = updatedBatches.map(b => b.id === target.id ? {
              ...b,
              remainingQuantity: rem,
              status: rem === 0 ? 'out_of_stock' : rem <= 5 ? 'low_stock' : 'in_stock'
            } : b);
            qtyToDeduct -= take;
          }
        }

        // 2. If remaining, deduct in strict FIFO order
        if (qtyToDeduct > 0) {
          const normSku = (cartItem.product.sku || '').trim().toUpperCase();
          const activeSkuBatches = updatedBatches
            .filter(b => (b.sku || '').trim().toUpperCase() === normSku && b.remainingQuantity > 0)
            .sort((a, b) => {
              const dComp = (a.receivedDate || '').localeCompare(b.receivedDate || '');
              if (dComp !== 0) return dComp;
              return (a.id || a.batchNo || '').localeCompare(b.id || b.batchNo || '');
            });

          for (const batch of activeSkuBatches) {
            if (qtyToDeduct <= 0) break;
            const take = Math.min(qtyToDeduct, batch.remainingQuantity);
            const rem = batch.remainingQuantity - take;
            updatedBatches = updatedBatches.map(b => b.id === batch.id ? {
              ...b,
              remainingQuantity: rem,
              status: rem === 0 ? 'out_of_stock' : rem <= 5 ? 'low_stock' : 'in_stock'
            } : b);
            qtyToDeduct -= take;
          }
        }
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_batches', JSON.stringify(updatedBatches));
      }
      return updatedBatches;
    });

    // Deduct product stock
    setProducts(prev => {
      const stockDeductions: Record<string, number> = {};
      for (const cartItem of newOrder.items) {
        stockDeductions[cartItem.product.id] = (stockDeductions[cartItem.product.id] || 0) + cartItem.quantity;
      }
      return prev.map(p => {
        if (p.id in stockDeductions) {
          const newStock = Math.max(0, p.stock - stockDeductions[p.id]);
          return {
            ...p,
            stock: newStock,
            status: newStock === 0 ? 'out_of_stock' : newStock <= p.minStock ? 'low_stock' : 'in_stock'
          };
        }
        return p;
      });
    });

    // Add movement
    newOrder.items.forEach(cartItem => {
      const mov: StockMovement = {
        id: `mov-${Date.now()}-${Math.random()}`,
        type: 'pos_sale',
        sku: cartItem.product.sku,
        productName: cartItem.product.name,
        qtyDelta: -cartItem.quantity,
        fromZone: cartItem.product.warehouseZone,
        branchId: newOrder.branchId,
        branchName: newOrder.branchName,
        timestamp: new Date().toISOString(),
        operator: user.name,
        referenceNo: newOrder.orderNumber,
        batchNo: cartItem.product.batchNo || undefined
      };
      setMovements(m => [mov, ...m]);

      // POST Stock movement to server
      fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...mov, isMovement: true, movementType: mov.type, qtyDelta: -Number(cartItem.quantity) })
      }).catch(e => console.warn('Could not post stock movement:', e));
    });

    logActivity(
      'Completed POS Checkout Sale',
      'pos',
      newOrder.orderNumber,
      `POS Checkout processed by Cashier: ${user.name} at branch "${newOrder.branchName}". Payment Method: ${newOrder.paymentMethod.toUpperCase()}. Sale Total: ₹${newOrder.total.toFixed(2)}. Items sold: ${newOrder.items.map(i => `${i.product.name} (x${i.quantity})`).join(', ')}.`
    );

    quickNotification('POS Order Completed', `Order ${newOrder.orderNumber} (₹${newOrder.total.toFixed(2)}) processed at ${newOrder.branchName}.`, 'success');
  };

  const addEvent = async (eventData: Omit<SalesEvent, 'id' | 'currentRevenue' | 'booksSoldQty' | 'booksSoldRevenue' | 'giftsSoldQty' | 'giftsSoldRevenue'>) => {
    const newEvent: SalesEvent = {
      ...eventData,
      id: `evt-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      branchId: eventData.branchId || currentBranch?.id || 'branch-mayapur-hq',
      branchName: eventData.branchName || currentBranch?.name || 'Mayapur HQ Central',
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newEvent)
      });
      const data = await res.json();
      if (data.success && data.event) {
        setEvents(prev => prev.map(e => e.id === newEvent.id ? { ...e, ...data.event } : e));
      }
    } catch (e) {
      console.warn('Could not post sales event:', e);
    }

    quickNotification('Sales Event Created', `Event "${newEvent.name}" is now registered for ${newEvent.branchName}.`, 'success');
  };

  const updateEvent = async (id: string, updates: Partial<SalesEvent>) => {
    setEvents(prev => prev.map(evt => evt.id === id ? { ...evt, ...updates } : evt));
    try {
      await fetch('/api/events', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, updates })
      });
    } catch (e) {
      console.warn('Could not update sales event on server:', e);
    }
  };

  const deleteEvent = async (id: string) => {
    const target = allEvents.find(e => String(e.id) === String(id)) || events.find(e => String(e.id) === String(id));
    setAllEvents(prev => prev.filter(evt => String(evt.id) !== String(id)));
    setEvents(prev => prev.filter(evt => String(evt.id) !== String(id)));
    if (target) {
      try {
        await fetch(`/api/events?id=${id}&deletedBy=${encodeURIComponent(user?.name || 'Store Staff')}`, {
          method: 'DELETE'
        });
      } catch (e) {
        console.warn('Could not soft-delete event on server:', e);
      }

      await fetchRecycleBin();

      logActivity(
        'Moved Event to Recycle Bin',
        'events',
        id,
        `Moved sales event "${target.name}" to Recycle Bin. Soft-deleted by ${user?.name || 'Store Staff'}.`
      );
      quickNotification('Event Moved to Recycle Bin', `Event "${target.name}" moved to Recycle Bin.`, 'warning');
    }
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
      // If cashier explicitly selected/scanned a specific batch ID:
      if (requestedBatchId) {
        const targetBatch = batches.find(b => b.id === requestedBatchId);
        const bId = targetBatch?.id;
        const bNum = targetBatch?.batchNo || product.batchNo;
        const bPrice = targetBatch ? targetBatch.sellingPrice : product.price;
        const bCost = targetBatch ? targetBatch.costPrice : product.cost;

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
      branchId: recordData.branchId || currentBranch?.id || 'branch-mayapur-hq',
      branchName: recordData.branchName || currentBranch?.name || 'Mayapur HQ Central'
    };
    setBarcodes(prev => [newRec, ...prev]);
    quickNotification('Barcode Batch Generated', `Created ${newRec.printCount} labels for SKU ${newRec.sku} at ${newRec.branchName}.`, 'success');
  };

  const addSalesTag = (tagData: Omit<SalesTag, 'id'>) => {
    const newTag: SalesTag = {
      ...tagData,
      id: `tag-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      badgeColor: tagData.badgeColor || (tagData.discount === 100 ? 'bg-red-50 text-red-700 border border-red-200' : tagData.discount > 0 ? 'bg-amber-50 text-[#D97706] border border-amber-200' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300')
    };
    setSalesTags(prev => {
      const updated = [...prev, newTag];
      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_sales_tags', JSON.stringify(updated));
      }
      return updated;
    });
    logActivity('Create Sales Tag', 'POS / Pricing', newTag.id, `Created sales tag "${newTag.name}" (${newTag.discount}% discount)`);
    quickNotification('Sales Tag Created', `Added tag "${newTag.name}" with ${newTag.discount}% discount.`, 'success');
  };

  const updateSalesTag = (tag: SalesTag) => {
    setSalesTags(prev => {
      const updated = prev.map(t => t.id === tag.id ? tag : t);
      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_sales_tags', JSON.stringify(updated));
      }
      return updated;
    });
    logActivity('Update Sales Tag', 'POS / Pricing', tag.id, `Updated sales tag "${tag.name}" (${tag.discount}% discount)`);
    quickNotification('Sales Tag Updated', `Updated tag "${tag.name}".`, 'success');
  };

  const deleteSalesTag = (id: string) => {
    const target = salesTags.find(t => t.id === id);
    if (target?.name === 'Standard Retail') {
      quickNotification('Cannot Delete', 'Standard Retail tag is required by the system.', 'alert');
      return;
    }
    setSalesTags(prev => {
      const updated = prev.filter(t => t.id !== id);
      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_sales_tags', JSON.stringify(updated));
      }
      return updated;
    });
    if (target) {
      logActivity('Delete Sales Tag', 'POS / Pricing', id, `Deleted sales tag "${target.name}"`);
      quickNotification('Sales Tag Removed', `Deleted tag "${target.name}".`, 'warning');
    }
  };

  const addZone = (newZone: Omit<WarehouseZone, 'id' | 'currentOccupancy' | 'activeSKUs'> & { id?: string }) => {
    const zoneId = newZone.id || `zone-${Date.now().toString(36)}`;
    const zoneToAdd: WarehouseZone = {
      ...newZone,
      id: zoneId,
      branchId: newZone.branchId || currentBranch?.id || 'branch-mayapur-hq',
      branchName: newZone.branchName || currentBranch?.name || 'Mayapur HQ Central',
      currentOccupancy: 0,
      activeSKUs: 0,
      warehouseName: newZone.warehouseName || `${currentBranch?.name || 'Mayapur HQ'} Storage`,
      tempType: newZone.tempType || 'ambient',
      description: newZone.description || '',
      capacity: Number(newZone.capacity) || 1000,
      manager: newZone.manager || user?.name || 'Store Manager'
    };
    setZones(prev => {
      const updated = [...prev, zoneToAdd];
      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_zones', JSON.stringify(updated));
      }
      return updated;
    });

    logActivity('Create Zone', 'Warehouse / Zones', zoneToAdd.id, `Created warehouse storage zone "${zoneToAdd.name}" (${zoneToAdd.code}) under ${zoneToAdd.warehouseName}`);
    quickNotification('Zone Created', `Added warehouse storage zone "${zoneToAdd.name}" at ${zoneToAdd.branchName}.`, 'success');
  };

  const updateZone = (id: string, updates: Partial<WarehouseZone>) => {
    setZones(prev => {
      const updated = prev.map(z => z.id === id ? { ...z, ...updates } : z);
      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_zones', JSON.stringify(updated));
      }
      return updated;
    });

    logActivity('Update Zone', 'Warehouse / Zones', id, `Updated warehouse storage zone configuration for "${updates.name || id}"`);
    quickNotification('Zone Updated', `Updated storage zone "${updates.name || id}".`, 'success');
  };

  const deleteZone = (id: string) => {
    const target = zones.find(z => z.id === id);
    if (!target) return;
    
    // Check if products are currently mapped to this zone
    const productsInZone = products.filter(p => isProductInZone(p, target, zones));
    if (productsInZone.length > 0) {
      quickNotification(
        'Cannot Delete Zone',
        `There are ${productsInZone.length} active products stored in "${target.name}". Reassign products before deleting.`,
        'alert'
      );
      return;
    }

    setZones(prev => {
      const updated = prev.filter(z => z.id !== id);
      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_zones', JSON.stringify(updated));
      }
      return updated;
    });

    logActivity('Delete Zone', 'Warehouse / Zones', id, `Deleted warehouse storage zone "${target.name}" (${target.code})`);
    quickNotification('Zone Removed', `Deleted storage zone "${target.name}".`, 'warning');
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
        headers: { 'Content-Type': 'application/json' },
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
        headers: { 'Content-Type': 'application/json' },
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
        { method: 'DELETE' }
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
      const res = await fetch('/api/recycle-bin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore', type, id }),
      }).then(r => r.json());

      if (res.success) {
        // Re-fetch affected active collections and recycle bin
        const [prodRes, usrRes, inwRes, evtRes] = await Promise.all([
          fetch('/api/products').then(r => r.json()).catch(() => ({ success: false })),
          fetch('/api/users').then(r => r.json()).catch(() => ({ success: false })),
          fetch('/api/inward').then(r => r.json()).catch(() => ({ success: false })),
          fetch('/api/events').then(r => r.json()).catch(() => ({ success: false })),
          fetchRecycleBin(),
        ]);

        if (prodRes.success && Array.isArray(prodRes.products)) setProducts(prodRes.products);
        if (usrRes.success && Array.isArray(usrRes.users)) setUsers(usrRes.users);
        if (inwRes.success && Array.isArray(inwRes.inwardNotes)) setInwardNotes(inwRes.inwardNotes);
        if (evtRes.success && Array.isArray(evtRes.events)) setEvents(evtRes.events);

        logActivity(
          'Restored Record from Recycle Bin',
          'recycle_bin',
          id,
          `Restored ${type} record (ID: ${id}) back into active system.`
        );
        quickNotification('Record Restored', `Successfully restored ${type} back to active catalog.`, 'success');
        return true;
      }
    } catch (error) {
      console.error('Failed to restore item:', error);
    }
    quickNotification('Restore Failed', 'Could not restore record. Please try again.', 'alert');
    return false;
  };

  const permanentDeleteItem = async (type: RecycleItemType, id: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/recycle-bin?type=${type}&id=${id}`, {
        method: 'DELETE',
      }).then(r => r.json());

      if (res.success) {
        setRecycleBinItems(prev => prev.filter(i => !(i.type === type && i.id === id)));
        logActivity(
          'Permanently Deleted Record',
          'recycle_bin',
          id,
          `Permanently purged ${type} record (ID: ${id}) from the database.`
        );
        quickNotification('Permanently Deleted', `The record was permanently deleted forever.`, 'info');
        return true;
      }
    } catch (error) {
      console.error('Failed to permanently delete item:', error);
    }
    quickNotification('Action Failed', 'Could not permanently delete record.', 'alert');
    return false;
  };

  const emptyRecycleBin = async (type?: RecycleItemType): Promise<boolean> => {
    try {
      const res = await fetch('/api/recycle-bin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'empty', type }),
      }).then(r => r.json());

      if (res.success) {
        if (type) {
          setRecycleBinItems(prev => prev.filter(i => i.type !== type));
        } else {
          setRecycleBinItems([]);
        }
        logActivity(
          'Emptied Recycle Bin',
          'recycle_bin',
          type || 'ALL',
          `Purged all deleted records from the Recycle Bin (${res.deletedCount || 0} records).`
        );
        quickNotification('Recycle Bin Cleared', `Successfully purged ${res.deletedCount || 0} records.`, 'success');
        return true;
      }
    } catch (error) {
      console.error('Failed to empty recycle bin:', error);
    }
    quickNotification('Action Failed', 'Could not empty the recycle bin.', 'alert');
    return false;
  };

  const transferStock = (sku: string, fromZone: string, toZone: string, qty: number, batchNo: string, refNo: string) => {
    const prod = products.find(p => p.sku === sku);
    if (!prod) return;

    // Update product's warehouse zone (since simple product model has a single warehouseZone)
    setProducts(prev => prev.map(p => p.sku === sku ? { ...p, warehouseZone: toZone } : p));

    // Create detailed real-time chronological audit trail record
    const mov: StockMovement = {
      id: `mov-${Date.now()}-${Math.random()}`,
      type: 'zone_transfer',
      sku,
      productName: prod.name,
      qtyDelta: qty, // or 0 since it is a zone transfer, let's represent the qty moved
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
      headers: { 'Content-Type': 'application/json' },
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

    // Update product overall stock
    setProducts(prev => prev.map(p => {
      if (p.sku === sku) {
        const newStock = Math.max(0, p.stock + qtyDelta);
        return {
          ...p,
          stock: newStock,
          status: newStock === 0 ? 'out_of_stock' : newStock <= p.minStock ? 'low_stock' : 'in_stock'
        };
      }
      return p;
    }));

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
      headers: { 'Content-Type': 'application/json' },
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

  const login = (email: string, pass: string, selectedBranchId?: string, overrideUser?: UserProfile): boolean => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanNorm = cleanEmail.replace(/yy+/g, 'y');
    const foundUser = overrideUser || users.find(u => {
      const uEmail = u.email.trim().toLowerCase();
      const uNorm = uEmail.replace(/yy+/g, 'y');
      return (uEmail === cleanEmail || uNorm === cleanNorm) && u.password === pass;
    });

    if (foundUser) {
      if (!foundUser.isActive) {
        quickNotification('Access Denied', 'This user account is currently deactivated.', 'alert');
        return false;
      }

      // Security Guard: Prevent non-superadmin active sessions from unauthorized privilege escalation
      if (isSuperAdmin(foundUser) && user && !isSuperAdmin(user) && user.id !== foundUser.id && !pass) {
        quickNotification('Access Denied', 'Privilege escalation blocked. Authorized Super Admin session required.', 'alert');
        return false;
      }

      // If user wasn't in users state, append them to users
      if (!users.some(u => u.id === foundUser.id || u.email.toLowerCase() === foundUser.email.toLowerCase())) {
        setUsers(prev => {
          const next = [...prev, foundUser];
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_users', JSON.stringify(next));
          }
          return next;
        });
      }

      // Determine target branch
      let targetBranch: Branch;
      if (selectedBranchId === 'all-branches') {
        targetBranch = isSuperAdmin(foundUser) ? GLOBAL_ALL_BRANCHES : resolveBranchForUser(foundUser, branches);
      } else if (selectedBranchId) {
        const allowed = userAccessibleBranches(foundUser);
        const match = allowed.find(b => b.id === selectedBranchId);
        targetBranch = match || resolveBranchForUser(foundUser, branches);
      } else {
        targetBranch = resolveBranchForUser(foundUser, branches);
      }

      setIsAuthenticated(true);
      setUser(foundUser);
      setCurrentBranchState(targetBranch);

      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_auth', 'true');
        localStorage.setItem('iskcon_erp_user', JSON.stringify(foundUser));
        localStorage.setItem('iskcon_erp_current_branch', JSON.stringify(targetBranch));
      }
      quickNotification('Hare Krishna!', `Welcome back, ${foundUser.name}. Active Branch: ${targetBranch.name}.`, 'success');
      
      // Seed audit log for login immediately with localized state sync
      const logData: AuditLog = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        userId: foundUser.id,
        staffName: foundUser.name,
        role: foundUser.role,
        branch: targetBranch.name,
        branchId: targetBranch.id,
        action: 'User Login',
        module: 'settings',
        referenceNo: foundUser.id,
        details: `Staff member "${foundUser.name}" (${foundUser.role}) logged in successfully to branch "${targetBranch.name}" (${targetBranch.code}).`,
        timestamp: new Date().toISOString()
      };
      setAuditLogs(prev => [logData, ...prev]);
      
      fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(logData),
      }).catch(e => console.warn(e));

      // Auto-route on login if they don't have access to dashboard
      const isEventUser = foundUser.role === 'Event Staff / Stall Manager' || isEventStaff(foundUser);
      const allowed = foundUser.permissions && foundUser.permissions.length > 0
        ? foundUser.permissions
        : (getDefaultPermissionsForRole(foundUser.role) as ModuleType[]);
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

  const resetUserPassword = async (email: string, newPass: string): Promise<boolean> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanNorm = cleanEmail.replace(/yy+/g, 'y');
    let targetUser = users.find(u => {
      const uEmail = u.email.trim().toLowerCase();
      const uNorm = uEmail.replace(/yy+/g, 'y');
      return uEmail === cleanEmail || uNorm === cleanNorm;
    });

    if (!targetUser) {
      try {
        const res = await fetch('/api/users', { cache: 'no-store' });
        const data = await res.json();
        if (res.ok && data.success && Array.isArray(data.users)) {
          hasSyncedUsersFromServerRef.current = true;
          setUsers(data.users);
          targetUser = data.users.find((u: UserProfile) => {
            const uEmail = u.email.trim().toLowerCase();
            const uNorm = uEmail.replace(/yy+/g, 'y');
            return uEmail === cleanEmail || uNorm === cleanNorm;
          });
        }
      } catch (e) {}
    }

    if (!targetUser) {
      quickNotification('Account Not Found', `No user account found matching "${email}".`, 'alert');
      return false;
    }

    try {
      const res = await fetch('/api/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: targetUser.id, password: newPass })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.user) {
        quickNotification('Passcode Reset Failed', data?.error || 'Could not persist new passcode to database.', 'alert');
        return false;
      }

      const savedUser: UserProfile = data.user;
      setUsers(prev => {
        const next = prev.map(u => (u.id === targetUser!.id ? savedUser : u));
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_users', JSON.stringify(next));
        }
        return next;
      });
      if (user && user.id === targetUser.id) {
        setUser(prev => ({ ...prev, ...savedUser }));
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_user', JSON.stringify({ ...user, ...savedUser }));
        }
      }
    } catch (e: any) {
      console.error('Could not persist reset password to server:', e);
      quickNotification('Passcode Reset Failed', e?.message || 'Network error while updating passcode.', 'alert');
      return false;
    }

    const logData: AuditLog = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      userId: targetUser.id,
      staffName: targetUser.name,
      role: targetUser.role,
      branch: targetUser.branch,
      action: 'Passcode Reset',
      module: 'settings',
      referenceNo: targetUser.id,
      details: `Passcode was successfully reset for staff account "${targetUser.name}" (${targetUser.email}).`,
      timestamp: new Date().toISOString()
    };
    setAuditLogs(prev => [logData, ...prev]);

    fetch('/api/audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(logData),
    }).catch(e => console.warn(e));

    quickNotification('Passcode Reset Successful', `New passcode saved for ${targetUser.name}. You can now authenticate.`, 'success');
    return true;
  };

  const logout = () => {
    if (user) {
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(logData),
      }).catch(e => console.warn(e));
    }

    setIsAuthenticated(false);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('iskcon_erp_auth');
      localStorage.removeItem('iskcon_erp_user');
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
        zones,
        addZone,
        updateZone,
        deleteZone,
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
        isInitialLoading,
        categories,
        addCategory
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
