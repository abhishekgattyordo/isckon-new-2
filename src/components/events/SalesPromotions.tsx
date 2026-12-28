'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';
import { Product, SalesEvent, StockMovement, EventAllocation, EventTransaction } from '../../types';
import {
  Flame,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  Sparkles,
  Gift,
  AlertCircle,
  MapPin,
  Calendar,
  Phone,
  User,
  ShoppingBag,
  IndianRupee,
  Receipt,
  FileSpreadsheet,
  TrendingUp,
  Boxes,
  ArrowLeftRight,
  Printer,
  Download,
  Eye,
  Check,
  Ban,
  Search,
  ShoppingCart,
  Percent,
  ChevronRight,
  FileText,
  Bookmark,
  Building,
  RefreshCw,
  Tags,
  Mail,
  Store,
  ShieldCheck,
  ShieldAlert,
  ArrowLeft,
  LayoutGrid,
  Table
} from 'lucide-react';
import { isSuperAdmin, isBranchAdmin, isEventStaff } from '../../lib/authUtils';
import {
  exportEventToExcel,
  exportEventToPdf,
  exportEventToCsv,
  EventExportData,
  exportDiscountLedgerToExcel,
  exportDiscountLedgerToPdf,
  exportDiscountLedgerToCsv
} from '../../lib/exportUtils';

const EVENT_TYPES = [
  'Janmashtami Festival',
  'Rath Yatra',
  'Book Fair',
  'Temple Festival',
  'College Book Distribution',
  'Spiritual Exhibition',
  'Weekend Outreach Program',
  'Donation Drive',
  'Mobile Book Stall',
  'Special Campaign'
];

export const SalesPromotions: React.FC = () => {
  const {
    products,
    updateProduct,
    events,
    addEvent,
    updateEvent,
    deleteEvent,
    quickNotification,
    user,
    currentBranch,
    users,
    allocations,
    setAllocations,
    fetchAllocations,
    getAuthHeaders
  } = useERP();

  // Navigation State
  const [activeTab, setActiveTab] = useState<'directory' | 'workspace' | 'report'>('directory');
  const [directoryViewMode, setDirectoryViewMode] = useState<'grid' | 'table'>('table');
  const [reportEventId, setReportEventId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname;
      const match = path.match(/\/sales-events\/report\/([a-zA-Z0-9_-]+)/);
      if (match && match[1]) return match[1];
    }
    return '';
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname;
      const reportMatch = path.match(/\/sales-events\/report\/([a-zA-Z0-9_-]+)/);
      if (reportMatch && reportMatch[1]) {
        setReportEventId(reportMatch[1]);
        setActiveTab('report');
        return;
      }
      const workspaceMatch = path.match(/\/sales-events\/workspace\/([a-zA-Z0-9_-]+)/);
      if (workspaceMatch && workspaceMatch[1]) {
        setSelectedEventId(workspaceMatch[1]);
        setActiveTab('workspace');
      }
    }
  }, []);
  const [selectedEventId, setSelectedEventId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const path = window.location.pathname;
      const workspaceMatch = path.match(/\/sales-events\/workspace\/([a-zA-Z0-9_-]+)/);
      if (workspaceMatch && workspaceMatch[1]) return workspaceMatch[1];
      const stored = localStorage.getItem('iskcon_erp_selected_event_id');
      if (stored) return stored;
    }
    return '';
  });
  const [workspaceSubTab, setWorkspaceSubTab] = useState<'dashboard' | 'inventory' | 'pos' | 'reports' | 'discount_ledger'>('dashboard');

  // Form States
  const [isCreating, setIsCreating] = useState(false);
  const [customEventType, setCustomEventType] = useState('');
  const [newEvent, setNewEvent] = useState({
    name: '',
    type: 'Book Fair' as any,
    description: '',
    location: '',
    address: '',
    organizer: '',
    startDate: '',
    startTime: '09:00',
    endDate: '',
    endTime: '21:00',
    notes: '',
    targetRevenue: 100000,
    discountRule: '',
    stalls: [
      {
        id: `stall-${Date.now()}-1`,
        stallName: '',
        managerName: '',
        managerContact: '',
        managerEmail: '',
        locationSpot: ''
      }
    ]
  });

  // Current selected event object
  const selectedEvent = events?.find(e => e?.id === selectedEventId) || events?.[0] || null;

  // Dynamic transactions state from database
  const [eventTransactions, setEventTransactions] = useState<EventTransaction[]>([]);
  const [isLoadingEventData, setIsLoadingEventData] = useState(false);

  // Synchronize selectedEventId when events list loads from database
  useEffect(() => {
    if (events.length > 0) {
      if (!selectedEventId || !events.some(e => e.id === selectedEventId)) {
        const fallbackId = events[0].id;
        setSelectedEventId(fallbackId);
        if (typeof window !== 'undefined') {
          localStorage.setItem('iskcon_erp_selected_event_id', fallbackId);
        }
      }
    }
  }, [events, selectedEventId]);

  // Session Stall Mapping & Security Access Control
  const userRole = user?.role || 'Store Executive';
  const userId = (user?.id || '').trim();
  const userEmail = (user?.email || '').trim().toLowerCase();
  const isSuper = isSuperAdmin(user);
  const isBranchAdminUser = isBranchAdmin(user);
  const isStaffOnly = user?.role === 'Event Staff / Stall Manager' || isEventStaff(user);
  const isEventOwner = Boolean(
    !isStaffOnly &&
    selectedEvent && (
      (selectedEvent.managerName && user?.name && selectedEvent.managerName.toLowerCase().includes(user.name.toLowerCase())) ||
      (selectedEvent.description && userEmail && selectedEvent.description.toLowerCase().includes(userEmail))
    )
  );
  const canAdminOverride = isSuper || isBranchAdminUser || isEventOwner;

  const isStallAssignedToUser = useCallback((stall: { managerId?: string | null; managerEmail?: string | null }) => {
    if (!stall) return false;
    if (userId && stall.managerId && stall.managerId.trim() === userId) return true;
    if (userEmail && stall.managerEmail && stall.managerEmail.trim().toLowerCase() === userEmail) return true;
    return false;
  }, [userId, userEmail]);

  // Stalls configured under the active event
  const stallsInEvent = useMemo(() => {
    return selectedEvent?.stalls && selectedEvent.stalls.length > 0
      ? selectedEvent.stalls
      : [];
  }, [selectedEvent?.stalls]);

  // Stalls assigned to the logged-in user (by managerId or case-insensitive managerEmail)
  const userAssignedStalls = useMemo(() => {
    if (!userId && !userEmail) return [];
    return stallsInEvent.filter(s => isStallAssignedToUser(s));
  }, [stallsInEvent, isStallAssignedToUser, userId, userEmail]);

  useEffect(() => {
    if (isStaffOnly && workspaceSubTab === 'inventory') {
      setWorkspaceSubTab('dashboard');
    }
  }, [isStaffOnly, workspaceSubTab]);

  // Filtered Events Directory for non-admin event staff / stall managers
  const directoryEvents = useMemo(() => {
    if (!events) return [];
    if (!isStaffOnly || isSuper || isBranchAdminUser) {
      return events;
    }
    return events.filter(event => {
      if (!event) return false;
      const stalls = event.stalls || [];
      return stalls.some(s => isStallAssignedToUser(s));
    });
  }, [events, isStaffOnly, isSuper, isBranchAdminUser, isStallAssignedToUser]);

  // Events Directory Tabs, Search, Filters & Pagination States
  const [directoryTab, setDirectoryTab] = useState<'present' | 'past'>('present');
  const [directorySearch, setDirectorySearch] = useState('');
  const [directoryStatusFilter, setDirectoryStatusFilter] = useState('all');
  const [directoryPage, setDirectoryPage] = useState(1);
  const [directoryRowsPerPage, setDirectoryRowsPerPage] = useState(10);

  // Filtered & Paginated Directory Events
  const filteredDirectoryEvents = useMemo(() => {
    let list = directoryEvents || [];
    
    // Tab filter: Present (active / upcoming) vs Past (ended / completed / closed / refunded)
    list = list.filter(event => {
      if (!event) return false;
      const status = (event.status || 'upcoming').toLowerCase();
      const isPast = status === 'ended' || status === 'completed' || status === 'closed' || status === 'refunded';
      if (directoryTab === 'present') {
        return !isPast;
      } else {
        return isPast;
      }
    });

    // Status dropdown filter
    if (directoryStatusFilter !== 'all') {
      list = list.filter(event => (event?.status || '').toLowerCase() === directoryStatusFilter.toLowerCase());
    }

    // Search query filter (Event Name, Type, Manager Name, Location)
    if (directorySearch.trim()) {
      const q = directorySearch.trim().toLowerCase();
      list = list.filter(event => {
        if (!event) return false;
        const name = (event.name || '').toLowerCase();
        const type = (event.type || '').toLowerCase();
        const manager = (event.managerName || '').toLowerCase();
        const location = (event.stallLocation || '').toLowerCase();
        return name.includes(q) || type.includes(q) || manager.includes(q) || location.includes(q);
      });
    }

    return list;
  }, [directoryEvents, directoryTab, directoryStatusFilter, directorySearch]);

  // Reset page when filters change
  useEffect(() => {
    setDirectoryPage(1);
  }, [directoryTab, directorySearch, directoryStatusFilter, directoryRowsPerPage]);

  const totalDirectoryPages = Math.ceil(filteredDirectoryEvents.length / directoryRowsPerPage) || 1;
  const paginatedDirectoryEvents = useMemo(() => {
    const start = (directoryPage - 1) * directoryRowsPerPage;
    return filteredDirectoryEvents.slice(start, start + directoryRowsPerPage);
  }, [filteredDirectoryEvents, directoryPage, directoryRowsPerPage]);

  const presentEventsCount = useMemo(() => {
    return (directoryEvents || []).filter(event => {
      if (!event) return false;
      const status = (event.status || 'upcoming').toLowerCase();
      return status !== 'ended' && status !== 'completed' && status !== 'closed' && status !== 'refunded';
    }).length;
  }, [directoryEvents]);

  const pastEventsCount = useMemo(() => {
    return (directoryEvents || []).filter(event => {
      if (!event) return false;
      const status = (event.status || 'upcoming').toLowerCase();
      return status === 'ended' || status === 'completed' || status === 'closed' || status === 'refunded';
    }).length;
  }, [directoryEvents]);

  // Active Stall ID for POS & Ledger
  // Admins can toggle between 'all' and any specific stall.
  // Non-admins are locked strictly to their assigned stall.
  const [activeStallId, setActiveStallId] = useState<string>('all');
  const [ledgerStallFilter, setLedgerStallFilter] = useState<string>('all');

  useEffect(() => {
    if (!canAdminOverride) {
      if (userAssignedStalls.length > 0) {
        setActiveStallId(userAssignedStalls[0].id);
        setLedgerStallFilter(userAssignedStalls[0].id);
      } else {
        setActiveStallId('none');
        setLedgerStallFilter('none');
      }
    } else {
      setActiveStallId(prev => (prev === 'all' || stallsInEvent.some(s => s.id === prev)) ? prev : 'all');
      setLedgerStallFilter(prev => (prev === 'all' || stallsInEvent.some(s => s.id === prev)) ? prev : 'all');
    }
  }, [selectedEventId, userEmail, canAdminOverride, userAssignedStalls, stallsInEvent]);

  // Selected Stall object
  const currentStall = useMemo(() => {
    if (activeStallId === 'all' || activeStallId === 'none') return null;
    return stallsInEvent.find(s => s.id === activeStallId) || null;
  }, [stallsInEvent, activeStallId]);

  // Robust stall-to-allocation matching helper
  const isAllocForStall = useCallback((
    alloc: EventAllocation,
    stall: { id?: string; stallName?: string; managerId?: string; managerEmail?: string }
  ): boolean => {
    if (!stall) return false;
    if (alloc.stallId && stall.id && alloc.stallId === stall.id) return true;
    if (alloc.managerId && stall.managerId && alloc.managerId.trim() === stall.managerId.trim()) {
      return true;
    }
    if (
      alloc.managerEmail &&
      stall.managerEmail &&
      alloc.managerEmail.trim().toLowerCase() === stall.managerEmail.trim().toLowerCase()
    ) {
      return true;
    }
    if (
      !alloc.stallId &&
      alloc.stallName &&
      stall.stallName &&
      alloc.stallName.trim().toLowerCase() === stall.stallName.trim().toLowerCase()
    ) {
      return true;
    }
    return false;
  }, []);

  const reportEvent = events.find(e => e.id === reportEventId) || selectedEvent;

  const reportAllocations = useMemo(() => {
    if (!reportEvent) return [];
    const eventAllocs = allocations.filter(a => a.eventId === reportEvent.id);
    if (isStaffOnly) {
      if (userAssignedStalls.length === 0) return [];
      return eventAllocs.filter(a => userAssignedStalls.some(s => isAllocForStall(a, s)));
    }
    return eventAllocs;
  }, [allocations, reportEvent, isStaffOnly, userAssignedStalls, isAllocForStall]);

  const reportTransactions = useMemo(() => {
    return eventTransactions.filter(tx => tx.eventId === reportEvent?.id || tx.eventId === reportEventId);
  }, [eventTransactions, reportEvent?.id, reportEventId]);

  const reportSummary = useMemo(() => {
    const totalAllocated = reportAllocations.reduce((acc, a) => acc + a.allocatedQty, 0);
    const totalSold = reportAllocations.reduce((acc, a) => acc + a.soldQty, 0);
    const totalDamaged = reportAllocations.reduce((acc, a) => acc + a.damagedQty, 0);
    const totalRemaining = reportAllocations.reduce((acc, a) => acc + Math.max(0, a.allocatedQty - a.soldQty - a.damagedQty), 0);
    const totalRevenue = reportTransactions.reduce((acc, t) => acc + t.total, 0) || reportAllocations.reduce((acc, a) => acc + (a.soldQty * a.price), 0);
    const cashCollection = reportTransactions
      .filter(t => t.paymentMethod === 'cash')
      .reduce((acc, t) => acc + t.total, 0) || (totalRevenue * 0.4);
    const upiCollection = reportTransactions
      .filter(t => t.paymentMethod === 'upi')
      .reduce((acc, t) => acc + t.total, 0) || (totalRevenue * 0.6);
    const totalTransactions = reportTransactions.length || reportAllocations.filter(a => a.soldQty > 0).length;
    const avgTicketValue = totalTransactions > 0 ? totalRevenue / totalTransactions : 0;

    return {
      totalRevenue,
      totalTransactions,
      cashCollection,
      upiCollection,
      avgTicketValue,
      totalAllocated,
      totalSold,
      totalDamaged,
      totalRemaining
    };
  }, [reportAllocations, reportTransactions]);

  const handleExportPdf = () => {
    if (!reportEvent) return;
    const exportData: EventExportData = {
      event: {
        id: reportEvent.id,
        name: reportEvent.name,
        eventType: reportEvent.type,
        startDate: reportEvent.startDate,
        endDate: reportEvent.endDate,
        stallLocation: reportEvent.stallLocation,
        stallManager: reportEvent.managerName,
        targetSales: reportEvent.targetRevenue,
        status: reportEvent.status
      },
      allocations: reportAllocations.map(a => ({
        sku: a.sku,
        productName: a.productName,
        category: products.find(p => p.sku === a.sku)?.category || 'Books',
        allocatedQty: a.allocatedQty,
        soldQty: a.soldQty,
        damagedQty: a.damagedQty,
        returnedQty: a.returnedQty || 0,
        price: a.price
      })),
      transactions: reportTransactions.map(t => ({
        orderNumber: t.orderNumber,
        timestamp: t.timestamp,
        cashierName: t.cashierName,
        paymentMethod: t.paymentMethod,
        subtotal: t.subtotal,
        discountAmount: t.discountAmount,
        taxAmount: t.taxAmount,
        total: t.total,
        items: t.items
      })),
      summary: reportSummary
    };
    exportEventToPdf(exportData);
    quickNotification('PDF Exported', `Detailed report for "${reportEvent.name}" generated successfully.`, 'success');
  };

  const handleExportExcel = () => {
    if (!reportEvent) return;
    const exportData: EventExportData = {
      event: {
        id: reportEvent.id,
        name: reportEvent.name,
        eventType: reportEvent.type,
        startDate: reportEvent.startDate,
        endDate: reportEvent.endDate,
        stallLocation: reportEvent.stallLocation,
        stallManager: reportEvent.managerName,
        targetSales: reportEvent.targetRevenue,
        status: reportEvent.status
      },
      allocations: reportAllocations.map(a => ({
        sku: a.sku,
        productName: a.productName,
        category: products.find(p => p.sku === a.sku)?.category || 'Books',
        allocatedQty: a.allocatedQty,
        soldQty: a.soldQty,
        damagedQty: a.damagedQty,
        returnedQty: a.returnedQty || 0,
        price: a.price
      })),
      transactions: reportTransactions.map(t => ({
        orderNumber: t.orderNumber,
        timestamp: t.timestamp,
        cashierName: t.cashierName,
        paymentMethod: t.paymentMethod,
        subtotal: t.subtotal,
        discountAmount: t.discountAmount,
        taxAmount: t.taxAmount,
        total: t.total,
        items: t.items
      })),
      summary: reportSummary
    };
    exportEventToExcel(exportData);
    quickNotification('Excel Exported', `Audit report for "${reportEvent.name}" downloaded successfully.`, 'success');
  };

  // Filtered allocations for POS Checkout
  const posAllocations = useMemo(() => {
    const eventAllocs = allocations.filter(
      a => a.eventId === selectedEventId || a.eventId === selectedEvent?.id
    );

    if (!canAdminOverride) {
      // Non-admin: strictly limited to items in their assigned stalls
      if (userAssignedStalls.length === 0) return [];
      const targetStall = currentStall || userAssignedStalls[0];
      return eventAllocs.filter(a => isAllocForStall(a, targetStall));
    }

    // Admin view
    if (activeStallId === 'all') {
      return eventAllocs;
    }
    if (currentStall) {
      return eventAllocs.filter(a => isAllocForStall(a, currentStall));
    }
    return eventAllocs;
  }, [
    allocations,
    selectedEventId,
    selectedEvent?.id,
    canAdminOverride,
    userAssignedStalls,
    currentStall,
    activeStallId,
    isAllocForStall
  ]);

  // Filtered allocations for the Allocated Items Ledger
  const visibleAllocations = useMemo(() => {
    const eventAllocs = allocations.filter(
      a => a.eventId === selectedEventId || a.eventId === selectedEvent?.id
    );

    if (!canAdminOverride) {
      if (userAssignedStalls.length === 0) return [];
      const targetStall = stallsInEvent.find(s => s.id === ledgerStallFilter) || userAssignedStalls[0];
      return eventAllocs.filter(a => isAllocForStall(a, targetStall));
    }

    if (ledgerStallFilter === 'all') {
      return eventAllocs;
    }
    const filteredStall = stallsInEvent.find(s => s.id === ledgerStallFilter);
    if (filteredStall) {
      return eventAllocs.filter(a => isAllocForStall(a, filteredStall));
    }
    return eventAllocs;
  }, [
    allocations,
    selectedEventId,
    selectedEvent?.id,
    canAdminOverride,
    userAssignedStalls,
    ledgerStallFilter,
    stallsInEvent,
    isAllocForStall
  ]);

  // Build POS catalog products from active stall allocations, merging central product metadata or synthesizing cross-branch items
  const posCatalogProducts = useMemo(() => {
    const prodBySku = new Map<string, Product>();
    for (const p of products) {
      if (p.sku) prodBySku.set(p.sku.trim().toUpperCase(), p);
    }

    const catalog: Product[] = [];
    const seen = new Set<string>();
    for (const alloc of posAllocations) {
      const normSku = (alloc.sku || '').trim().toUpperCase();
      if (!normSku || seen.has(normSku)) continue;
      seen.add(normSku);

      const remaining = Math.max(
        0,
        Number(alloc.allocatedQty) -
          Number(alloc.soldQty || 0) -
          Number(alloc.damagedQty || 0) -
          Number(alloc.returnedQty || 0)
      );
      const base = prodBySku.get(normSku);
      if (base) {
        catalog.push({
          ...base,
          stock: remaining,
          price: alloc.price && Number(alloc.price) > 0 ? Number(alloc.price) : base.price,
          warehouseZone: alloc.stallName ? `Stall: ${alloc.stallName}` : base.warehouseZone,
        });
      } else {
        catalog.push({
          id: `alloc-prod-${alloc.id}`,
          sku: alloc.sku,
          name: alloc.productName,
          category: alloc.category || 'Books',
          price: Number(alloc.price || 0),
          cost: 0,
          taxRate: alloc.taxRate,
          stock: remaining,
          minStock: 0,
          warehouseZone: alloc.stallName ? `Stall: ${alloc.stallName}` : 'Event Stall',
          batchNo: '',
          barcode: alloc.productBarcode || '',
          imageUrl: alloc.productImageUrl || '',
          status: remaining > 0 ? 'in_stock' : 'out_of_stock',
          lastUpdated: new Date().toISOString(),
          supplier: '',
          rating: 5,
        });
      }
    }
    return catalog;
  }, [posAllocations, products]);

  // Fetch live allocations and transactions for the active event from PostgreSQL
  const fetchLiveEventData = useCallback(async (eventId: string) => {
    if (!eventId) return;
    try {
      setIsLoadingEventData(true);
      const q = new URLSearchParams({ eventId });
      const [allocRes, txRes] = await Promise.all([
        fetch(`/api/events/allocations?${q.toString()}`, { credentials: 'include', headers: getAuthHeaders(), cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false })),
        fetch(`/api/events/transactions?eventId=${encodeURIComponent(eventId)}`, { credentials: 'include', headers: getAuthHeaders(), cache: 'no-store' }).then(r => r.json()).catch(() => ({ success: false }))
      ]);

      if (allocRes.success && Array.isArray(allocRes.allocations)) {
        setAllocations(prev => {
          const otherEventsAllocs = prev.filter(a => a.eventId !== eventId);
          return [...otherEventsAllocs, ...allocRes.allocations];
        });
      }
      if (txRes.success && Array.isArray(txRes.transactions)) {
        setEventTransactions(txRes.transactions);
      }
    } catch (err) {
      console.warn('Error fetching live allocations/transactions from database:', err);
    } finally {
      setIsLoadingEventData(false);
    }
  }, [setAllocations, getAuthHeaders]);

  useEffect(() => {
    const targetId = selectedEvent?.id || selectedEventId;
    if (targetId) {
      fetchLiveEventData(targetId);
    }
  }, [selectedEventId, selectedEvent?.id, fetchLiveEventData]);

  // Allocation Form State
  const [allocProductId, setAllocProductId] = useState('');
  const [allocQty, setAllocQty] = useState<number>(10);
  const [allocStallId, setAllocStallId] = useState('');
  const [allocDiscount, setAllocDiscount] = useState<number>(0);
  const [allocPurchasePriceInput, setAllocPurchasePriceInput] = useState<string>('');

  const selectedAllocProduct = products.find(p => p.id === allocProductId);
  const regularProductPrice = selectedAllocProduct ? selectedAllocProduct.price : 0;

  useEffect(() => {
    if (selectedAllocProduct) {
      setAllocDiscount(0);
      setAllocPurchasePriceInput(String(selectedAllocProduct.price));
    }
  }, [allocProductId]);

  const [calculatedStallMemberPurchasePrice, setCalculatedStallMemberPurchasePrice] = useState(0);

  useEffect(() => {
    if (selectedAllocProduct) {
      const base = Number(selectedAllocProduct.price || 0);
      const disc = Number(allocDiscount || 0);
      setCalculatedStallMemberPurchasePrice(Math.max(0, base - disc));
    }
  }, [selectedAllocProduct, allocDiscount]);

  const [discountLedgerEntries, setDiscountLedgerEntries] = useState<any[]>([]);
  const [ledgerSearchQuery, setLedgerSearchQuery] = useState('');
  const [ledgerEventFilter, setLedgerEventFilter] = useState('all');
  const [ledgerYearFilter, setLedgerYearFilter] = useState('all');
  const [ledgerReportMode, setLedgerReportMode] = useState<'all' | 'member' | 'event' | 'monthly' | 'yearly'>('all');
  const [selectedLedgerMemberId, setSelectedLedgerMemberId] = useState<string>('');
  const [selectedMemberModalEmail, setSelectedMemberModalEmail] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/events/discount-ledger', { credentials: 'include', headers: getAuthHeaders(), cache: 'no-store' })
      .then(r => r.json())
      .then(data => {
        if (data.success && Array.isArray(data.entries)) {
          setDiscountLedgerEntries(data.entries);
        }
      })
      .catch(() => {});
  }, [activeTab, getAuthHeaders]);

  const [emailManifestModalOpen, setEmailManifestModalOpen] = useState(false);
  const [selectedStallForEmail, setSelectedStallForEmail] = useState<any>(null);
  const [addStallModalOpen, setAddStallModalOpen] = useState(false);
  const [newStallForm, setNewStallForm] = useState({
    stallName: '',
    managerName: '',
    managerContact: '',
    managerEmail: '',
    locationSpot: ''
  });

  const handleAddStallToEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    if (selectedEvent.status === 'ended') {
      quickNotification('Event Closed', 'Cannot add stalls to a completed or closed event.', 'alert');
      return;
    }

    const currentStalls = selectedEvent.stalls && selectedEvent.stalls.length > 0 
      ? selectedEvent.stalls 
      : [{
          id: `stall-${Date.now()}-default`,
          stallName: selectedEvent.stallLocation || 'Main Stall',
          managerName: selectedEvent.managerName || 'Manager',
          managerContact: '',
          managerEmail: '',
          locationSpot: 'Main'
        }];

    const matchedMgr = users.find(
      u => u.email && newStallForm.managerEmail && u.email.toLowerCase() === newStallForm.managerEmail.toLowerCase()
    );
    const newStallObj = {
      id: `stall-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      eventId: selectedEvent.id,
      stallName: newStallForm.stallName,
      managerId: matchedMgr?.id,
      managerName: newStallForm.managerName,
      managerContact: newStallForm.managerContact,
      managerEmail: newStallForm.managerEmail,
      locationSpot: newStallForm.locationSpot
    };

    const updatedStalls = [...currentStalls, newStallObj];

    await updateEvent(selectedEvent.id, { stalls: updatedStalls });
    setAddStallModalOpen(false);
    setNewStallForm({
      stallName: '',
      managerName: '',
      managerContact: '',
      managerEmail: '',
      locationSpot: ''
    });
    quickNotification(
      'New Stall Added',
      `Stall "${newStallObj.stallName}" successfully added to event "${selectedEvent.name}".`,
      'success'
    );
  };

  // POS State
  const [posCart, setPosCart] = useState<{ product: Product; quantity: number; discount: number }[]>([]);
  const [posSearch, setPosSearch] = useState('');
  const [posPaymentMethod, setPosPaymentMethod] = useState<'cash' | 'upi'>('upi');
  const [posSalesTag, setPosSalesTag] = useState<string>('Event Standard');
  const [lastReceipt, setLastReceipt] = useState<EventTransaction | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [eventToDelete, setEventToDelete] = useState<SalesEvent | null>(null);

  // Export State
  const [isExporting, setIsExporting] = useState(false);
  const [exportType, setExportType] = useState<'pdf' | 'excel' | 'csv' | null>(null);

  // Inventory adjustment / Damage states
  const [editingAllocationId, setEditingAllocationId] = useState<string | null>(null);
  const [damagedInput, setDamagedInput] = useState<number>(0);
  const [returnedInput, setReturnedInput] = useState<number>(0);

  // Auto-generate Event Code
  const generateEventCode = (name: string, type: string) => {
    const prefix = (type || 'EVT').split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 3) || 'EVT';
    const year = new Date().getFullYear();
    const cleanName = (name || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase();
    return `${prefix}-${year}-${cleanName || 'STALL'}`;
  };

  // Create Event Handler
  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalType = newEvent.type === 'custom' ? customEventType : newEvent.type;
    const eventId = `evt-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    const createdEvent = {
      id: eventId,
      name: newEvent.name,
      type: finalType.toLowerCase().replace(/\s+/g, '_') as any,
      startDate: `${newEvent.startDate}T${newEvent.startTime}:00Z`,
      endDate: `${newEvent.endDate}T${newEvent.endTime}:00Z`,
      status: 'upcoming' as const,
      targetRevenue: Number(newEvent.targetRevenue) || 100000,
      allocatedSKUs: 0,
      discountRule: newEvent.discountRule || 'Standard discounts apply',
      description: `${newEvent.description} | Organizer: ${newEvent.organizer} | Multi-Stall Event (${newEvent.stalls.length} stalls)`,
      bannerColor: 'from-[#D97706] to-[#B45309]',
      stallLocation: newEvent.stalls.map(s => s.stallName).join(', '),
      managerName: newEvent.stalls.map(s => s.managerName).join(', '),
      branchId: currentBranch?.id || 'branch-mayapur-hq',
      branchName: currentBranch?.name || 'Mayapur HQ Central',
      stalls: newEvent.stalls.map(s => ({ ...s, eventId }))
    };

    await addEvent(createdEvent);
    setSelectedEventId(eventId);
    if (typeof window !== 'undefined') {
      localStorage.setItem('iskcon_erp_selected_event_id', eventId);
    }
    setIsCreating(false);
    setActiveTab('workspace');
    setWorkspaceSubTab('inventory');
    quickNotification('Multi-Stall Event Created', `Event "${newEvent.name}" registered successfully with ${newEvent.stalls.length} stalls.`, 'success');
  };

  // Add inventory allocation handler
  const handleAllocateInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isStaffOnly) {
      quickNotification('Unauthorized', 'Event Staff / Stall Managers cannot allocate central inventory.', 'alert');
      return;
    }
    const targetEventId = selectedEvent?.id || selectedEventId;
    if (!targetEventId) {
      quickNotification('Selection Error', 'Please select or activate an event first.', 'alert');
      return;
    }
    const product = products.find(p => p.id === allocProductId);
    if (!product) return;

    if (allocQty <= 0) {
      quickNotification('Invalid Qty', 'Allocation quantity must be greater than 0.', 'warning');
      return;
    }

    if (allocQty > product.stock) {
      quickNotification(
        'Stock Deficit',
        `Cannot allocate ${allocQty} units. Only ${product.stock} units available in central warehouse.`,
        'alert'
      );
      return;
    }

    // Deduct stock from main product
    updateProduct(product.id, {
      stock: product.stock - allocQty,
      status: (product.stock - allocQty) <= product.minStock ? 'low_stock' : 'in_stock'
    });

    const assignedStall = selectedEvent?.stalls?.find(s => s.id === allocStallId) || selectedEvent?.stalls?.[0];

    // Check if allocation already exists specifically for this event AND stall
    const existingAlloc = allocations.find(a => 
      (a.eventId === targetEventId || a.eventId === selectedEventId) && 
      a.sku === product.sku &&
      (assignedStall ? a.stallId === assignedStall.id : true)
    );
    let targetAlloc: EventAllocation;

    if (existingAlloc) {
      targetAlloc = {
        ...existingAlloc,
        allocatedQty: existingAlloc.allocatedQty + allocQty,
        regularPrice: regularProductPrice || product.price,
        stallMemberDiscount: Number(allocDiscount) || 0,
        stallMemberPurchasePrice: calculatedStallMemberPurchasePrice,
        stallId: assignedStall?.id || existingAlloc.stallId,
        stallName: assignedStall?.stallName || existingAlloc.stallName,
        managerEmail: assignedStall?.managerEmail || existingAlloc.managerEmail
      };
    } else {
      targetAlloc = {
        id: `alloc-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        eventId: targetEventId,
        sku: product.sku,
        productName: product.name,
        category: product.category,
        allocatedQty: allocQty,
        soldQty: 0,
        damagedQty: 0,
        returnedQty: 0,
        price: product.price, // Customer regular selling price remains ₹500
        regularPrice: product.price,
        stallMemberDiscount: Number(allocDiscount) || 0,
        stallMemberPurchasePrice: calculatedStallMemberPurchasePrice,
        stallId: assignedStall?.id || undefined,
        stallName: assignedStall?.stallName || 'Main Stall / Pavilion A',
        managerEmail: assignedStall?.managerEmail || 'manager@iskcon.net'
      };
    }

    // Immediate optimistic state update with localStorage persistence
    setAllocations(prev => {
      const idx = prev.findIndex(a => a.id === targetAlloc.id);
      let updated: EventAllocation[];
      if (idx !== -1) {
        updated = [...prev];
        updated[idx] = targetAlloc;
      } else {
        updated = [...prev, targetAlloc];
      }
      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_allocations', JSON.stringify(updated));
      }
      return updated;
    });

    // Persist allocation to PostgreSQL backend
    try {
      const res = await fetch('/api/events/allocations', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(targetAlloc)
      });
      const data = await res.json();
      if (data.success && data.allocation) {
        setAllocations(prev => {
          const finalAllocs = prev.map(a => a.id === targetAlloc.id ? data.allocation : a);
          if (typeof window !== 'undefined') {
            localStorage.setItem('iskcon_erp_allocations', JSON.stringify(finalAllocs));
          }
          return finalAllocs;
        });
      }

      // Record in Stall Member Discount Ledger
      const memberEmail = targetAlloc.managerEmail || assignedStall?.managerEmail || 'manager@iskcon.net';
      const memberName = assignedStall?.managerName || 'Stall Manager';
      const regPrice = Number(targetAlloc.regularPrice || product.price);
      const discPerUnit = Number(targetAlloc.stallMemberDiscount || 0);
      const purPrice = Number(targetAlloc.stallMemberPurchasePrice || (regPrice - discPerUnit));

      const ledgerPayload = {
        memberId: memberEmail.toLowerCase().trim(),
        memberName,
        memberEmail,
        memberContact: assignedStall?.managerContact || '',
        eventId: targetEventId,
        eventName: selectedEvent?.name || 'Sales Event',
        stallId: assignedStall?.id,
        stallName: assignedStall?.stallName || 'Main Stall',
        sku: product.sku,
        productName: product.name,
        category: product.category || 'General',
        allocatedQty: allocQty,
        returnedQty: 0,
        regularPrice: regPrice,
        discountPerUnit: discPerUnit,
        discountedPurchasePrice: purPrice,
        allocatedBy: user?.name || 'Super Admin',
        isCancelled: false
      };

      await fetch('/api/events/discount-ledger', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(ledgerPayload)
      });
      const ledgerRes = await fetch('/api/events/discount-ledger', { credentials: 'include', headers: getAuthHeaders(), cache: 'no-store' });
      const ledgerData = await ledgerRes.json();
      if (ledgerData.success && Array.isArray(ledgerData.entries)) {
        setDiscountLedgerEntries(ledgerData.entries);
      }
    } catch (err) {
      console.warn('Error saving allocation or discount ledger to backend:', err);
    }

    // Update allocated SKUs count on the event
    const uniqueSKUs = new Set(
      allocations
        .filter(a => a.eventId === targetEventId || a.eventId === selectedEventId)
        .map(a => a.sku)
    );
    uniqueSKUs.add(product.sku);
    await updateEvent(targetEventId, { allocatedSKUs: uniqueSKUs.size });

    // Add warehouse stock movement record
    quickNotification(
      'Stock Transferred',
      `Transferred ${allocQty} units of "${product.name}" to event storage.`,
      'success'
    );

    setAllocProductId('');
    setAllocQty(10);
  };

  // Adjust Damaged / Returned stock
  const handleUpdateAdjustments = async (allocId: string) => {
    const alloc = allocations.find(a => a.id === allocId);
    if (!alloc) return;

    const remaining = alloc.allocatedQty - alloc.soldQty - damagedInput - returnedInput;
    if (remaining < 0) {
      quickNotification('Limit Exceeded', 'Damaged & Returned quantities cannot exceed remaining stock.', 'warning');
      return;
    }

    const updatedAlloc: EventAllocation = {
      ...alloc,
      damagedQty: damagedInput,
      returnedQty: returnedInput
    };

    setAllocations(prev => {
      const updated = prev.map(a => a.id === allocId ? updatedAlloc : a);
      if (typeof window !== 'undefined') {
        localStorage.setItem('iskcon_erp_allocations', JSON.stringify(updated));
      }
      return updated;
    });
    setEditingAllocationId(null);

    try {
      await fetch('/api/events/allocations', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(updatedAlloc)
      });
      quickNotification('Stock Tracked', 'Recorded damages/returns successfully.', 'success');
    } catch (err) {
      console.warn('Error saving adjustment to backend:', err);
    }
  };

  // POS: Add item to event cart
  const handlePOSAddToCart = (product: Product) => {
    // Verify product exists in the isolated active stall allocations
    const normSku = (product.sku || '').trim().toUpperCase();
    const alloc = posAllocations.find(a => (a.sku || '').trim().toUpperCase() === normSku);
    if (!alloc) {
      quickNotification('Not Allocated', 'This product is not allocated to your active stall inventory.', 'warning');
      return;
    }

    const available = Math.max(0, alloc.allocatedQty - alloc.soldQty - alloc.damagedQty - (alloc.returnedQty || 0));
    const existing = posCart.find(item => item.product.id === product.id || (item.product.sku || '').trim().toUpperCase() === normSku);
    const currentQty = existing ? existing.quantity : 0;

    if (currentQty + 1 > available) {
      quickNotification('Stock Limit', `Only ${available} units available in active stall stock.`, 'alert');
      return;
    }

    if (existing) {
      setPosCart(prev =>
        prev.map(item =>
          (item.product.id === product.id || (item.product.sku || '').trim().toUpperCase() === normSku)
            ? { ...item, quantity: item.quantity + 1 }
            : item
        )
      );
    } else {
      setPosCart(prev => [...prev, { product, quantity: 1, discount: 0 }]);
    }
  };

  // POS: Update quantity
  const handlePOSUpdateQty = (productId: string, qty: number) => {
    const cartEntry = posCart.find(item => item.product.id === productId);
    const product = cartEntry?.product || posCatalogProducts.find(p => p.id === productId);
    if (!product) return;

    const normSku = (product.sku || '').trim().toUpperCase();
    const alloc = posAllocations.find(a => (a.sku || '').trim().toUpperCase() === normSku);
    if (!alloc) return;

    const available = Math.max(0, alloc.allocatedQty - alloc.soldQty - alloc.damagedQty - (alloc.returnedQty || 0));
    if (qty > available) {
      quickNotification('Stock Limit', `Only ${available} units available in active stall stock.`, 'alert');
      return;
    }

    if (qty <= 0) {
      setPosCart(prev => prev.filter(item => item.product.id !== productId));
    } else {
      setPosCart(prev =>
        prev.map(item =>
          item.product.id === productId ? { ...item, quantity: qty } : item
        )
      );
    }
  };

  // POS Checkout Complete
  const handlePOSCheckout = async () => {
    if (posCart.length === 0) return;
    const targetEventId = selectedEvent?.id || selectedEventId;
    if (selectedEvent?.status !== 'active') {
      quickNotification('Event Inactive', 'You can only complete checkouts on an ACTIVE event.', 'alert');
      return;
    }

    let subtotal = 0;
    let discountAmount = 0;
    let taxAmount = 0;

    const txItems = posCart.map(item => {
      const lineSubtotal = item.product.price * item.quantity;
      const lineDiscount = (lineSubtotal * item.discount) / 100;
      const lineTotal = lineSubtotal - lineDiscount;
      subtotal += lineSubtotal;
      discountAmount += lineDiscount;

      const gstRate = typeof item.product.taxRate === 'number'
        ? item.product.taxRate
        : (item.product.category === 'Books' ? 5 : 12);
      const lineTax = lineTotal - (lineTotal / (1 + gstRate / 100));
      taxAmount += lineTax;

      return {
        sku: item.product.sku,
        name: item.product.name,
        quantity: item.quantity,
        price: item.product.price,
        discountPercent: item.discount,
        total: lineTotal
      };
    });

    const grandTotal = subtotal - discountAmount;
    const orderNo = `INV-EVT-${Date.now().toString().slice(-6)}`;
    const targetStallId = currentStall?.id || userAssignedStalls[0]?.id;
    const cashierDisplayName = currentStall?.managerName || user?.name || selectedEvent.managerName || 'Stall Manager';

    const newTx: EventTransaction & { stallId?: string } = {
      id: `etx-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      eventId: targetEventId,
      stallId: targetStallId,
      orderNumber: orderNo,
      items: txItems,
      subtotal,
      taxAmount,
      discountAmount,
      total: grandTotal,
      paymentMethod: posPaymentMethod,
      timestamp: new Date().toISOString(),
      cashierName: cashierDisplayName
    };

    try {
      const res = await fetch('/api/events/transactions', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(newTx)
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok || !resData?.success) {
        quickNotification('Checkout Failed', resData?.error || 'Could not record stall checkout in PostgreSQL.', 'alert');
        return;
      }

      const savedTx: EventTransaction = resData.transaction || newTx;
      setEventTransactions(prev => [savedTx, ...prev]);

      // Refresh authoritative allocations and transactions from PostgreSQL (POST /api/events/transactions already incremented soldQty & event revenue atomically)
      await fetchAllocations(targetEventId);
      await fetchLiveEventData(targetEventId);

      setLastReceipt(savedTx);
      setReceiptModalOpen(true);
      setPosCart([]);
      quickNotification(
        'Checkout Completed',
        `Receipt ${orderNo} recorded. Stall inventory and event revenue updated.`,
        'success'
      );
    } catch (e: any) {
      quickNotification('Database Unavailable', e?.message || 'Could not persist event checkout to PostgreSQL.', 'alert');
    }
  };

  // Event Closure and stock refund
  const handleCloseEvent = async () => {
    if (!window.confirm('Are you sure you want to close this sales event? All sales will be locked and remaining stock returned to the main warehouse.')) {
      return;
    }

    const targetEventId = selectedEvent?.id || selectedEventId;
    const eventAllocs = allocations.filter(a => a.eventId === targetEventId || a.eventId === selectedEventId);
    let refundedCount = 0;

    for (const alloc of eventAllocs) {
      const product = products.find(p => p.sku === alloc.sku);
      if (product) {
        // Remaining stock = Allocated - Sold - Damaged
        const remaining = Math.max(0, alloc.allocatedQty - alloc.soldQty - alloc.damagedQty);
        if (remaining > 0) {
          updateProduct(product.id, {
            stock: product.stock + remaining,
            status: 'in_stock'
          });
          refundedCount += remaining;
        }
      }
    }

    // Update status to ended in database
    await updateEvent(targetEventId, { status: 'ended' });
    quickNotification(
      'Event Closed & Reconciled',
      `Returned ${refundedCount} unsold units back to central inventory. Sales locked.`,
      'success'
    );
  };

  // Status controls
  const handleStartEvent = async () => {
    const targetEventId = selectedEvent?.id || selectedEventId;
    await updateEvent(targetEventId, { status: 'active' });
    quickNotification('Event Launched', 'Stall/Event status updated to ACTIVE. POS terminal is now live!', 'success');
  };

  const handleCancelEvent = async () => {
    if (window.confirm('Cancel this event? Inventory will be returned to warehouse.')) {
      const targetEventId = selectedEvent?.id || selectedEventId;
      const eventAllocs = allocations.filter(a => a.eventId === targetEventId || a.eventId === selectedEventId);
      for (const alloc of eventAllocs) {
        const product = products.find(p => p.sku === alloc.sku);
        if (product) {
          const remaining = Math.max(0, alloc.allocatedQty - alloc.soldQty - alloc.damagedQty);
          updateProduct(product.id, {
            stock: product.stock + remaining
          });
        }
      }
      await updateEvent(targetEventId, { status: 'ended' });
      quickNotification('Event Cancelled', 'Reverted allocated stocks back to warehouse.', 'info');
    }
  };

  // Calculation helpers for Dashboard & Reports Tabs
  const eventAllocatedItems = allocations.filter(a => a.eventId === selectedEventId || a.eventId === selectedEvent?.id);
  const totalAllocatedQty = eventAllocatedItems.reduce((sum, a) => sum + a.allocatedQty, 0);
  const totalSoldQty = eventAllocatedItems.reduce((sum, a) => sum + a.soldQty, 0);
  const totalRemainingQty = eventAllocatedItems.reduce((sum, a) => sum + Math.max(0, a.allocatedQty - a.soldQty - a.damagedQty), 0);
  const totalDamagedQty = eventAllocatedItems.reduce((sum, a) => sum + a.damagedQty, 0);

  const txs = eventTransactions.filter(t => t.eventId === selectedEventId || t.eventId === selectedEvent?.id);
  const cashCollection = txs.filter(t => t.paymentMethod === 'cash').reduce((sum, t) => sum + t.total, 0);
  const upiCollection = txs.filter(t => t.paymentMethod === 'upi').reduce((sum, t) => sum + t.total, 0);

  // Real Export handler supporting Excel (.xlsx), PDF (.pdf), and CSV
  const handleExport = (type: 'pdf' | 'excel' | 'csv') => {
    if (!selectedEvent) return;

    setIsExporting(true);
    setExportType(type);

    setTimeout(() => {
      try {
        const eventAny = selectedEvent as any;
        const exportData: EventExportData = {
          event: {
            id: selectedEvent.id,
            name: selectedEvent.name,
            code: eventAny.code || selectedEvent.id,
            eventType: selectedEvent.type,
            startDate: selectedEvent.startDate,
            endDate: selectedEvent.endDate,
            stallLocation: selectedEvent.stallLocation || 'Main Stall Area',
            stallManager: selectedEvent.managerName || eventAny.stallManager || 'Unassigned',
            targetSales: selectedEvent.targetRevenue || eventAny.targetSales || 0,
            discountPercent: eventAny.discountPercent || 0,
            status: selectedEvent?.status || 'active'
          },
          allocations: (eventAllocatedItems || []).map(a => ({
            sku: a.sku,
            productName: a.productName,
            category: a.category,
            allocatedQty: a.allocatedQty,
            soldQty: a.soldQty,
            damagedQty: a.damagedQty,
            returnedQty: a.returnedQty,
            price: a.price
          })),
          transactions: txs.map(t => ({
            orderNumber: t.orderNumber,
            timestamp: t.timestamp,
            cashierName: t.cashierName,
            paymentMethod: t.paymentMethod,
            subtotal: t.subtotal,
            discountAmount: t.discountAmount,
            taxAmount: t.taxAmount,
            total: t.total,
            items: t.items || []
          })),
          summary: {
            totalRevenue: selectedEvent.currentRevenue || (cashCollection + upiCollection) || eventAllocatedItems.reduce((s, a) => s + (a.soldQty * a.price), 0),
            totalTransactions: txs.length,
            cashCollection: cashCollection,
            upiCollection: upiCollection,
            avgTicketValue: txs.length > 0 ? (selectedEvent.currentRevenue || (cashCollection + upiCollection)) / txs.length : 0,
            totalAllocated: totalAllocatedQty,
            totalSold: totalSoldQty,
            totalDamaged: totalDamagedQty,
            totalRemaining: totalRemainingQty
          }
        };

        if (type === 'excel') {
          exportEventToExcel(exportData);
        } else if (type === 'pdf') {
          exportEventToPdf(exportData);
        } else if (type === 'csv') {
          exportEventToCsv(exportData);
        }

        quickNotification(
          'Export Successful',
          `Successfully generated and downloaded ${type.toUpperCase()} reconciliation report for ${selectedEvent.name}.`,
          'success'
        );
      } catch (err) {
        console.error('Export error:', err);
        quickNotification(
          'Export Error',
          `Failed to generate ${type.toUpperCase()} document. Please try again.`,
          'alert'
        );
      } finally {
        setIsExporting(false);
        setExportType(null);
      }
    }, 600);
  };

  // Top selling products logic
  const topProducts = [...eventAllocatedItems]
    .sort((a, b) => b.soldQty - a.soldQty)
    .filter(a => a.soldQty > 0)
    .slice(0, 5);

  return (
    <div className="space-y-6 max-w-7xl mx-auto font-sans pb-12">
      {/* 1. Header Banner */}
      <div className="pb-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600">
              <Flame className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white font-display">
                Sales Events & Mobile Stalls
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Manage outdoor Book Fairs, Rath Yatra stalls, and festivals. Separate inventories with centralized reconciliation.
              </p>
            </div>
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => {
              setActiveTab('directory');
              setIsCreating(false);
            }}
            className={`px-3.5 py-2 text-xs font-bold rounded-xl transition-colors ${
              activeTab === 'directory' && !isCreating
                ? 'bg-amber-100 text-[#B45309]'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            Events Directory
          </button>
          <button
            onClick={() => setActiveTab('workspace')}
            className={`px-3.5 py-2 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 ${
              activeTab === 'workspace'
                ? 'bg-amber-100 text-[#B45309]'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            <span>Event Workspace</span>
          </button>
          {!isStaffOnly && (
            <button
              onClick={() => {
                setIsCreating(true);
                setActiveTab('directory');
              }}
              className="px-4 py-2 text-xs font-bold rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white flex items-center gap-1.5 shadow-sm shadow-amber-600/10"
            >
              <Plus className="w-4 h-4" />
              <span>New Event</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Main Directory Tab */}
      {activeTab === 'directory' && !isCreating && (
        <div className="space-y-6">
          {/* Quick Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[10px] uppercase font-bold text-slate-400 font-mono">Active Events</span>
              <p className="text-xl font-bold font-mono text-emerald-600 mt-1">
                {directoryEvents?.filter(e => e?.status === 'active').length || 0}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[10px] uppercase font-bold text-slate-400 font-mono">Upcoming Events</span>
              <p className="text-xl font-bold font-mono text-amber-500 mt-1">
                {directoryEvents?.filter(e => e?.status === 'upcoming').length || 0}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[10px] uppercase font-bold text-slate-400 font-mono">Completed</span>
              <p className="text-xl font-bold font-mono text-slate-600 dark:text-slate-400 mt-1">
                {directoryEvents?.filter(e => e?.status === 'ended').length || 0}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
              <span className="text-[10px] uppercase font-bold text-slate-400 font-mono">Total Event Sales</span>
              <p className="text-xl font-bold font-mono text-amber-600 mt-1">
                ₹{(directoryEvents || []).reduce((sum, e) => sum + (e?.currentRevenue || 0), 0).toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {/* Tabs & Search/Filter Controls */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs">
            {/* Present / Past Tabs */}
            <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-xl font-bold text-xs">
              <button
                onClick={() => setDirectoryTab('present')}
                className={`px-4 py-2 rounded-lg flex items-center gap-2 transition-all ${
                  directoryTab === 'present'
                    ? 'bg-white dark:bg-slate-900 text-amber-600 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
                }`}
              >
                <span>Present Events</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400">
                  {presentEventsCount}
                </span>
              </button>
              <button
                onClick={() => setDirectoryTab('past')}
                className={`px-4 py-2 rounded-lg flex items-center gap-2 transition-all ${
                  directoryTab === 'past'
                    ? 'bg-white dark:bg-slate-900 text-amber-600 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
                }`}
              >
                <span>Past Events</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {pastEventsCount}
                </span>
              </button>
            </div>

            {/* Search and Status Filter */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 sm:w-72">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={directorySearch}
                  onChange={e => setDirectorySearch(e.target.value)}
                  placeholder="Search event, type, manager, location..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              <select
                value={directoryStatusFilter}
                onChange={e => setDirectoryStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="upcoming">Upcoming</option>
                <option value="ended">Ended / Completed</option>
              </select>
            </div>
          </div>

          {/* Events Directory Header with View Toggle */}
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white uppercase font-mono tracking-wider">
              {directoryTab === 'present' ? 'Present Events' : 'Past Events'} ({filteredDirectoryEvents.length})
            </h3>
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl gap-1 text-xs font-bold font-mono">
              <button
                onClick={() => setDirectoryViewMode('grid')}
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors ${
                  directoryViewMode === 'grid'
                    ? 'bg-white dark:bg-slate-900 text-amber-600 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Grid View</span>
              </button>
              <button
                onClick={() => setDirectoryViewMode('table')}
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors ${
                  directoryViewMode === 'table'
                    ? 'bg-white dark:bg-slate-900 text-amber-600 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
                }`}
              >
                <Table className="w-3.5 h-3.5" />
                <span>Table Column Structure</span>
              </button>
            </div>
          </div>

          {directoryViewMode === 'table' ? (
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs overflow-x-auto">
              {(!filteredDirectoryEvents || filteredDirectoryEvents.length === 0) ? (
                <div className="p-12 text-center text-slate-400 text-xs">No events found matching your criteria.</div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-mono font-bold uppercase text-[9px]">
                      <th className="pb-3">Event Name & Type</th>
                      <th className="pb-3">Event Manager & Stalls</th>
                      <th className="pb-3">Location & Dates</th>
                      <th className="pb-3 text-center">Allocated Inventory</th>
                      <th className="pb-3 text-right">Sales / Target (₹)</th>
                      <th className="pb-3 text-center">Status</th>
                      <th className="pb-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                    {paginatedDirectoryEvents.map(event => {
                      if (!event) return null;
                      const eventSales = (allocations || []).filter(a => a?.eventId === event?.id);
                      const totalItemsAllocated = eventSales.reduce((sum, a) => sum + (a?.allocatedQty || 0), 0);
                      const progress = Math.min(100, Math.round(((event?.currentRevenue || 0) / (event?.targetRevenue || 1)) * 100));
                      const eventStatus = event?.status || 'upcoming';

                      return (
                        <tr key={event.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-950/20">
                          <td className="py-3.5">
                            <span className="text-[9px] font-mono font-bold uppercase text-[#D97706] bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-200/50 block w-max">
                              {(event.type || 'STALL').replace('_', ' ').toUpperCase()}
                            </span>
                            <p className="font-bold text-slate-900 dark:text-white font-display mt-1">{event.name}</p>
                          </td>
                          <td className="py-3.5">
                            <p className="font-semibold text-slate-800 dark:text-slate-200">{event.managerName || 'TBD'}</p>
                            <p className="text-[10px] text-slate-400 font-mono">{event.stalls?.length || 1} Stalls configured</p>
                          </td>
                          <td className="py-3.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            <p className="font-semibold">{event.stallLocation || 'Main Stall'}</p>
                            <p className="text-[10px] text-slate-400">{new Date(event.startDate).toLocaleDateString()} - {new Date(event.endDate).toLocaleDateString()}</p>
                          </td>
                          <td className="py-3.5 text-center font-mono">
                            <span className="font-bold text-slate-800 dark:text-slate-200">{totalItemsAllocated} Units</span>
                            <span className="text-[10px] text-slate-400 block">({event.allocatedSKUs || 0} SKUs)</span>
                          </td>
                          <td className="py-3.5 text-right font-mono">
                            <p className="font-bold text-amber-600">₹{(event.currentRevenue || 0).toLocaleString('en-IN')}</p>
                            <p className="text-[10px] text-slate-400">Target: ₹{(event.targetRevenue || 0).toLocaleString('en-IN')} ({progress}%)</p>
                          </td>
                          <td className="py-3.5 text-center">
                            <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase border ${
                              eventStatus === 'active'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : eventStatus === 'upcoming'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400'
                            }`}>
                              {eventStatus}
                            </span>
                          </td>
                          <td className="py-3.5 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => {
                                  setSelectedEventId(event.id);
                                  setReportEventId(event.id);
                                  setActiveTab('report');
                                  if (typeof window !== 'undefined') {
                                    localStorage.setItem('iskcon_erp_selected_event_id', event.id);
                                    window.history.pushState({}, '', `/sales-events/report/${event.id}`);
                                  }
                                }}
                                className="px-2.5 py-1 text-[10px] font-bold text-amber-600 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 flex items-center gap-1"
                                title="View Detailed Event Report"
                              >
                                <FileText className="w-3 h-3" />
                                <span>Report</span>
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedEventId(event.id);
                                  if (typeof window !== 'undefined') {
                                    localStorage.setItem('iskcon_erp_selected_event_id', event.id);
                                    window.history.pushState({}, '', `/sales-events/workspace/${event.id}`);
                                  }
                                  setWorkspaceSubTab('dashboard');
                                  setActiveTab('workspace');
                                }}
                                className="px-2.5 py-1 text-[10px] font-bold text-white bg-amber-600 rounded-lg hover:bg-amber-700 flex items-center gap-1"
                              >
                                <span>Workspace</span>
                                <ChevronRight className="w-3 h-3" />
                              </button>
                              {!isStaffOnly && (
                                <button
                                  onClick={() => setEventToDelete(event)}
                                  className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                                  title="Move to Recycle Bin"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {(!filteredDirectoryEvents || filteredDirectoryEvents.length === 0) ? (
                <div className="col-span-full p-12 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="w-12 h-12 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center mx-auto">
                    <Sparkles className="w-6 h-6" />
                  </div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-white">No Assigned Sales Events</h3>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    {canAdminOverride ? 'No sales events or stalls are currently registered matching your search criteria.' : 'You are not currently assigned as a stall manager to any active sales events.'}
                  </p>
                  {canAdminOverride && (
                    <button
                      onClick={() => setIsCreating(true)}
                      className="mt-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs"
                    >
                      Create New Event
                    </button>
                  )}
                </div>
              ) : (
                paginatedDirectoryEvents.map(event => {
                  if (!event) return null;
                  const eventSales = (allocations || []).filter(a => a?.eventId === event?.id);
                  const totalItemsAllocated = eventSales.reduce((sum, a) => sum + (a?.allocatedQty || 0), 0);
                  const progress = Math.min(100, Math.round(((event?.currentRevenue || 0) / (event?.targetRevenue || 1)) * 100));
                  const eventStatus = event?.status || 'upcoming';

                  return (
                    <div
                      key={event.id}
                      className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs flex flex-col justify-between hover:shadow-sm transition-all"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <span className="text-[9px] font-mono font-bold uppercase text-[#D97706] bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-200/50">
                              {(event.type || 'STALL').replace('_', ' ').toUpperCase()}
                            </span>
                            <h3 className="font-bold text-base text-slate-900 dark:text-white mt-1.5 font-display line-clamp-1">
                              {event.name}
                            </h3>
                          </div>
                          <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase shrink-0 border ${
                            eventStatus === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : eventStatus === 'upcoming'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400'
                          }`}>
                            {eventStatus}
                          </span>
                        </div>

                        <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                          {(event.description || '').split('|')[0] || event.description || 'No description provided'}
                        </p>

                        <div className="mt-4 grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800/60 font-mono text-xs">
                          <div>
                            <span className="text-slate-400 block text-[9px]">Event Manager</span>
                            <span className="font-semibold text-slate-800 dark:text-slate-200 truncate block">
                              {event.managerName || 'TBD'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[9px]">Stall Location</span>
                            <span className="font-semibold text-slate-800 dark:text-slate-200 truncate block">
                              {event.stallLocation || 'TBD'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[9px]">Allocated Items</span>
                            <span className="font-semibold text-slate-800 dark:text-slate-200 font-mono">
                              {totalItemsAllocated} Units ({event.allocatedSKUs || 0} SKUs)
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[9px]">Current Sales</span>
                            <span className="font-bold text-amber-600 font-mono">
                              ₹{(event.currentRevenue || 0).toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>

                        {/* Progress relative to Target */}
                        <div className="mt-4 space-y-1">
                          <div className="flex justify-between text-[10px] font-mono">
                            <span className="text-slate-400">Target: ₹{(event.targetRevenue || 0).toLocaleString('en-IN')}</span>
                            <span className="font-bold text-slate-600 dark:text-slate-300">{progress}% reached</span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-amber-500 transition-all duration-300"
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
                        <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {new Date(event.startDate).toLocaleDateString()} - {new Date(event.endDate).toLocaleDateString()}
                        </span>

                        <div className="flex items-center gap-2">
                          {!isStaffOnly && (
                            <button
                              onClick={() => setEventToDelete(event)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                              title="Move to Recycle Bin"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setSelectedEventId(event.id);
                              setReportEventId(event.id);
                              setActiveTab('report');
                              if (typeof window !== 'undefined') {
                                localStorage.setItem('iskcon_erp_selected_event_id', event.id);
                                window.history.pushState({}, '', `/sales-events/report/${event.id}`);
                              }
                            }}
                            className="px-3 py-1.5 text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl"
                            title="View Detailed Event Report"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>View Detailed Report</span>
                          </button>
                          <button
                            onClick={() => {
                              setSelectedEventId(event.id);
                              if (typeof window !== 'undefined') {
                                localStorage.setItem('iskcon_erp_selected_event_id', event.id);
                                window.history.pushState({}, '', `/sales-events/workspace/${event.id}`);
                              }
                              setWorkspaceSubTab('dashboard');
                              setActiveTab('workspace');
                            }}
                            className="px-3 py-1.5 text-[11px] font-bold text-[#B45309] hover:underline flex items-center gap-1"
                          >
                            <span>Enter Workspace</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Pagination Footer */}
          {filteredDirectoryEvents.length > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-500 mt-6">
              <div className="flex items-center gap-3">
                <span>
                  Showing {Math.min(filteredDirectoryEvents.length, (directoryPage - 1) * directoryRowsPerPage + 1)}–{Math.min(directoryPage * directoryRowsPerPage, filteredDirectoryEvents.length)} of {filteredDirectoryEvents.length} events
                </span>
                <select
                  value={directoryRowsPerPage}
                  onChange={e => setDirectoryRowsPerPage(Number(e.target.value))}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-0 focus:ring-2 focus:ring-amber-500/20 text-xs font-mono"
                >
                  <option value={10}>10 rows</option>
                  <option value={25}>25 rows</option>
                  <option value={50}>50 rows</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setDirectoryPage(p => Math.max(1, p - 1))}
                  disabled={directoryPage === 1}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 disabled:opacity-50 disabled:cursor-not-allowed font-bold"
                >
                  Previous
                </button>
                <span className="px-3 py-1.5 font-bold text-slate-900 dark:text-white">
                  Page {directoryPage} of {totalDirectoryPages}
                </span>
                <button
                  onClick={() => setDirectoryPage(p => Math.min(totalDirectoryPages, p + 1))}
                  disabled={directoryPage === totalDirectoryPages}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 disabled:opacity-50 disabled:cursor-not-allowed font-bold"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Report Tab */}
      {activeTab === 'report' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <button
                onClick={() => {
                  setActiveTab('directory');
                  if (typeof window !== 'undefined') {
                    window.history.pushState({}, '', '/sales-events');
                  }
                }}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                title="Back to Directory"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    {reportEvent?.status || 'Active'} Event Report
                  </span>
                  <span className="text-xs text-slate-400 font-mono">ID: {reportEvent?.id}</span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white font-display mt-0.5">
                  {reportEvent?.name || 'Detailed Event Analytics & Reconciliation'}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                onClick={handleExportPdf}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900 font-bold text-xs flex items-center gap-2 shadow-sm"
              >
                <Printer className="w-4 h-4" />
                <span>Export to PDF</span>
              </button>
              <button
                onClick={handleExportExcel}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center gap-2 shadow-sm"
              >
                <Download className="w-4 h-4" />
                <span>Download Excel Audit Report</span>
              </button>
            </div>
          </div>

          {/* Event Summary Metrics Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-bold text-slate-400 font-mono">Total Revenue</span>
                <IndianRupee className="w-4 h-4 text-amber-500" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-2">
                ₹{reportSummary.totalRevenue.toLocaleString('en-IN')}
              </p>
              <div className="flex items-center gap-2 mt-2 text-[10px] text-slate-400">
                <span className="text-emerald-600 font-bold">Target: ₹{(reportEvent?.targetRevenue || 100000).toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-bold text-slate-400 font-mono">Units Sold / Alloc</span>
                <ShoppingBag className="w-4 h-4 text-emerald-500" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-2">
                {reportSummary.totalSold} <span className="text-xs text-slate-400 font-normal">/ {reportSummary.totalAllocated}</span>
              </p>
              <span className="text-[10px] text-slate-400 font-semibold block mt-2">
                Damaged: {reportSummary.totalDamaged} | Remaining: {reportSummary.totalRemaining}
              </span>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-bold text-slate-400 font-mono">Payment Split</span>
                <Receipt className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="mt-2 space-y-1 text-xs font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-400">UPI/QR:</span>
                  <span className="font-bold text-indigo-600">₹{reportSummary.upiCollection.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Cash:</span>
                  <span className="font-bold text-emerald-600">₹{reportSummary.cashCollection.toLocaleString('en-IN')}</span>
                </div>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-bold text-slate-400 font-mono">Avg Ticket Value</span>
                <TrendingUp className="w-4 h-4 text-amber-500" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-2">
                ₹{reportSummary.avgTicketValue.toFixed(2)}
              </p>
              <span className="text-[10px] text-slate-400 font-semibold block mt-2">
                Total Orders: {reportSummary.totalTransactions}
              </span>
            </div>
          </div>

          {/* Stall-Wise Performance Breakdown */}
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
            <h3 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono tracking-wider flex items-center gap-2">
              <Store className="w-4 h-4 text-amber-500" />
              <span>Stall-Wise Performance & Manager Breakdown</span>
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-mono font-bold uppercase text-[9px]">
                    <th className="pb-3">Stall Name / Spot</th>
                    <th className="pb-3">Manager Name & Email</th>
                    <th className="pb-3 text-center">Allocated Units</th>
                    <th className="pb-3 text-center">Sold Units</th>
                    <th className="pb-3 text-center">Damaged</th>
                    <th className="pb-3 text-right">Revenue (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                  {(reportEvent?.stalls && reportEvent.stalls.length > 0 ? reportEvent.stalls : [
                    { id: 'default', stallName: reportEvent?.stallLocation || 'Main Stall', managerName: reportEvent?.managerName || 'Manager', managerContact: '', managerEmail: '', locationSpot: 'Main' }
                  ])
                  .filter(stall => !isStaffOnly || userAssignedStalls.some(s => s.id === stall.id))
                  .map(stall => {
                    const stallAllocs = reportAllocations.filter(a => isAllocForStall(a, stall));
                    const stallAllocQty = stallAllocs.reduce((acc, a) => acc + a.allocatedQty, 0);
                    const stallSoldQty = stallAllocs.reduce((acc, a) => acc + a.soldQty, 0);
                    const stallDamagedQty = stallAllocs.reduce((acc, a) => acc + a.damagedQty, 0);
                    const stallRev = stallAllocs.reduce((acc, a) => acc + (a.soldQty * a.price), 0);

                    return (
                      <tr key={stall.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-950/20">
                        <td className="py-3">
                          <p className="font-bold text-slate-900 dark:text-white">{stall.stallName}</p>
                          <p className="text-[10px] text-slate-400 font-mono">{stall.locationSpot || 'Stall Spot'}</p>
                        </td>
                        <td className="py-3">
                          <p className="font-bold text-slate-800 dark:text-slate-200">{stall.managerName}</p>
                          <p className="text-[10px] text-[#B45309] font-mono">{stall.managerEmail || 'No Email'}</p>
                        </td>
                        <td className="py-3 text-center font-mono">{stallAllocQty}</td>
                        <td className="py-3 text-center font-mono text-emerald-600 font-bold">{stallSoldQty}</td>
                        <td className="py-3 text-center font-mono text-rose-500">{stallDamagedQty}</td>
                        <td className="py-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                          ₹{stallRev.toLocaleString('en-IN')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Inventory Reconciliation Items Ledger */}
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
            <h3 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono tracking-wider flex items-center gap-2">
              <Boxes className="w-4 h-4 text-amber-500" />
              <span>Item-Wise Inventory Reconciliation Ledger</span>
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-mono font-bold uppercase text-[9px]">
                    <th className="pb-3">Product SKU / Name</th>
                    <th className="pb-3 text-center">Allocated</th>
                    <th className="pb-3 text-center">Sold</th>
                    <th className="pb-3 text-center">Damaged</th>
                    <th className="pb-3 text-center">Remaining</th>
                    <th className="pb-3 text-right">Price</th>
                    <th className="pb-3 text-right">Total Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                  {reportAllocations.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400">
                        No inventory items allocated for this event/stall report.
                      </td>
                    </tr>
                  ) : (
                    reportAllocations.map(a => {
                      const remaining = Math.max(0, a.allocatedQty - a.soldQty - a.damagedQty);
                      return (
                        <tr key={a.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-950/20">
                          <td className="py-3">
                            <p className="font-bold text-slate-900 dark:text-white">{a.productName}</p>
                            <p className="text-[10px] text-slate-400 font-mono">{a.sku} {a.stallName ? `• ${a.stallName}` : ''}</p>
                          </td>
                          <td className="py-3 text-center font-mono">{a.allocatedQty}</td>
                          <td className="py-3 text-center font-mono text-emerald-600 font-bold">{a.soldQty}</td>
                          <td className="py-3 text-center font-mono text-rose-500">{a.damagedQty}</td>
                          <td className="py-3 text-center font-mono">{remaining}</td>
                          <td className="py-3 text-right font-mono">₹{a.price.toLocaleString('en-IN')}</td>
                          <td className="py-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                            ₹{(a.soldQty * a.price).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3. New Event Creation Form */}
      {activeTab === 'directory' && isCreating && (
        <div className="max-w-2xl mx-auto p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6">
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center">
            <h2 className="font-bold text-base text-slate-900 dark:text-white font-display flex items-center gap-2">
              <Gift className="w-5 h-5 text-amber-500" />
              <span>Create New Retail Sales Event</span>
            </h2>
            <button
              onClick={() => setIsCreating(false)}
              className="text-xs font-mono font-bold text-slate-400 hover:text-slate-600"
            >
              CANCEL
            </button>
          </div>

          <form onSubmit={handleCreateEvent} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">Event Name</label>
                <input
                  type="text"
                  required
                  value={newEvent.name}
                  onChange={e => setNewEvent({ ...newEvent, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none"
                  placeholder="e.g. Rath Yatra Book Pavilion"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">Event Type</label>
                <select
                  value={newEvent.type}
                  onChange={e => setNewEvent({ ...newEvent, type: e.target.value as any })}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none"
                >
                  {EVENT_TYPES.map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                  <option value="custom">-- Custom Type --</option>
                </select>
                {newEvent.type === 'custom' && (
                  <input
                    type="text"
                    required
                    placeholder="Enter custom type"
                    value={customEventType}
                    onChange={e => setCustomEventType(e.target.value)}
                    className="w-full px-3 py-2 mt-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none"
                  />
                )}
              </div>
            </div>

            {/* Multi-Stall Sub-Form / Dynamic Rows */}
            <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white uppercase font-mono text-[11px] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-amber-500" />
                    <span>Event Stalls & Sub-Locations (Multi-Stall Setup)</span>
                  </h3>
                  <p className="text-[10px] text-slate-400">Configure separate managers, contact numbers, and email addresses for each stall under this event.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNewEvent(prev => ({
                      ...prev,
                      stalls: [
                        ...prev.stalls,
                        {
                          id: `stall-${Date.now()}-${Math.random().toString(36).substring(2,5)}`,
                          stallName: `Stall / Pavilion ${prev.stalls.length + 1}`,
                          managerName: '',
                          managerContact: '',
                          managerEmail: '',
                          locationSpot: ''
                        }
                      ]
                    }));
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-[#B45309] dark:text-amber-400 font-bold text-[10px] font-mono flex items-center gap-1 transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Stall</span>
                </button>
              </div>

              <div className="space-y-3">
                {newEvent.stalls.map((stall, idx) => (
                  <div key={stall.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 relative">
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] font-mono font-bold text-amber-600">Stall #{idx + 1}</span>
                      {newEvent.stalls.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setNewEvent(prev => ({
                              ...prev,
                              stalls: prev.stalls.filter(s => s.id !== stall.id)
                            }));
                          }}
                          className="text-slate-400 hover:text-rose-600 p-1 rounded transition-colors"
                          title="Remove Stall"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[9px] font-mono text-slate-400 uppercase block mb-0.5">Stall Name / Spot</label>
                        <input
                          type="text"
                          required
                          value={stall.stallName}
                          onChange={e => {
                            const val = e.target.value;
                            setNewEvent(prev => ({
                              ...prev,
                              stalls: prev.stalls.map(s => s.id === stall.id ? { ...s, stallName: val } : s)
                            }));
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                          placeholder="e.g. Pavilion A (Hardcover)"
                        />
                      </div>
                      <div>
                        <label className="text-[9px] font-mono text-slate-400 uppercase block mb-0.5">Manager Full Name</label>
                        <input
                          type="text"
                          required
                          value={stall.managerName}
                          onChange={e => {
                            const val = e.target.value;
                            setNewEvent(prev => ({
                              ...prev,
                              stalls: prev.stalls.map(s => s.id === stall.id ? { ...s, managerName: val } : s)
                            }));
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                          placeholder="e.g. Sri Rama Das"
                        />
                      </div>
                      <div>
                        <label className="text-[9px] font-mono text-slate-400 uppercase block mb-0.5">Manager Contact Number</label>
                        <input
                          type="text"
                          required
                          value={stall.managerContact}
                          onChange={e => {
                            const val = e.target.value;
                            setNewEvent(prev => ({
                              ...prev,
                              stalls: prev.stalls.map(s => s.id === stall.id ? { ...s, managerContact: val } : s)
                            }));
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                          placeholder="e.g. +91 94480 12345"
                        />
                      </div>
                      <div>
                        <label className="text-[9px] font-mono text-slate-400 uppercase block mb-0.5">Manager Email (From Staff Profiles)</label>
                        <select
                          required
                          value={stall.managerEmail}
                          onChange={e => {
                            const email = e.target.value;
                            const matchedStaff = users.find(u => u.email && (email ? u.email.toLowerCase() === email.toLowerCase() : false));
                            setNewEvent(prev => ({
                              ...prev,
                              stalls: prev.stalls.map(s => s.id === stall.id ? {
                                ...s,
                                managerId: matchedStaff ? matchedStaff.id : undefined,
                                managerEmail: email,
                                managerName: matchedStaff ? matchedStaff.name : s.managerName,
                                managerContact: matchedStaff && (matchedStaff as any).phone ? (matchedStaff as any).phone : s.managerContact
                              } : s)
                            }));
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-mono"
                        >
                          <option value="">-- Select Staff Manager Email --</option>
                          {users.map(u => (
                            <option key={u.id} value={u.email}>
                              {u.name} ({u.email}) — {u.role}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">Location / Stall Spot</label>
                <input
                  type="text"
                  required
                  value={newEvent.location}
                  onChange={e => setNewEvent({ ...newEvent, location: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                  placeholder="e.g. Pavilion A, Temple Entry Gate"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">Target Sales Revenue (₹)</label>
                <input
                  type="number"
                  required
                  value={newEvent.targetRevenue}
                  onChange={e => setNewEvent({ ...newEvent, targetRevenue: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-mono"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">Organizer Division</label>
              <input
                type="text"
                required
                value={newEvent.organizer}
                onChange={e => setNewEvent({ ...newEvent, organizer: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                placeholder="e.g. ISKCON BBT Department"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">Start Date & Time</label>
                <div className="flex gap-2">
                  <input
                    type="date"
                    required
                    value={newEvent.startDate}
                    onChange={e => setNewEvent({ ...newEvent, startDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                  />
                  <input
                    type="time"
                    required
                    value={newEvent.startTime}
                    onChange={e => setNewEvent({ ...newEvent, startTime: e.target.value })}
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">End Date & Time</label>
                <div className="flex gap-2">
                  <input
                    type="date"
                    required
                    value={newEvent.endDate}
                    onChange={e => setNewEvent({ ...newEvent, endDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                  />
                  <input
                    type="time"
                    required
                    value={newEvent.endTime}
                    onChange={e => setNewEvent({ ...newEvent, endTime: e.target.value })}
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">Discount Campaign Rules</label>
              <input
                type="text"
                value={newEvent.discountRule}
                onChange={e => setNewEvent({ ...newEvent, discountRule: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                placeholder="e.g. Flat 20% on Devotional Books, 10% on Gifts"
              />
            </div>

            <div>
              <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">Brief Description</label>
              <textarea
                value={newEvent.description}
                onChange={e => setNewEvent({ ...newEvent, description: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold font-mono text-xs shadow-md transition-transform active:scale-95"
            >
              CREATE & INITIALIZE SALES EVENT
            </button>
          </form>
        </div>
      )}

      {/* 4. Event Workspace Tab */}
      {activeTab === 'workspace' && (
        !selectedEvent ? (
          <div className="p-12 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="w-12 h-12 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center mx-auto">
              <Bookmark className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white">No Event Selected</h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Please choose an active event from the Event Directory or create a new event first.
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <button
                onClick={() => setActiveTab('directory')}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs"
              >
                Go to Event Directory
              </button>
              {!isStaffOnly && (
                <button
                  onClick={() => setIsCreating(true)}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs"
                >
                  Create New Event
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Event Quick Selector Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-[#FAF8F5] dark:bg-slate-950 border border-[#E8E2D9] dark:border-slate-800/80">
              <div className="flex items-center gap-3">
                <Bookmark className="w-5 h-5 text-[#D97706]" />
                <div>
                  <span className="text-[10px] text-slate-400 block font-mono">SELECTED WORKSPACE EVENT</span>
                  <select
                    value={selectedEventId}
                    onChange={e => {
                      const id = e.target.value;
                      setSelectedEventId(id);
                      if (typeof window !== 'undefined') {
                        localStorage.setItem('iskcon_erp_selected_event_id', id);
                      }
                    }}
                    className="font-bold text-sm bg-transparent border-none text-slate-900 dark:text-white focus:outline-none cursor-pointer"
                  >
                    {(directoryEvents || []).map(ev => {
                      if (!ev) return null;
                      return (
                        <option key={ev.id} value={ev.id} className="dark:bg-slate-900">
                          {ev.name || 'Untitled Event'} ({((ev?.status || 'upcoming')).toUpperCase()})
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${
                  selectedEvent?.status === 'active'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : selectedEvent?.status === 'upcoming'
                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                    : 'bg-slate-50 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400'
                }`}>
                  {selectedEvent?.status || 'UPCOMING'}
                </span>

              {!isStaffOnly && selectedEvent?.status === 'upcoming' && (
                <button
                  onClick={handleStartEvent}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-[10px] font-mono shadow-sm"
                >
                  START EVENT
                </button>
              )}

              {!isStaffOnly && selectedEvent?.status === 'active' && (
                <button
                  onClick={handleCloseEvent}
                  className="px-3 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold text-[10px] font-mono shadow-sm"
                >
                  CLOSE EVENT & REFUND STOCK
                </button>
              )}

              {!isStaffOnly && selectedEvent?.status === 'active' && (
                <button
                  onClick={handleCancelEvent}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Cancel Event"
                >
                  <Ban className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Sub-tabs Panel */}
          <div className="flex overflow-x-auto border-b border-slate-200 dark:border-slate-800 scrollbar-none">
            {[
              { id: 'dashboard', label: 'Dashboard & Stats', icon: TrendingUp },
              { id: 'inventory', label: 'Allocated Inventory', icon: Boxes },
              { id: 'pos', label: 'Event POS checkout', icon: ShoppingCart, badge: selectedEvent?.status === 'active' ? 'Live' : null },
              { id: 'reports', label: 'Reports & Reconciliation', icon: FileSpreadsheet },
              { id: 'discount_ledger', label: 'Stall Member Discount Ledger', icon: Tags }
            ]
            .filter(tab => !(isStaffOnly && tab.id === 'inventory'))
            .map(tab => {
              const Icon = tab.icon;
              const isSubActive = workspaceSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setWorkspaceSubTab(tab.id as any)}
                  className={`shrink-0 flex items-center justify-center gap-2 py-3 px-4 text-xs font-bold border-b-2 transition-all relative whitespace-nowrap ${
                    isSubActive
                      ? 'border-amber-500 text-amber-600 font-bold'
                      : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
                  }`}
                >
                  <Icon className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span className="bg-emerald-500 text-white text-[8px] font-mono px-1 py-0.2 rounded-md uppercase shrink-0">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Sub-tab 1: Workspace Dashboard */}
          {workspaceSubTab === 'dashboard' && (
            <div className="space-y-6">
              {/* Stats Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-bold text-slate-400 font-mono">Event Revenue</span>
                    <IndianRupee className="w-4 h-4 text-amber-500" />
                  </div>
                  <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-2">
                    ₹{selectedEvent?.currentRevenue.toLocaleString('en-IN') || 0}
                  </p>
                  <div className="flex items-center gap-1.5 mt-2 text-[10px] text-slate-400">
                    <span className="font-semibold text-emerald-600">Cash: ₹{cashCollection}</span>
                    <span>•</span>
                    <span className="font-semibold text-indigo-500">UPI: ₹{upiCollection}</span>
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-bold text-slate-400 font-mono">Books Distributed</span>
                    <ShoppingBag className="w-4 h-4 text-emerald-500" />
                  </div>
                  <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-2">
                    {selectedEvent?.booksSoldQty || 0} <span className="text-xs font-normal text-slate-400">Units</span>
                  </p>
                  <span className="text-[10px] text-slate-400 font-semibold block mt-2">
                    Revenue: ₹{(selectedEvent?.booksSoldRevenue || 0).toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-bold text-slate-400 font-mono">Gifts / Other Sold</span>
                    <Gift className="w-4 h-4 text-indigo-500" />
                  </div>
                  <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-2">
                    {selectedEvent?.giftsSoldQty || 0} <span className="text-xs font-normal text-slate-400">Units</span>
                  </p>
                  <span className="text-[10px] text-slate-400 font-semibold block mt-2">
                    Revenue: ₹{(selectedEvent?.giftsSoldRevenue || 0).toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-bold text-slate-400 font-mono">Allocated stock</span>
                    <Boxes className="w-4 h-4 text-purple-500" />
                  </div>
                  <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-2">
                    {totalRemainingQty} / {totalAllocatedQty}
                  </p>
                  <div className="flex items-center gap-2 mt-2 text-[10px] text-slate-400">
                    <span className="font-semibold text-rose-500">{totalDamagedQty} Damaged</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left Panel: Detailed Info */}
                <div className="lg:col-span-2 space-y-6">
                  {/* Event details card */}
                  <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                    <h3 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono tracking-wider">
                      Event Stalls Details
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-1">
                        <span className="text-slate-400 block font-mono uppercase text-[9px]">Event Manager</span>
                        <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                          <User className="w-4 h-4 text-amber-500 shrink-0" />
                          <span className="font-semibold">{selectedEvent?.managerName || 'Not Assigned'}</span>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <span className="text-slate-400 block font-mono uppercase text-[9px]">Stall location</span>
                        <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                          <MapPin className="w-4 h-4 text-amber-500 shrink-0" />
                          <span className="font-semibold">{selectedEvent?.stallLocation || 'Not Set'}</span>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <span className="text-slate-400 block font-mono uppercase text-[9px]">Dates</span>
                        <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                          <Calendar className="w-4 h-4 text-amber-500 shrink-0" />
                          <span className="font-semibold">
                            {selectedEvent ? new Date(selectedEvent.startDate).toLocaleDateString() : ''} -{' '}
                            {selectedEvent ? new Date(selectedEvent.endDate).toLocaleDateString() : ''}
                          </span>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <span className="text-slate-400 block font-mono uppercase text-[9px]">Discount Rules</span>
                        <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                          <Tags className="w-4 h-4 text-amber-500 shrink-0" />
                          <span className="font-semibold">{selectedEvent?.discountRule}</span>
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/40 text-[11px] text-[#786C65] dark:text-slate-300 leading-relaxed">
                      <p className="font-semibold text-amber-800 dark:text-amber-400 flex items-center gap-1.5 mb-1">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>Manager Instruction Note</span>
                      </p>
                      {(selectedEvent?.description || '').split('|')[1] || selectedEvent?.description || 'Ensure stock counts are recorded daily. For cash collections, deposit securely at the central temple account desk daily.'}
                    </div>
                  </div>

                  {/* Top Products */}
                  <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                    <h3 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono tracking-wider flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <span>Best Selling Products inside Event</span>
                    </h3>

                    {topProducts.length === 0 ? (
                      <p className="p-8 text-center text-xs text-slate-400">No products sold in this event yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                        {topProducts.map((p, index) => (
                          <div key={p.id} className="py-3 flex items-center justify-between text-xs">
                            <div className="flex items-center gap-3">
                              <span className="w-5 h-5 rounded-full bg-amber-50 dark:bg-amber-950 flex items-center justify-center font-bold font-mono text-[10px] text-[#D97706]">
                                {index + 1}
                              </span>
                              <div>
                                <p className="font-bold text-slate-900 dark:text-white leading-tight">
                                  {p.productName}
                                </p>
                                <p className="text-[10px] text-slate-400 font-mono mt-0.5">{p.sku}</p>
                              </div>
                            </div>

                            <div className="text-right font-mono">
                              <p className="font-bold text-slate-950 dark:text-white">{p.soldQty} Sold</p>
                              <p className="text-[10px] text-slate-400">₹{(p.soldQty * p.price).toLocaleString('en-IN')}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Panel: Recent Transactions */}
                <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                  <h3 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono tracking-wider flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-amber-500" />
                    <span>Recent Stalls Receipts</span>
                  </h3>

                  {txs.length === 0 ? (
                    <p className="p-8 text-center text-xs text-slate-400">No transactions recorded yet.</p>
                  ) : (
                    <div className="space-y-3 max-h-[360px] overflow-y-auto scrollbar-thin">
                      {txs.map(tx => (
                        <div
                          key={tx.id}
                          className="p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 hover:border-slate-200 transition-colors bg-slate-50/50 dark:bg-slate-950/40 text-xs flex justify-between gap-3"
                        >
                          <div>
                            <p className="font-mono font-bold text-slate-900 dark:text-white">{tx.orderNumber}</p>
                            <p className="text-[9px] text-slate-400 font-mono mt-0.5">
                              {new Date(tx.timestamp).toLocaleTimeString()}
                            </p>
                            <span className="text-[9px] text-slate-400 font-mono block mt-1">
                              Cashier: {tx.cashierName}
                            </span>
                          </div>

                          <div className="text-right flex flex-col justify-between items-end">
                            <span className={`px-2 py-0.5 rounded text-[8px] font-mono font-bold uppercase border ${
                              tx.paymentMethod === 'upi'
                                ? 'bg-indigo-50 text-indigo-600 border-indigo-100'
                                : 'bg-amber-50 text-[#B45309] border-amber-100'
                            }`}>
                              {tx.paymentMethod}
                            </span>
                            <span className="font-bold font-mono text-slate-950 dark:text-white block mt-1">
                              ₹{tx.total.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Sub-tab 2: Inventory Allocation */}
          {workspaceSubTab === 'inventory' && (
            <div className="space-y-6">
              {/* Allocation form */}
              {selectedEvent?.status !== 'ended' && (
                <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                  <h3 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono tracking-wider flex items-center gap-2">
                    <Boxes className="w-5 h-5 text-[#D97706]" />
                    <span>Allocate Stock from Central Warehouse</span>
                  </h3>

                  <form onSubmit={handleAllocateInventory} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 items-end text-xs">
                    <div className="lg:col-span-2">
                      <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">
                        Select Product SKU
                      </label>
                      <select
                        value={allocProductId}
                        onChange={e => setAllocProductId(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none"
                        required
                      >
                        <option value="">-- Choose Product --</option>
                        {products.map(p => (
                          <option key={p.id} value={p.id}>
                            {p.name} (Avail: {p.stock}) - ₹{p.price}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">
                        Transfer Qty
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={allocQty}
                        onChange={e => setAllocQty(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-mono"
                        required
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">
                        Regular Price (₹)
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={`₹${regularProductPrice}`}
                        className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-mono font-bold"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">
                        Stall Member Disc (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={regularProductPrice}
                        value={allocDiscount}
                        onChange={e => {
                          const disc = Number(e.target.value);
                          setAllocDiscount(disc);
                          setAllocPurchasePriceInput(String(Math.max(0, regularProductPrice - disc)));
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-mono text-amber-600 font-bold"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">
                        Stall Purchase (₹) [Editable]
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={regularProductPrice}
                        value={allocPurchasePriceInput !== '' ? allocPurchasePriceInput : calculatedStallMemberPurchasePrice}
                        onChange={e => {
                          const val = e.target.value;
                          setAllocPurchasePriceInput(val);
                          const num = Number(val);
                          if (!isNaN(num)) {
                            setAllocDiscount(Math.max(0, regularProductPrice - num));
                          }
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 text-amber-800 dark:text-amber-400 font-mono font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    <div className="lg:col-span-3">
                      <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">
                        Assign Stall & Manager Email
                      </label>
                      <select
                        value={allocStallId}
                        onChange={e => setAllocStallId(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none text-xs"
                      >
                        <option value="">-- Choose Assigned Stall --</option>
                        {selectedEvent?.stalls?.map(stall => (
                          <option key={stall.id} value={stall.id}>
                            {stall.stallName} ({stall.managerName})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="lg:col-span-3">
                      <button
                        type="submit"
                        className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold font-mono text-xs shadow-md transition-transform active:scale-95 cursor-pointer"
                      >
                        ALLOCATE TO STALLS (WITH BULK DISCOUNT)
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Multi-Stall Manager Manifests Summary Cards */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono tracking-wider flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-amber-500" />
                    <span>Configured Event Stalls & Manager Manifests ({selectedEvent?.stalls?.length || 1})</span>
                  </h3>
                  {selectedEvent?.status !== 'ended' && (
                    <button
                      onClick={() => setAddStallModalOpen(true)}
                      className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold font-mono text-xs flex items-center gap-1.5 shadow-sm transition-transform active:scale-95 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>+ Add New Stall</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(selectedEvent?.stalls && selectedEvent.stalls.length > 0 ? selectedEvent.stalls : [
                    { id: 'default', stallName: selectedEvent?.stallLocation || 'Main Temple Stall', managerName: selectedEvent?.managerName || 'Manager', managerContact: '+91 94480 12345', managerEmail: 'manager@iskcon.net', locationSpot: 'Main Courtyard' }
                  ]).map(stall => {
                    const stallAllocations = eventAllocatedItems.filter(a => isAllocForStall(a, stall));
                    const totalQty = stallAllocations.reduce((acc, a) => acc + a.allocatedQty, 0);
                    const isUserStall = userAssignedStalls.some(s => s.id === stall.id);

                    return (
                      <div
                        key={stall.id}
                        className={`p-4 rounded-2xl bg-white dark:bg-slate-900 border shadow-2xs space-y-3 transition-all ${
                          isUserStall
                            ? 'border-emerald-400 dark:border-emerald-600 ring-2 ring-emerald-500/10'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex justify-between items-start">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[9px] font-mono font-bold text-amber-600 uppercase">Stall / Sub-Location</span>
                              {isUserStall && (
                                <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-mono text-[8px] font-bold border border-emerald-300">
                                  Your Stall
                                </span>
                              )}
                            </div>
                            <h4 className="font-bold text-sm text-slate-900 dark:text-white font-display mt-0.5">{stall.stallName}</h4>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-bold border border-amber-200">
                            {totalQty} SKUs Allocated
                          </span>
                        </div>

                        <div className="space-y-1 text-xs text-slate-500 font-mono pt-1 border-t border-slate-100 dark:border-slate-800">
                          <div className="flex justify-between">
                            <span>Manager:</span>
                            <span className="font-bold text-slate-800 dark:text-slate-200">{stall.managerName}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Contact:</span>
                            <span className="font-bold text-slate-800 dark:text-slate-200">{stall.managerContact}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Email (Auth/Alerts):</span>
                            <span className="font-bold text-[#B45309]">{stall.managerEmail}</span>
                          </div>
                        </div>

                        <div className="pt-2 flex items-center justify-between">
                          <span className="text-[10px] text-slate-400 font-mono">{stallAllocations.length} items in manifest</span>
                          <button
                            onClick={() => {
                              setSelectedStallForEmail(stall);
                              setEmailManifestModalOpen(true);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-[#B45309] dark:text-amber-400 font-bold text-[11px] font-mono flex items-center gap-1.5 transition-colors"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>Preview & Send Email Manifest</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Allocation List */}
              <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800/80 gap-3">
                  <div>
                    <h3 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono tracking-wider flex items-center gap-2">
                      <Boxes className="w-4 h-4 text-amber-500" />
                      <span>Allocated Items Inventory Ledger</span>
                    </h3>
                    {!canAdminOverride && userAssignedStalls.length > 0 && (
                      <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                        Restricted to your stall: <span className="font-bold text-[#B45309] dark:text-amber-400">{userAssignedStalls[0].stallName}</span> ({userEmail})
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 font-mono text-xs">
                    {canAdminOverride ? (
                      <div className="flex items-center gap-2">
                        <label className="text-slate-400 text-[10px] font-bold uppercase">Stall Filter:</label>
                        <select
                          value={ledgerStallFilter}
                          onChange={e => setLedgerStallFilter(e.target.value)}
                          className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white"
                        >
                          <option value="all">🌐 All Stalls ({eventAllocatedItems.length} Total SKUs)</option>
                          {stallsInEvent.map(st => (
                            <option key={st.id} value={st.id}>
                              🏪 {st.stallName} ({st.managerEmail})
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <span className="text-[10px] text-slate-400 font-mono">
                        Total SKUs Allocated: {visibleAllocations.length}
                      </span>
                    )}
                  </div>
                </div>

                {visibleAllocations.length === 0 ? (
                  <p className="p-12 text-center text-xs text-slate-400">
                    {!canAdminOverride && userAssignedStalls.length === 0
                      ? 'No stall is assigned to your account in this event.'
                      : 'No items allocated yet for this stall manifest.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-mono font-bold uppercase text-[9px]">
                          <th className="pb-3">Product Name / SKU / Stall</th>
                          <th className="pb-3 text-center">Allocated Qty</th>
                          <th className="pb-3 text-center">Sold Qty</th>
                          <th className="pb-3 text-center">Damaged Qty</th>
                          <th className="pb-3 text-center">Returned Qty</th>
                          <th className="pb-3 text-center">Remaining Stock</th>
                          <th className="pb-3 text-right">Customer Price</th>
                          <th className="pb-3 text-right">Stall Purchase</th>
                          <th className="pb-3 text-right">Total Sales</th>
                          <th className="pb-3 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                        {visibleAllocations.map(a => {
                          const remaining = Math.max(0, a.allocatedQty - a.soldQty - a.damagedQty);
                          const isEditing = editingAllocationId === a.id;

                          return (
                            <tr key={a.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-950/20">
                              <td className="py-3">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="font-bold text-slate-900 dark:text-white leading-tight">
                                    {a.productName}
                                  </p>
                                  {a.stallName && (
                                    <span className="px-1.5 py-0.2 rounded bg-amber-50 dark:bg-amber-950/60 text-[#B45309] dark:text-amber-300 border border-amber-200/60 font-mono text-[9px] font-bold">
                                      🏪 {a.stallName}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] text-slate-400 font-mono mt-0.5">{a.sku}</p>
                              </td>
                              <td className="py-3 text-center font-mono">{a.allocatedQty}</td>
                              <td className="py-3 text-center font-mono text-emerald-600 font-bold">{a.soldQty}</td>
                              <td className="py-3 text-center font-mono">
                                {isEditing ? (
                                  <input
                                    type="number"
                                    value={damagedInput}
                                    onChange={e => setDamagedInput(Number(e.target.value))}
                                    className="w-12 px-1 border border-slate-300 rounded font-mono text-center text-rose-500"
                                  />
                                ) : (
                                  <span className={a.damagedQty > 0 ? 'text-rose-500 font-bold font-mono' : 'font-mono'}>
                                    {a.damagedQty}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 text-center font-mono">
                                {isEditing ? (
                                  <input
                                    type="number"
                                    value={returnedInput}
                                    onChange={e => setReturnedInput(Number(e.target.value))}
                                    className="w-12 px-1 border border-slate-300 rounded font-mono text-center text-amber-500"
                                  />
                                ) : (
                                  <span className={a.returnedQty > 0 ? 'text-amber-500 font-bold font-mono' : 'font-mono'}>
                                    {a.returnedQty}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 text-center font-mono">
                                <span className={`px-2 py-0.5 rounded font-bold ${
                                  remaining === 0
                                    ? 'bg-rose-50 text-rose-700'
                                    : remaining <= 5
                                    ? 'bg-amber-50 text-amber-700 font-bold'
                                    : 'text-slate-800 dark:text-slate-200'
                                }`}>
                                  {remaining}
                                </span>
                              </td>
                              <td className="py-3 text-right font-mono">₹{a.price.toLocaleString('en-IN')}</td>
                              <td className="py-3 text-right font-mono">
                                <span className="font-bold text-amber-600">₹{a.stallMemberPurchasePrice !== undefined ? a.stallMemberPurchasePrice : a.price}</span>
                                {a.stallMemberDiscount ? (
                                  <span className="text-[9px] text-slate-400 block">Disc: ₹{a.stallMemberDiscount}</span>
                                ) : null}
                              </td>
                              <td className="py-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                                ₹{(a.soldQty * a.price).toLocaleString('en-IN')}
                              </td>
                              <td className="py-3 text-center">
                                {selectedEvent?.status !== 'ended' && (
                                  <>
                                    {isEditing ? (
                                      <div className="flex justify-center gap-1">
                                        <button
                                          onClick={() => handleUpdateAdjustments(a.id)}
                                          className="p-1 rounded bg-emerald-50 text-emerald-600 border border-emerald-200"
                                          title="Save"
                                        >
                                          <Check className="w-3 h-3" />
                                        </button>
                                        <button
                                          onClick={() => setEditingAllocationId(null)}
                                          className="p-1 rounded bg-slate-50 text-slate-400 border border-slate-200"
                                          title="Cancel"
                                        >
                                          <X className="w-3 h-3" />
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        onClick={() => {
                                          setEditingAllocationId(a.id);
                                          setDamagedInput(a.damagedQty);
                                          setReturnedInput(a.returnedQty);
                                        }}
                                        className="text-[10px] font-bold text-[#B45309] hover:underline"
                                      >
                                        Record Damage
                                      </button>
                                    )}
                                  </>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Sub-tab 3: Event POS Checkout */}
          {workspaceSubTab === 'pos' && (
            <div className="space-y-6 text-xs">
              {selectedEvent?.status !== 'active' ? (
                <div className="p-8 rounded-2xl bg-amber-50 border border-amber-200 text-center text-amber-800">
                  <AlertCircle className="w-8 h-8 text-amber-500 mx-auto mb-2" />
                  <p className="font-bold">POS Terminal Locked</p>
                  <p className="text-xs mt-1">
                    This terminal can only accept sales while the event status is **ACTIVE**.
                  </p>
                  {!isStaffOnly && (
                    <button
                      onClick={handleStartEvent}
                      className="mt-3 px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                    >
                      Start & Launch Event POS now
                    </button>
                  )}
                </div>
              ) : !canAdminOverride && userAssignedStalls.length === 0 ? (
                <div className="p-8 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-center space-y-3">
                  <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
                  <h3 className="text-sm font-bold text-rose-900 dark:text-rose-200">
                    Stall Terminal Access Restricted
                  </h3>
                  <p className="text-xs text-rose-700 dark:text-rose-300 max-w-md mx-auto">
                    Logged in as <span className="font-mono font-bold">{user?.email}</span> ({userRole}). Your email is not mapped to any stall in this event (<span className="font-bold">{selectedEvent?.name}</span>). Each stall manager can only view and checkout items allocated to their designated stall.
                  </p>
                  <div className="pt-2 text-[11px] font-mono text-slate-500">
                    Please contact the Event Administrator or log in with an authorized stall manager account.
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Stall Session Context Header Banner */}
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-200/80 dark:border-amber-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold shadow-xs">
                        <Store className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-[#B45309] dark:text-amber-400">
                            {canAdminOverride && activeStallId === 'all' ? 'Consolidated Event Catalog' : 'Active Stall POS Terminal'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-mono text-[10px] font-bold border border-emerald-200 flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3 text-emerald-600" />
                            <span>Session: {user?.email}</span>
                          </span>
                          {!canAdminOverride && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-[#B45309] dark:text-amber-300 font-mono text-[9px] font-bold border border-amber-300">
                              Isolated Stall Manifest
                            </span>
                          )}
                        </div>
                        <h3 className="font-bold text-sm text-slate-900 dark:text-white font-display mt-0.5">
                          {currentStall ? (
                            <>
                              Stall: <span className="text-[#B45309] dark:text-amber-300 font-bold">{currentStall.stallName}</span>
                              <span className="text-slate-400 font-normal ml-1.5 text-xs">
                                ({currentStall.managerName || 'Manager'} • {currentStall.managerEmail})
                              </span>
                            </>
                          ) : (
                            <span>All Stalls (Combined Event Ledger)</span>
                          )}
                        </h3>
                      </div>
                    </div>

                    {/* Stall Switcher: Admins can choose all or any stall; Multi-stall managers can choose between their assigned stalls */}
                    {(canAdminOverride || userAssignedStalls.length > 1) && (
                      <div className="flex items-center gap-2 font-mono text-xs">
                        <label className="text-slate-500 whitespace-nowrap text-[11px] font-bold">
                          {canAdminOverride ? 'Admin Stall View:' : 'Your Stalls:'}
                        </label>
                        <select
                          value={activeStallId}
                          onChange={e => {
                            setActiveStallId(e.target.value);
                            setPosCart([]);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-slate-900 dark:text-white font-bold text-xs focus:ring-2 focus:ring-amber-500/20"
                        >
                          {canAdminOverride && (
                            <option value="all">🌐 All Stalls (Combined Event Ledger)</option>
                          )}
                          {(canAdminOverride ? stallsInEvent : userAssignedStalls).map(st => (
                            <option key={st.id} value={st.id}>
                              🏪 {st.stallName} ({st.managerEmail})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                    {/* Left Side: Product catalog selection & search */}
                    <div className="lg:col-span-2 space-y-4">
                      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-3">
                        <div className="relative">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={posSearch}
                            onChange={e => setPosSearch(e.target.value)}
                            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs focus:outline-none"
                            placeholder="Search allocated books / gift items in your stall manifest..."
                          />
                        </div>
                      </div>

                      {/* Products grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {posAllocations.length === 0 ? (
                          <div className="col-span-full p-8 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-slate-400 space-y-2">
                            <Boxes className="w-8 h-8 mx-auto text-slate-300" />
                            <p className="font-bold text-xs text-slate-600 dark:text-slate-300">No stock allocated to this stall manifest</p>
                            <p className="text-[11px]">Transfer stock to this stall using the "Inventory & Allocation" tab to begin selling.</p>
                          </div>
                        ) : posCatalogProducts
                          .filter(p => {
                            const matchesSearch =
                              p.name.toLowerCase().includes(posSearch.toLowerCase()) ||
                              p.sku.toLowerCase().includes(posSearch.toLowerCase()) ||
                              p.barcode === posSearch;
                            return matchesSearch;
                          })
                          .map(p => {
                            const normSku = (p.sku || '').trim().toUpperCase();
                            const alloc = posAllocations.find(a => (a.sku || '').trim().toUpperCase() === normSku)!;
                            const remaining = Math.max(0, alloc.allocatedQty - alloc.soldQty - alloc.damagedQty - (alloc.returnedQty || 0));

                            return (
                              <div
                                key={p.id}
                                onClick={() => {
                                  if (remaining > 0) handlePOSAddToCart(p);
                                }}
                                className={`p-4 rounded-2xl bg-white dark:bg-slate-900 border hover:border-amber-500/50 transition-all cursor-pointer flex flex-col justify-between space-y-3 relative overflow-hidden group ${
                                  remaining === 0
                                    ? 'opacity-60 border-slate-200 cursor-not-allowed bg-slate-50/50'
                                    : 'border-slate-200 dark:border-slate-800 shadow-2xs'
                                }`}
                              >
                                <div className="flex justify-between items-start">
                                  <div>
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-[9px] font-mono font-bold uppercase text-slate-400">
                                        {p.category}
                                      </span>
                                      {alloc.stallName && (
                                        <span className="text-[9px] font-mono font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 px-1 rounded border border-amber-200/60">
                                          {alloc.stallName}
                                        </span>
                                      )}
                                    </div>
                                    <h4 className="font-bold text-xs text-slate-950 dark:text-white mt-0.5 line-clamp-1 font-display">
                                      {p.name}
                                    </h4>
                                  </div>
                                  <span className="font-bold font-mono text-[#D97706] text-xs">₹{p.price}</span>
                                </div>

                                <div className="flex justify-between items-center text-[10px] font-mono">
                                  <span className="text-slate-400">Available:</span>
                                  <span className={`font-bold ${remaining === 0 ? 'text-rose-500' : 'text-emerald-600'}`}>
                                    {remaining === 0 ? 'OUT OF STOCK' : `${remaining} units`}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>

                    {/* Right Side: Event Cart */}
                    <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                        <h3 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono tracking-wider flex items-center gap-2">
                          <ShoppingCart className="w-4 h-4 text-amber-500" />
                          <span>Event Cart</span>
                        </h3>
                        {posCart.length > 0 && (
                          <div className="flex items-center gap-1.5 font-mono text-[11px]">
                            <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium border border-blue-200/80 dark:border-blue-800/80">
                              {posCart.length} {posCart.length === 1 ? 'item' : 'items'}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-semibold border border-emerald-200/80 dark:border-emerald-800/80">
                              {posCart.reduce((acc, it) => acc + it.quantity, 0)} {posCart.reduce((acc, it) => acc + it.quantity, 0) === 1 ? 'unit' : 'units'}
                            </span>
                          </div>
                        )}
                      </div>

                      {posCart.length === 0 ? (
                        <p className="p-12 text-center text-slate-400 text-xs">Event cart is empty. Click items to add.</p>
                      ) : (
                        <div className="space-y-4">
                          <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                            {posCart.map(item => {
                              const lineTotal = item.product.price * item.quantity;
                              const lineDiscount = (lineTotal * item.discount) / 100;
                              return (
                                <div
                                  key={item.product.id}
                                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 text-xs space-y-1.5"
                                >
                                  <div className="flex justify-between items-start font-medium">
                                    <span className="font-bold truncate max-w-[120px]">{item.product.name}</span>
                                    <span className="font-mono font-bold">₹{(lineTotal - lineDiscount).toFixed(2)}</span>
                                  </div>

                                  <div className="flex justify-between items-center text-[10px]">
                                    <div className="flex items-center gap-1 border border-slate-200 rounded px-1.5 py-0.5">
                                      <button
                                        type="button"
                                        onClick={() => handlePOSUpdateQty(item.product.id, item.quantity - 1)}
                                        className="font-bold text-slate-400 hover:text-slate-700"
                                      >
                                        -
                                      </button>
                                      <span className="font-mono font-bold px-1">{item.quantity}</span>
                                      <button
                                        type="button"
                                        onClick={() => handlePOSUpdateQty(item.product.id, item.quantity + 1)}
                                        className="font-bold text-slate-400 hover:text-slate-700"
                                      >
                                        +
                                      </button>
                                    </div>

                                    <div className="flex items-center gap-1 font-mono">
                                      <span className="text-slate-400">Discount:</span>
                                      <select
                                        value={item.discount}
                                        onChange={e => {
                                          const disc = Number(e.target.value);
                                          setPosCart(prev =>
                                            prev.map(c =>
                                              c.product.id === item.product.id
                                                ? { ...c, discount: disc }
                                                : c
                                            )
                                          );
                                        }}
                                        className="border rounded bg-transparent focus:outline-none"
                                      >
                                        <option value={0}>0%</option>
                                        <option value={10}>10%</option>
                                        <option value={20}>20%</option>
                                        <option value={50}>50%</option>
                                      </select>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {/* Payment & sales options */}
                          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                            <div>
                              <span className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">
                                Payment Method
                              </span>
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() => setPosPaymentMethod('upi')}
                                  className={`py-1.5 rounded-xl border text-center font-bold transition-all ${
                                    posPaymentMethod === 'upi'
                                      ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                                      : 'border-slate-200 text-slate-600'
                                  }`}
                                >
                                  UPI Payment
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPosPaymentMethod('cash')}
                                  className={`py-1.5 rounded-xl border text-center font-bold transition-all ${
                                    posPaymentMethod === 'cash'
                                      ? 'bg-amber-50 border-amber-200 text-[#B45309]'
                                      : 'border-slate-200 text-slate-600'
                                  }`}
                                >
                                  Cash Payment
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Checkout button */}
                          <button
                            type="button"
                            onClick={handlePOSCheckout}
                            className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold font-mono text-xs shadow-md mt-2 transition-all flex items-center justify-center gap-1.5"
                          >
                            <ShoppingCart className="w-4 h-4" />
                            <span>COMPLETE STALL CHECKOUT</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Sub-tab 4: Reports & Reconciliation */}
          {workspaceSubTab === 'reports' && (
            <div className="space-y-6">
              {/* Detailed Event Reports Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
                {/* 1. Sales summary report */}
                <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                  <div className="flex justify-between items-center pb-2 border-b border-slate-100 dark:border-slate-800/80">
                    <h3 className="font-bold text-slate-950 dark:text-white uppercase font-mono tracking-wider">
                      Event Sales Summary Report
                    </h3>
                    <button
                      onClick={() => handleExport('csv')}
                      className="text-xs font-bold text-amber-600 hover:underline flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export CSV</span>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Total Event Revenue:</span>
                      <span className="font-bold text-slate-900 dark:text-white font-mono">
                        ₹{selectedEvent?.currentRevenue.toLocaleString('en-IN') || 0}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Total Bill Transactions:</span>
                      <span className="font-bold text-slate-900 dark:text-white font-mono">
                        {txs.length}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Books Distributed Sold:</span>
                      <span className="font-bold text-slate-900 dark:text-white font-mono">
                        {selectedEvent?.booksSoldQty || 0} Units (₹
                        {(selectedEvent?.booksSoldRevenue || 0).toLocaleString('en-IN')})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Gifts / Souvenirs Sold:</span>
                      <span className="font-bold text-slate-900 dark:text-white font-mono">
                        {selectedEvent?.giftsSoldQty || 0} Units (₹
                        {(selectedEvent?.giftsSoldRevenue || 0).toLocaleString('en-IN')})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Average Bill/Ticket Value:</span>
                      <span className="font-bold text-slate-900 dark:text-white font-mono">
                        ₹
                        {txs.length > 0
                          ? Math.round((selectedEvent?.currentRevenue || 0) / txs.length).toLocaleString('en-IN')
                          : 0}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2. Payment collection reconciliation */}
                <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                  <div className="flex justify-between items-center pb-2 border-b border-slate-100 dark:border-slate-800/80">
                    <h3 className="font-bold text-slate-950 dark:text-white uppercase font-mono tracking-wider">
                      Stall Financial Reconciliation
                    </h3>
                    <button
                      onClick={() => window.print()}
                      className="text-xs font-bold text-amber-600 hover:underline flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print Summary</span>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex justify-between items-center p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800/80">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                        <span className="font-bold text-slate-700 dark:text-slate-300">UPI Payments Collection</span>
                      </div>
                      <span className="font-bold text-indigo-500 font-mono">₹{upiCollection.toLocaleString('en-IN')}</span>
                    </div>

                    <div className="flex justify-between items-center p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800/80">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                        <span className="font-bold text-slate-700 dark:text-slate-300">Cash Payments Collection</span>
                      </div>
                      <span className="font-bold text-[#B45309] font-mono">₹{cashCollection.toLocaleString('en-IN')}</span>
                    </div>

                    <div className="p-3 bg-amber-50/40 border border-amber-100 rounded-xl">
                      <span className="text-[10px] uppercase font-bold text-[#B45309] font-mono block mb-1">
                        Deposit Instructions
                      </span>
                      <p className="text-[10px] text-slate-500 leading-normal">
                        Verify cash drawer balance against Cash Payment receipts before final closing. Send UPI settlement slips to accounts department.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Inventory Reconciliation summary */}
              <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                <div className="pb-3 border-b border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono tracking-wider">
                    Inventory Reconciliation Ledger
                  </h3>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleExport('excel')}
                      className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:border-emerald-300 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400 flex items-center gap-1.5 font-bold text-xs transition-colors cursor-pointer shadow-2xs"
                      title="Download Excel spreadsheet of allocated inventory & revenue (.xlsx)"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Export Excel</span>
                    </button>
                    <button
                      onClick={() => handleExport('pdf')}
                      className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-300 text-slate-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-400 flex items-center gap-1.5 font-bold text-xs transition-colors cursor-pointer shadow-2xs"
                      title="Download formatted PDF reconciliation report (.pdf)"
                    >
                      <FileText className="w-3.5 h-3.5 text-rose-600" />
                      <span>Export PDF</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                    <span className="text-slate-400 block font-mono text-[9px] uppercase">Allocated Stock</span>
                    <span className="font-bold font-mono text-slate-900 dark:text-white text-base mt-1 block">
                      {totalAllocatedQty}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                    <span className="text-slate-400 block font-mono text-[9px] uppercase">Sold Units</span>
                    <span className="font-bold font-mono text-emerald-600 text-base mt-1 block">
                      {totalSoldQty}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                    <span className="text-slate-400 block font-mono text-[9px] uppercase">Damaged Units</span>
                    <span className="font-bold font-mono text-rose-500 text-base mt-1 block">
                      {totalDamagedQty}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                    <span className="text-slate-400 block font-mono text-[9px] uppercase">Unsold Stock Refunded</span>
                    <span className="font-bold font-mono text-indigo-500 text-base mt-1 block">
                      {selectedEvent?.status === 'ended' ? totalRemainingQty : 'Pending Event End'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Sub-tab 5: Stall Member Discount Ledger & Historical Tracking */}
          {workspaceSubTab === 'discount_ledger' && (
            <div className="space-y-6">
              {/* Discount Ledger Header & Mode Switcher / Export Buttons */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
                <div>
                  <h3 className="font-bold text-slate-950 dark:text-white font-display text-base flex items-center gap-2">
                    <Tags className="w-5 h-5 text-amber-500" />
                    <span>Stall Member Discount Ledger & Historical Tracking</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Permanent centralized tracking of all bulk discounts given to members across events, months, and years.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => exportDiscountLedgerToExcel(discountLedgerEntries, 'Stall Member Discount Ledger')}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-700 dark:text-slate-200 hover:text-emerald-700 flex items-center gap-1.5 font-bold text-xs transition-colors shadow-2xs"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Export Excel</span>
                  </button>
                  <button
                    onClick={() => exportDiscountLedgerToPdf(discountLedgerEntries, 'Stall Member Discount Ledger')}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-700 dark:text-slate-200 hover:text-rose-700 flex items-center gap-1.5 font-bold text-xs transition-colors shadow-2xs"
                  >
                    <FileText className="w-3.5 h-3.5 text-rose-600" />
                    <span>Export PDF</span>
                  </button>
                  <button
                    onClick={() => exportDiscountLedgerToCsv(discountLedgerEntries, 'Stall Member Discount Ledger')}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-slate-700 dark:text-slate-200 hover:text-amber-700 flex items-center gap-1.5 font-bold text-xs transition-colors shadow-2xs"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-amber-600" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              {/* Summary Cards */}
              {(() => {
                const totalDisc = discountLedgerEntries.reduce((a, c) => a + (c.totalDiscountGiven || 0), 0);
                const totalOrig = discountLedgerEntries.reduce((a, c) => a + (c.totalOriginalValue || 0), 0);
                const uniqueMems = new Set(discountLedgerEntries.map(e => e.memberId)).size;
                const uniqueEvts = new Set(discountLedgerEntries.map(e => e.eventId)).size;
                const totalQty = discountLedgerEntries.reduce((a, c) => a + (c.allocatedQty || 0), 0);

                return (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-1">
                      <span className="text-[10px] font-mono text-slate-400 uppercase font-bold">Total Discount Given</span>
                      <p className="font-bold text-emerald-600 font-mono text-lg">₹{totalDisc.toLocaleString('en-IN')}</p>
                      <span className="text-[10px] text-slate-500 block">Across all events & members</span>
                    </div>
                    <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-1">
                      <span className="text-[10px] font-mono text-slate-400 uppercase font-bold">Members Benefited</span>
                      <p className="font-bold text-amber-600 font-mono text-lg">{uniqueMems} Members</p>
                      <span className="text-[10px] text-slate-500 block">Stable unique IDs</span>
                    </div>
                    <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-1">
                      <span className="text-[10px] font-mono text-slate-400 uppercase font-bold">Events Participated</span>
                      <p className="font-bold text-indigo-600 font-mono text-lg">{uniqueEvts} Events</p>
                      <span className="text-[10px] text-slate-500 block">Multi-event tracking</span>
                    </div>
                    <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-1">
                      <span className="text-[10px] font-mono text-slate-400 uppercase font-bold">Products Distributed</span>
                      <p className="font-bold text-slate-900 dark:text-white font-mono text-lg">{totalQty} Units</p>
                      <span className="text-[10px] text-slate-500 block">Original value: ₹{totalOrig.toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                );
              })()}

              {/* View Mode Selector Tabs */}
              <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                {[
                  { id: 'all', label: 'Complete Ledger Transactions' },
                  { id: 'member', label: 'Individual Member Ledger' },
                  { id: 'event', label: 'Event-Wise Reports' },
                  { id: 'monthly', label: 'Monthly Calculations' },
                  { id: 'yearly', label: 'Yearly Calculations & Rankings' },
                ].map(mode => (
                  <button
                    key={mode.id}
                    onClick={() => setLedgerReportMode(mode.id as any)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                      ledgerReportMode === mode.id
                        ? 'bg-amber-500 text-slate-950 shadow-md'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              {/* Mode 1: Complete Ledger Table */}
              {ledgerReportMode === 'all' && (
                <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                  <div className="flex flex-col sm:flex-row gap-3 justify-between items-center">
                    <div className="relative flex-1 w-full max-w-sm">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                      <input
                        type="text"
                        placeholder="Search member name, SKU, event or email..."
                        value={ledgerSearchQuery}
                        onChange={e => setLedgerSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="flex gap-2 w-full sm:w-auto">
                      <select
                        value={ledgerEventFilter}
                        onChange={e => setLedgerEventFilter(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200"
                      >
                        <option value="all">All Events</option>
                        {events.map(ev => (
                          <option key={ev.id} value={ev.name}>{ev.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs whitespace-nowrap">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-400 font-mono text-[10px] uppercase border-y border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-3 px-3">Member Name & ID</th>
                          <th className="py-3 px-3">Event & Stall</th>
                          <th className="py-3 px-3">Product SKU & Name</th>
                          <th className="py-3 px-3 text-center">Qty</th>
                          <th className="py-3 px-3 text-right">Reg. Price</th>
                          <th className="py-3 px-3 text-right">Discount/Unit</th>
                          <th className="py-3 px-3 text-right">Member Price</th>
                          <th className="py-3 px-3 text-right">Original Value</th>
                          <th className="py-3 px-3 text-right">Total Discount</th>
                          <th className="py-3 px-3 text-right">Member Value</th>
                          <th className="py-3 px-3">Date & By</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-200">
                        {discountLedgerEntries
                          .filter(e => {
                            if (ledgerEventFilter !== 'all' && e.eventName !== ledgerEventFilter) return false;
                            if (ledgerSearchQuery) {
                              const q = ledgerSearchQuery.toLowerCase();
                              return (
                                e.memberName.toLowerCase().includes(q) ||
                                e.memberEmail.toLowerCase().includes(q) ||
                                e.sku.toLowerCase().includes(q) ||
                                e.productName.toLowerCase().includes(q) ||
                                e.eventName.toLowerCase().includes(q)
                              );
                            }
                            return true;
                          })
                          .map(entry => (
                            <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="py-3 px-3">
                                <span className="font-bold block text-slate-950 dark:text-white">{entry.memberName}</span>
                                <span className="text-[10px] text-slate-400 font-mono">{entry.memberEmail}</span>
                              </td>
                              <td className="py-3 px-3">
                                <span className="font-bold block text-slate-800 dark:text-slate-200">{entry.eventName}</span>
                                <span className="text-[10px] text-amber-600">{entry.stallName || 'Main Stall'}</span>
                              </td>
                              <td className="py-3 px-3">
                                <span className="font-mono font-bold text-indigo-600 block">{entry.sku}</span>
                                <span className="text-[11px] text-slate-600 dark:text-slate-300">{entry.productName}</span>
                              </td>
                              <td className="py-3 px-3 text-center font-bold font-mono">{entry.allocatedQty}</td>
                              <td className="py-3 px-3 text-right font-mono">₹{entry.regularPrice}</td>
                              <td className="py-3 px-3 text-right font-mono font-bold text-amber-600">₹{entry.discountPerUnit}</td>
                              <td className="py-3 px-3 text-right font-mono">₹{entry.discountedPurchasePrice}</td>
                              <td className="py-3 px-3 text-right font-mono">₹{entry.totalOriginalValue.toLocaleString('en-IN')}</td>
                              <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600">₹{entry.totalDiscountGiven.toLocaleString('en-IN')}</td>
                              <td className="py-3 px-3 text-right font-mono font-bold">₹{entry.totalDiscountedValue.toLocaleString('en-IN')}</td>
                              <td className="py-3 px-3">
                                <span className="block text-[11px]">{new Date(entry.allocationDate).toLocaleDateString('en-IN')}</span>
                                <span className="text-[10px] text-slate-400">By {entry.allocatedBy}</span>
                              </td>
                            </tr>
                          ))}
                        {discountLedgerEntries.length === 0 && (
                          <tr>
                            <td colSpan={11} className="py-8 text-center text-slate-400">
                              No discount ledger transactions recorded yet. Allocate products with stall member discounts during event stock allocation.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Mode 2: Individual Member Ledger */}
              {ledgerReportMode === 'member' && (
                <div className="space-y-6">
                  <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                    <div className="flex flex-col sm:flex-row gap-4 items-center justify-between">
                      <div>
                        <h4 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono">Select Stall Member</h4>
                        <p className="text-xs text-slate-400">View complete continuous discount history across all events and stalls.</p>
                      </div>
                      <select
                        value={selectedLedgerMemberId}
                        onChange={e => setSelectedLedgerMemberId(e.target.value)}
                        className="px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white w-full sm:w-72"
                      >
                        <option value="">-- Choose Member --</option>
                        {Array.from(new Set(discountLedgerEntries.map(e => e.memberId))).map(memId => {
                          const memEntry = discountLedgerEntries.find(e => e.memberId === memId);
                          return (
                            <option key={memId} value={memId}>
                              {memEntry?.memberName} ({memEntry?.memberEmail})
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>

                  {selectedLedgerMemberId ? (
                    (() => {
                      const memberEntries = discountLedgerEntries.filter(e => e.memberId === selectedLedgerMemberId);
                      const memberInfo = memberEntries[0];
                      const totalEvents = new Set(memberEntries.map(e => e.eventId)).size;
                      const totalProductsReceived = memberEntries.reduce((a, c) => a + c.allocatedQty, 0);
                      const totalOrigVal = memberEntries.reduce((a, c) => a + c.totalOriginalValue, 0);
                      const totalDiscGiven = memberEntries.reduce((a, c) => a + c.totalDiscountGiven, 0);
                      const totalMemberVal = memberEntries.reduce((a, c) => a + c.totalDiscountedValue, 0);
                      const avgDiscPct = totalOrigVal > 0 ? ((totalDiscGiven / totalOrigVal) * 100).toFixed(1) : '0';

                      return (
                        <div className="space-y-6">
                          {/* Member Profile Summary Card */}
                          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                              <div className="flex items-center gap-3">
                                <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold text-base">
                                  {memberInfo?.memberName?.slice(0, 2).toUpperCase()}
                                </div>
                                <div>
                                  <h3 className="font-bold text-base text-slate-950 dark:text-white font-display">
                                    {memberInfo?.memberName}
                                  </h3>
                                  <p className="text-xs text-slate-400 font-mono">
                                    {memberInfo?.memberEmail} • {memberInfo?.memberContact || 'No phone'}
                                  </p>
                                </div>
                              </div>
                              <button
                                onClick={() => exportDiscountLedgerToPdf(memberEntries, `Member_Ledger_${memberInfo?.memberName}`)}
                                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md"
                              >
                                <Download className="w-4 h-4" />
                                <span>Export Member Ledger PDF</span>
                              </button>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-6 gap-4 text-center">
                              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                                <span className="text-[10px] font-mono text-slate-400 uppercase">Events Participated</span>
                                <span className="font-bold font-mono text-slate-900 dark:text-white text-base mt-1 block">{totalEvents}</span>
                              </div>
                              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                                <span className="text-[10px] font-mono text-slate-400 uppercase">Products Received</span>
                                <span className="font-bold font-mono text-indigo-600 text-base mt-1 block">{totalProductsReceived} Units</span>
                              </div>
                              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                                <span className="text-[10px] font-mono text-slate-400 uppercase">Original Value</span>
                                <span className="font-bold font-mono text-slate-900 dark:text-white text-base mt-1 block">₹{totalOrigVal.toLocaleString('en-IN')}</span>
                              </div>
                              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                                <span className="text-[10px] font-mono text-slate-400 uppercase">Total Discount</span>
                                <span className="font-bold font-mono text-emerald-600 text-base mt-1 block">₹{totalDiscGiven.toLocaleString('en-IN')}</span>
                              </div>
                              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                                <span className="text-[10px] font-mono text-slate-400 uppercase">Member Price Value</span>
                                <span className="font-bold font-mono text-amber-600 text-base mt-1 block">₹{totalMemberVal.toLocaleString('en-IN')}</span>
                              </div>
                              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                                <span className="text-[10px] font-mono text-slate-400 uppercase">Avg Discount %</span>
                                <span className="font-bold font-mono text-indigo-500 text-base mt-1 block">{avgDiscPct}%</span>
                              </div>
                            </div>
                          </div>

                          {/* Member Event-Wise & Product-Wise History Table */}
                          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                            <h4 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono">
                              Event & Product-Wise Allocation History
                            </h4>
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs whitespace-nowrap">
                                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-400 font-mono text-[10px] uppercase border-y border-slate-200 dark:border-slate-800">
                                  <tr>
                                    <th className="py-3 px-3">Event Name</th>
                                    <th className="py-3 px-3">Stall Assigned</th>
                                    <th className="py-3 px-3">SKU & Product Name</th>
                                    <th className="py-3 px-3 text-center">Qty</th>
                                    <th className="py-3 px-3 text-right">Regular Price</th>
                                    <th className="py-3 px-3 text-right">Discount/Unit</th>
                                    <th className="py-3 px-3 text-right">Member Price</th>
                                    <th className="py-3 px-3 text-right">Total Discount Given</th>
                                    <th className="py-3 px-3">Allocation Date</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                  {memberEntries.map(entry => (
                                    <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                                      <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">{entry.eventName}</td>
                                      <td className="py-3 px-3 text-amber-600">{entry.stallName || 'Main Stall'}</td>
                                      <td className="py-3 px-3">
                                        <span className="font-mono text-indigo-600 font-bold block">{entry.sku}</span>
                                        <span className="text-slate-600 dark:text-slate-300">{entry.productName}</span>
                                      </td>
                                      <td className="py-3 px-3 text-center font-bold font-mono">{entry.allocatedQty}</td>
                                      <td className="py-3 px-3 text-right font-mono">₹{entry.regularPrice}</td>
                                      <td className="py-3 px-3 text-right font-mono font-bold text-amber-600">₹{entry.discountPerUnit}</td>
                                      <td className="py-3 px-3 text-right font-mono">₹{entry.discountedPurchasePrice}</td>
                                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600">₹{entry.totalDiscountGiven.toLocaleString('en-IN')}</td>
                                      <td className="py-3 px-3">{new Date(entry.allocationDate).toLocaleDateString('en-IN')}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="p-12 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-400 text-xs">
                      Please select a stall member from the dropdown above to inspect their permanent continuous discount ledger.
                    </div>
                  )}
                </div>
              )}

              {/* Mode 3: Event-Wise Discount Report */}
              {ledgerReportMode === 'event' && (
                <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                  <div className="flex justify-between items-center pb-3 border-b border-slate-100 dark:border-slate-800">
                    <h4 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono">Event-Wise Discount Reports</h4>
                    <button
                      onClick={() => exportDiscountLedgerToExcel(discountLedgerEntries, 'Event_Wise_Discount_Report')}
                      className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 text-emerald-700 font-bold text-xs flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Event Reports</span>
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs whitespace-nowrap">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-400 font-mono text-[10px] uppercase border-y border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-3 px-3">Event Name</th>
                          <th className="py-3 px-3 text-center">Participating Members</th>
                          <th className="py-3 px-3 text-center">Total Products Allocated</th>
                          <th className="py-3 px-3 text-right">Total Original Value</th>
                          <th className="py-3 px-3 text-right">Total Discount Given</th>
                          <th className="py-3 px-3 text-right">Discounted Purchase Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {Array.from(new Set(discountLedgerEntries.map(e => e.eventId))).map(evId => {
                          const evEntries = discountLedgerEntries.filter(e => e.eventId === evId);
                          const evName = evEntries[0]?.eventName || evId;
                          const membersCount = new Set(evEntries.map(e => e.memberId)).size;
                          const totalQty = evEntries.reduce((a, c) => a + c.allocatedQty, 0);
                          const origVal = evEntries.reduce((a, c) => a + c.totalOriginalValue, 0);
                          const discGiven = evEntries.reduce((a, c) => a + c.totalDiscountGiven, 0);
                          const netVal = evEntries.reduce((a, c) => a + c.totalDiscountedValue, 0);

                          return (
                            <tr key={evId} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">{evName}</td>
                              <td className="py-3 px-3 text-center font-bold text-amber-600 font-mono">{membersCount} Members</td>
                              <td className="py-3 px-3 text-center font-mono font-bold">{totalQty} Units</td>
                              <td className="py-3 px-3 text-right font-mono">₹{origVal.toLocaleString('en-IN')}</td>
                              <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600">₹{discGiven.toLocaleString('en-IN')}</td>
                              <td className="py-3 px-3 text-right font-mono font-bold">₹{netVal.toLocaleString('en-IN')}</td>
                            </tr>
                          );
                        })}
                        {discountLedgerEntries.length === 0 && (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-slate-400">No event records available.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Mode 4: Monthly Discount Calculation */}
              {ledgerReportMode === 'monthly' && (
                <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                  <div className="flex justify-between items-center pb-3 border-b border-slate-100 dark:border-slate-800">
                    <h4 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono">Monthly Discount Calculations</h4>
                    <button
                      onClick={() => exportDiscountLedgerToExcel(discountLedgerEntries, 'Monthly_Discount_Report')}
                      className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 text-emerald-700 font-bold text-xs flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Monthly Report</span>
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs whitespace-nowrap">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-400 font-mono text-[10px] uppercase border-y border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-3 px-3">Month & Year</th>
                          <th className="py-3 px-3 text-center">Members Benefited</th>
                          <th className="py-3 px-3 text-center">Products Allocated</th>
                          <th className="py-3 px-3 text-right">Total Original Value</th>
                          <th className="py-3 px-3 text-right">Total Discount Given</th>
                          <th className="py-3 px-3 text-right">Total Discounted Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {Array.from(new Set(discountLedgerEntries.map(e => new Date(e.allocationDate).toLocaleString('en-IN', { month: 'long', year: 'numeric' })))).map(monthStr => {
                          const mEntries = discountLedgerEntries.filter(e => new Date(e.allocationDate).toLocaleString('en-IN', { month: 'long', year: 'numeric' }) === monthStr);
                          const memCount = new Set(mEntries.map(e => e.memberId)).size;
                          const qty = mEntries.reduce((a, c) => a + c.allocatedQty, 0);
                          const orig = mEntries.reduce((a, c) => a + c.totalOriginalValue, 0);
                          const disc = mEntries.reduce((a, c) => a + c.totalDiscountGiven, 0);
                          const net = mEntries.reduce((a, c) => a + c.totalDiscountedValue, 0);

                          return (
                            <tr key={monthStr} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">{monthStr}</td>
                              <td className="py-3 px-3 text-center font-bold text-amber-600 font-mono">{memCount} Members</td>
                              <td className="py-3 px-3 text-center font-mono font-bold">{qty} Units</td>
                              <td className="py-3 px-3 text-right font-mono">₹{orig.toLocaleString('en-IN')}</td>
                              <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600">₹{disc.toLocaleString('en-IN')}</td>
                              <td className="py-3 px-3 text-right font-mono font-bold">₹{net.toLocaleString('en-IN')}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Mode 5: Yearly Discount Calculation & Member Rankings */}
              {ledgerReportMode === 'yearly' && (
                <div className="space-y-6">
                  <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                    <div className="flex justify-between items-center pb-3 border-b border-slate-100 dark:border-slate-800">
                      <h4 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono">Yearly Discount Calculations & Comparisons</h4>
                      <button
                        onClick={() => exportDiscountLedgerToExcel(discountLedgerEntries, 'Yearly_Discount_Report')}
                        className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 text-emerald-700 font-bold text-xs flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export Yearly Report</span>
                      </button>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs whitespace-nowrap">
                        <thead className="bg-slate-50 dark:bg-slate-950 text-slate-400 font-mono text-[10px] uppercase border-y border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="py-3 px-3">Year</th>
                            <th className="py-3 px-3 text-center">Events Conducted</th>
                            <th className="py-3 px-3 text-center">Participating Members</th>
                            <th className="py-3 px-3 text-center">Products Distributed</th>
                            <th className="py-3 px-3 text-right">Original Value</th>
                            <th className="py-3 px-3 text-right">Total Discount Given</th>
                            <th className="py-3 px-3 text-right">Discounted Purchase Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {Array.from(new Set(discountLedgerEntries.map(e => new Date(e.allocationDate).getFullYear()))).sort().reverse().map(yr => {
                            const yEntries = discountLedgerEntries.filter(e => new Date(e.allocationDate).getFullYear() === yr);
                            const evCount = new Set(yEntries.map(e => e.eventId)).size;
                            const memCount = new Set(yEntries.map(e => e.memberId)).size;
                            const qty = yEntries.reduce((a, c) => a + c.allocatedQty, 0);
                            const orig = yEntries.reduce((a, c) => a + c.totalOriginalValue, 0);
                            const disc = yEntries.reduce((a, c) => a + c.totalDiscountGiven, 0);
                            const net = yEntries.reduce((a, c) => a + c.totalDiscountedValue, 0);

                            return (
                              <tr key={yr} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                                <td className="py-3 px-3 font-bold text-slate-900 dark:text-white font-mono text-sm">{yr}</td>
                                <td className="py-3 px-3 text-center font-mono">{evCount} Events</td>
                                <td className="py-3 px-3 text-center font-bold text-amber-600 font-mono">{memCount} Members</td>
                                <td className="py-3 px-3 text-center font-mono">{qty} Units</td>
                                <td className="py-3 px-3 text-right font-mono">₹{orig.toLocaleString('en-IN')}</td>
                                <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600">₹{disc.toLocaleString('en-IN')}</td>
                                <td className="py-3 px-3 text-right font-mono font-bold">₹{net.toLocaleString('en-IN')}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Member-Wise Yearly Discount Ranking */}
                  <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-4">
                    <h4 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono">
                      Member-Wise Yearly Discount Ranking (Top Beneficiaries)
                    </h4>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs whitespace-nowrap">
                        <thead className="bg-slate-50 dark:bg-slate-950 text-slate-400 font-mono text-[10px] uppercase border-y border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="py-3 px-3">Rank</th>
                            <th className="py-3 px-3">Member Name & Email</th>
                            <th className="py-3 px-3 text-center">Events Attended</th>
                            <th className="py-3 px-3 text-center">Products Received</th>
                            <th className="py-3 px-3 text-right">Total Discount Received</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {(() => {
                            const memberMap = new Map<string, { name: string; email: string; events: Set<string>; qty: number; disc: number }>();
                            discountLedgerEntries.forEach(e => {
                              const curr = memberMap.get(e.memberId) || { name: e.memberName, email: e.memberEmail, events: new Set(), qty: 0, disc: 0 };
                              curr.events.add(e.eventId);
                              curr.qty += e.allocatedQty;
                              curr.disc += e.totalDiscountGiven;
                              memberMap.set(e.memberId, curr);
                            });

                            const ranked = Array.from(memberMap.values()).sort((a, b) => b.disc - a.disc);

                            return ranked.map((m, idx) => (
                              <tr key={m.email} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                                <td className="py-3 px-3 font-bold font-mono text-amber-600">#{idx + 1}</td>
                                <td className="py-3 px-3">
                                  <span className="font-bold text-slate-900 dark:text-white block">{m.name}</span>
                                  <span className="text-[10px] text-slate-400 font-mono">{m.email}</span>
                                </td>
                                <td className="py-3 px-3 text-center font-mono">{m.events.size} Events</td>
                                <td className="py-3 px-3 text-center font-mono font-bold">{m.qty} Units</td>
                                <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600">₹{m.disc.toLocaleString('en-IN')}</td>
                              </tr>
                            ));
                          })()}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        )
      )}

      {/* 5. Customer Printable Receipt Modal */}
      {receiptModalOpen && lastReceipt && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 max-w-sm w-full space-y-4 shadow-xl text-xs font-mono relative">
            <button
              onClick={() => setReceiptModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Simulated Receipt Slip header */}
            <div className="text-center space-y-1">
              <span className="text-slate-900 dark:text-white font-bold block text-sm">ISKCON TEMPLE RETAIL</span>
              <span className="text-[10px] text-slate-500 block">Hare Krishna Hill, Rajajinagar, Bangalore</span>
              <span className="text-[10px] text-slate-500 block uppercase font-bold text-amber-600">
                {selectedEvent?.name || 'Sales Event'}
              </span>
              <div className="border-b border-dashed border-slate-200 dark:border-slate-800 my-2" />
            </div>

            {/* Receipt Info details */}
            <div className="space-y-1 text-[10px] text-slate-500">
              <div className="flex justify-between">
                <span>Receipt Code:</span>
                <span className="font-bold text-slate-900 dark:text-slate-200">{lastReceipt.orderNumber}</span>
              </div>
              <div className="flex justify-between">
                <span>Date & Time:</span>
                <span>{new Date(lastReceipt.timestamp).toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span>Cashier Staff:</span>
                <span>{lastReceipt.cashierName}</span>
              </div>
              <div className="flex justify-between">
                <span>Stall Spot:</span>
                <span>{selectedEvent?.stallLocation || 'Main Stall Area'}</span>
              </div>
            </div>

            <div className="border-b border-dashed border-slate-200 dark:border-slate-800 my-2" />

            {/* Item Table */}
            <div className="space-y-2">
              <div className="flex justify-between text-[10px] text-slate-400 font-bold">
                <span>Item Name</span>
                <span>Qty x Price</span>
                <span>Total</span>
              </div>

              <div className="space-y-1.5 text-[10px]">
                {lastReceipt.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between text-slate-800 dark:text-slate-300">
                    <div className="max-w-[140px]">
                      <p className="font-bold truncate">{item.name}</p>
                      {item.discountPercent > 0 && (
                        <p className="text-[8px] text-[#B45309] font-mono font-semibold">({item.discountPercent}% OFF Event Promo)</p>
                      )}
                    </div>
                    <span>
                      {item.quantity} x {item.price}
                    </span>
                    <span className="font-bold">₹{item.total.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-b border-dashed border-slate-200 dark:border-slate-800 my-2" />

            {/* Calculation details */}
            <div className="space-y-1 text-[10px]">
              <div className="flex justify-between">
                <span className="text-slate-500">Subtotal:</span>
                <span className="font-mono">₹{lastReceipt.subtotal.toFixed(2)}</span>
              </div>
              {lastReceipt.discountAmount > 0 && (
                <div className="flex justify-between text-[#B45309]">
                  <span>Discount Off:</span>
                  <span>-₹{lastReceipt.discountAmount.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Estimated CGST + SGST:</span>
                <span className="font-mono">₹{lastReceipt.taxAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-xs font-bold text-slate-900 dark:text-white pt-1">
                <span>GRAND TOTAL:</span>
                <span className="font-mono">₹{lastReceipt.total.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-[9px] text-slate-400 font-bold uppercase pt-1">
                <span>Settled Payment via:</span>
                <span>{lastReceipt.paymentMethod}</span>
              </div>
            </div>

            <div className="border-b border-dashed border-slate-200 dark:border-slate-800 my-2" />

            <div className="text-center space-y-1 pt-1">
              <p className="text-[9px] text-slate-400">THANK YOU FOR SUPPORTING BOOK DISTRIBUTION</p>
              <p className="text-[10px] font-bold text-slate-700 dark:text-slate-300">Hare Krishna! 🙏</p>
            </div>

            {/* Modal Actions */}
            <div className="pt-3 flex gap-2">
              <button
                onClick={() => window.print()}
                className="flex-1 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-bold text-[10px] flex items-center justify-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>PRINT SLIP</span>
              </button>
              <button
                onClick={() => setReceiptModalOpen(false)}
                className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-[10px]"
              >
                CLOSE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Email Manifest Preview & Notification Modal */}
      {emailManifestModalOpen && selectedStallForEmail && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 max-w-lg w-full space-y-4 shadow-xl text-xs relative">
            <button
              onClick={() => setEmailManifestModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="w-8 h-8 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center">
                <Bookmark className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white font-display">Stall Inventory Manifest Notification</h3>
                <p className="text-[10px] text-slate-400 font-mono">Automated Email Dispatch to Stall Manager</p>
              </div>
            </div>

            <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 font-mono text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-400">To:</span>
                <span className="font-bold text-slate-900 dark:text-white">{selectedStallForEmail.managerEmail}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Manager Name:</span>
                <span className="font-bold text-slate-900 dark:text-white">{selectedStallForEmail.managerName} ({selectedStallForEmail.managerContact})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Stall & Spot:</span>
                <span className="font-bold text-amber-600">{selectedStallForEmail.stallName} — {selectedStallForEmail.locationSpot || 'Temple Ground'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Subject:</span>
                <span className="font-bold text-slate-900 dark:text-white">Inventory Allocation Manifest — {selectedEvent?.name}</span>
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-[10px] font-mono font-bold text-slate-400 uppercase block">Assigned Inventory Items Manifest</span>
              <div className="max-h-[160px] overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl p-2 space-y-1.5">
                {allocations
                  .filter(a => a.eventId === selectedEvent?.id && (a.stallId === selectedStallForEmail.id || !a.stallId || a.stallName === selectedStallForEmail.stallName))
                  .length === 0 ? (
                    <p className="text-center text-slate-400 py-4 text-[11px]">No items allocated to this stall yet.</p>
                  ) : (
                    allocations
                      .filter(a => a.eventId === selectedEvent?.id && (a.stallId === selectedStallForEmail.id || !a.stallId || a.stallName === selectedStallForEmail.stallName))
                      .map(a => (
                        <div key={a.id} className="flex justify-between items-center text-[11px] p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800">
                          <div>
                            <span className="font-bold text-slate-900 dark:text-white">{a.productName}</span>
                            <span className="text-[9px] text-slate-400 block font-mono">SKU: {a.sku}</span>
                          </div>
                          <span className="font-mono font-bold text-emerald-600">{a.allocatedQty} units @ ₹{a.price}</span>
                        </div>
                      ))
                  )}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-[10px] text-amber-800 dark:text-amber-200 space-y-1">
              <p className="font-bold">Access Control & POS Restriction Notice:</p>
              <p>This manager can log into the ISKCON Retail POS terminal using their email address (`{selectedStallForEmail.managerEmail}`) and will be automatically restricted to process sales and view inventory exclusively for this assigned stall.</p>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setEmailManifestModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 font-bold text-xs"
              >
                CLOSE
              </button>
              <button
                onClick={() => {
                  setEmailManifestModalOpen(false);
                  quickNotification('Email Dispatched Successfully', `Inventory manifest email successfully dispatched to ${selectedStallForEmail.managerEmail} (${selectedStallForEmail.stallName}).`, 'success');
                }}
                className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-md"
              >
                <Check className="w-4 h-4" />
                <span>DISPATCH EMAIL MANIFEST</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export loading modal */}
      {isExporting && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 max-w-xs w-full text-center space-y-3 shadow-xl">
            <RefreshCw className="w-8 h-8 text-amber-500 animate-spin mx-auto" />
            <p className="font-bold text-xs text-slate-900 dark:text-white font-mono uppercase tracking-widest">
              GENERATING {exportType?.toUpperCase()} REPORT...
            </p>
            <p className="text-[10px] text-slate-400">
              Please wait while the system compiles the transaction ledgers and reconciles allocated stock.
            </p>
          </div>
        </div>
      )}

      {/* Add New Stall Modal (Post-Event Stall Addition) */}
      {addStallModalOpen && selectedEvent && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 max-w-md w-full space-y-4 shadow-xl text-xs relative">
            <button
              onClick={() => setAddStallModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white font-display text-sm">Add New Stall to Event</h3>
                <p className="text-[10px] text-slate-400 font-mono">Event: {selectedEvent.name}</p>
              </div>
            </div>

            <form onSubmit={handleAddStallToEvent} className="space-y-3">
              <div>
                <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">Stall Name</label>
                <input
                  type="text"
                  required
                  value={newStallForm.stallName}
                  onChange={e => setNewStallForm({ ...newStallForm, stallName: e.target.value })}
                  placeholder="e.g. Pavilion C (Sweets & Prasadam)"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">Manager Full Name</label>
                  <input
                    type="text"
                    required
                    value={newStallForm.managerName}
                    onChange={e => setNewStallForm({ ...newStallForm, managerName: e.target.value })}
                    placeholder="e.g. Govinda Das"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">Contact Number</label>
                  <input
                    type="text"
                    required
                    value={newStallForm.managerContact}
                    onChange={e => setNewStallForm({ ...newStallForm, managerContact: e.target.value })}
                    placeholder="e.g. +91 94480 12345"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">Manager Email (Staff Auth)</label>
                <select
                  required
                  value={newStallForm.managerEmail}
                  onChange={e => {
                    const email = e.target.value;
                    const matched = users.find(u => u.email && u.email.toLowerCase() === email.toLowerCase());
                    setNewStallForm(prev => ({
                      ...prev,
                      managerEmail: email,
                      managerName: matched ? matched.name : prev.managerName,
                      managerContact: matched && (matched as any).phone ? (matched as any).phone : prev.managerContact
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs font-mono"
                >
                  <option value="">-- Select Staff Manager --</option>
                  {users.map(u => (
                    <option key={u.id} value={u.email}>
                      {u.name} ({u.email}) — {u.role}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-mono font-bold text-slate-400 uppercase block mb-1">Stall Location / Spot</label>
                <input
                  type="text"
                  required
                  value={newStallForm.locationSpot}
                  onChange={e => setNewStallForm({ ...newStallForm, locationSpot: e.target.value })}
                  placeholder="e.g. Temple Courtyard North Wing"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setAddStallModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 font-bold text-xs cursor-pointer"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>ADD NEW STALL</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Event Confirmation Modal */}
      {eventToDelete && (
        <div 
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setEventToDelete(null)}
        >
          <div 
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900 dark:text-white font-display">
                  Move Event to Recycle Bin?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Are you sure you want to delete <span className="font-semibold text-slate-800 dark:text-slate-200">"{eventToDelete.name}"</span>?
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800/80 text-xs space-y-1.5 font-mono">
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Event Type:</span>
                <span className="font-bold text-amber-600 uppercase">{(eventToDelete.type || 'Stall').replace('_', ' ')}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Manager:</span>
                <span className="font-medium text-slate-700 dark:text-slate-300">{eventToDelete.managerName || 'TBD'}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Location:</span>
                <span className="font-medium text-slate-700 dark:text-slate-300 truncate max-w-[200px]">{eventToDelete.stallLocation || 'Main Stall'}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Total Sales:</span>
                <span className="font-bold text-emerald-600">₹{(eventToDelete.currentRevenue || 0).toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/50 dark:border-amber-900/50 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Allocated items and historical orders are preserved safely. You can restore this event anytime from the <span className="font-bold">Recycle Bin</span>.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEventToDelete(null)}
                className="px-4 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const targetId = eventToDelete.id;
                  setEventToDelete(null);
                  await deleteEvent(targetId);
                }}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Move to Recycle Bin</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Simple X component fallback for simple inline dismiss button
const X: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);
