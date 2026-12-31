'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useERP } from '../../context/ERPContext';
import {
  Branch,
  BranchTransfer,
  BranchTransferStatus,
  WarehouseZone,
} from '../../types';
import { isSuperAdmin } from '../../lib/authUtils';
import {
  ArrowLeftRight,
  ArrowRight,
  Plus,
  Search,
  Filter,
  RefreshCw,
  Eye,
  CheckCircle2,
  XCircle,
  Truck,
  PackageCheck,
  Clock,
  AlertTriangle,
  Ban,
  X,
  Trash2,
  Lock,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Package,
  Layers,
  History,
  FileText,
} from 'lucide-react';

interface SourceBatchOption {
  batchId: string;
  batchNo: string;
  productId: string;
  sku: string;
  productName: string;
  category: string;
  unit: string;
  availableQty: number;
  costPrice: number;
  sellingPrice: number;
  warehouseZone: string;
  receivedDate: string;
  grnNumber?: string;
  edition?: string;
}

interface DraftTransferLine {
  key: string;
  sku: string;
  sourceBatchId: string;
  transferQty: number;
  remarks: string;
}

const ALL_STATUSES: BranchTransferStatus[] = [
  'Pending',
  'Approved',
  'Dispatched',
  'Partially Received',
  'Received',
  'Rejected',
  'Cancelled',
];

function expandBranchIdsClient(branchId?: string | null): string[] {
  const raw = (branchId || '').trim();
  if (!raw || raw === 'all-branches') return [];
  const lower = raw.toLowerCase();
  if (lower === 'branch-bangalore' || lower === 'blr-05' || lower === 'blr-sk-05') {
    return ['branch-bangalore', 'blr-05', 'blr-sk-05'];
  }
  if (lower === 'branch-mangalore' || lower === 'ixe-06' || lower === 'ixe-jm-06') {
    return ['branch-mangalore', 'ixe-06', 'ixe-jm-06'];
  }
  return [lower];
}

function getStatusBadgeClass(status: BranchTransferStatus): string {
  switch (status) {
    case 'Pending':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';
    case 'Approved':
      return 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800';
    case 'Dispatched':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800';
    case 'Partially Received':
      return 'bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800';
    case 'Received':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
    case 'Rejected':
      return 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800';
    case 'Cancelled':
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

function formatDateTimeDisplay(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const BranchTransferPage: React.FC = () => {
  const {
    user,
    branches,
    currentBranch,
    userAccessibleBranches,
    getAuthHeaders,
    quickNotification,
    refreshProducts,
    refreshBatches,
    refreshAuditData,
    settings,
  } = useERP();

  const currency = settings?.currencySymbol || '₹';
  const isUserSuper = isSuperAdmin(user);

  const activeBranches = useMemo(() => {
    return (branches || []).filter(b => b.id && b.id !== 'all-branches' && b.status !== 'inactive');
  }, [branches]);

  const userAssignedBranches = useMemo(() => {
    const list = typeof userAccessibleBranches === 'function' ? userAccessibleBranches(user) : [];
    return list.filter(b => b.id && b.id !== 'all-branches');
  }, [userAccessibleBranches, user]);

  const userAssignedAliasSet = useMemo(() => {
    const set = new Set<string>();
    for (const b of userAssignedBranches) {
      expandBranchIdsClient(b.id).forEach(a => set.add(a));
      if (b.code) set.add(b.code.trim().toLowerCase());
    }
    if (user?.branchId) {
      expandBranchIdsClient(user.branchId).forEach(a => set.add(a));
    }
    return set;
  }, [userAssignedBranches, user?.branchId]);

  const userMatchesBranch = useCallback(
    (branchId?: string | null) => {
      if (isUserSuper) return true;
      if (!branchId) return false;
      return expandBranchIdsClient(branchId).some(a => userAssignedAliasSet.has(a));
    },
    [isUserSuper, userAssignedAliasSet]
  );

  // Table & filter state
  const [transfers, setTransfers] = useState<BranchTransfer[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(15);
  const [summaryCounts, setSummaryCounts] = useState<Record<string, number>>({
    total: 0,
    Pending: 0,
    Approved: 0,
    Dispatched: 0,
    'Partially Received': 0,
    Received: 0,
    Rejected: 0,
    Cancelled: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [destinationFilter, setDestinationFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Create Transfer Modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [nextTransferNumber, setNextTransferNumber] = useState('TRF-001');
  const [sourceBranchId, setSourceBranchId] = useState('');
  const [destinationBranchId, setDestinationBranchId] = useState('');
  const [transferDate, setTransferDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [remarks, setRemarks] = useState('');
  const [sourceBatches, setSourceBatches] = useState<SourceBatchOption[]>([]);
  const [isLoadingBatches, setIsLoadingBatches] = useState(false);
  const [draftLines, setDraftLines] = useState<DraftTransferLine[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmittingCreate, setIsSubmittingCreate] = useState(false);

  // Details & Workflow Modal state
  const [selectedTransfer, setSelectedTransfer] = useState<BranchTransfer | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Reject / Cancel inline reason
  const [isRejectBoxOpen, setIsRejectBoxOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');

  // Receive Confirmation inputs
  const [receiveInputs, setReceiveInputs] = useState<Record<string, number>>({});
  const [receiveNotes, setReceiveNotes] = useState('');
  const [destinationZones, setDestinationZones] = useState<WarehouseZone[]>([]);
  const [selectedDestZone, setSelectedDestZone] = useState('');

  const fetchTransfers = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(limit));
      if (currentBranch?.id && currentBranch.id !== 'all-branches') {
        params.set('branchId', currentBranch.id);
      }
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (sourceFilter !== 'all') params.set('sourceBranchId', sourceFilter);
      if (destinationFilter !== 'all') params.set('destinationBranchId', destinationFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await fetch(`/api/branch-transfers?${params.toString()}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setLoadError(data?.error || 'Could not load branch transfers.');
        return;
      }
      setTransfers(data.transfers || []);
      setTotalCount(Number(data.totalCount || 0));
      setTotalPages(Math.max(1, Number(data.totalPages || 1)));
      if (data.summaryCounts) setSummaryCounts(data.summaryCounts);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to communicate with server.');
    } finally {
      setIsLoading(false);
    }
  }, [
    page,
    limit,
    currentBranch?.id,
    searchQuery,
    statusFilter,
    sourceFilter,
    destinationFilter,
    dateFrom,
    dateTo,
    getAuthHeaders,
  ]);

  useEffect(() => {
    fetchTransfers();
  }, [fetchTransfers]);

  const loadSourceBatches = useCallback(
    async (branchId: string) => {
      if (!branchId || branchId === 'all-branches') {
        setSourceBatches([]);
        return;
      }
      setIsLoadingBatches(true);
      try {
        const res = await fetch(
          `/api/branch-transfers?action=source-batches&branchId=${encodeURIComponent(branchId)}`,
          {
            credentials: 'include',
            headers: getAuthHeaders(),
            cache: 'no-store',
          }
        );
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
          setSourceBatches(data.batches || []);
        } else {
          setSourceBatches([]);
          setFormError(data?.error || 'Could not load available source branch stock.');
        }
      } catch (err: any) {
        setSourceBatches([]);
        setFormError(err?.message || 'Network error while fetching source branch stock.');
      } finally {
        setIsLoadingBatches(false);
      }
    },
    [getAuthHeaders]
  );

  const openCreateModal = async () => {
    setFormError(null);
    setRemarks('');
    setTransferDate(new Date().toISOString().slice(0, 10));

    const defaultSource = isUserSuper
      ? currentBranch?.id && currentBranch.id !== 'all-branches'
        ? currentBranch.id
        : activeBranches[0]?.id || ''
      : userAssignedBranches[0]?.id ||
        (currentBranch?.id && currentBranch.id !== 'all-branches' ? currentBranch.id : '') ||
        '';

    const defaultDest = activeBranches.find(b => b.id !== defaultSource)?.id || '';

    setSourceBranchId(defaultSource);
    setDestinationBranchId(defaultDest);
    setDraftLines([
      {
        key: `line-${Date.now()}`,
        sku: '',
        sourceBatchId: '',
        transferQty: 1,
        remarks: '',
      },
    ]);
    setIsCreateOpen(true);

    try {
      const res = await fetch('/api/branch-transfers?action=next-number', {
        credentials: 'include',
        headers: getAuthHeaders(),
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.transferNumber) {
        setNextTransferNumber(data.transferNumber);
      }
    } catch {
      // keep fallback preview
    }

    if (defaultSource) {
      await loadSourceBatches(defaultSource);
    }
  };

  const handleSourceBranchChange = async (newSourceId: string) => {
    if (!isUserSuper) return;
    setFormError(null);
    setSourceBranchId(newSourceId);
    if (destinationBranchId === newSourceId) {
      const nextDest = activeBranches.find(b => b.id !== newSourceId)?.id || '';
      setDestinationBranchId(nextDest);
    }
    setDraftLines([
      {
        key: `line-${Date.now()}`,
        sku: '',
        sourceBatchId: '',
        transferQty: 1,
        remarks: '',
      },
    ]);
    await loadSourceBatches(newSourceId);
  };

  // Group available batches by SKU for product dropdown
  const sourceProductsSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        sku: string;
        productName: string;
        category: string;
        unit: string;
        totalAvailable: number;
        batches: SourceBatchOption[];
      }
    >();
    for (const b of sourceBatches) {
      const existing = map.get(b.sku);
      if (existing) {
        existing.totalAvailable += b.availableQty;
        existing.batches.push(b);
      } else {
        map.set(b.sku, {
          sku: b.sku,
          productName: b.productName,
          category: b.category,
          unit: b.unit,
          totalAvailable: b.availableQty,
          batches: [b],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.productName.localeCompare(b.productName));
  }, [sourceBatches]);

  const batchByIdMap = useMemo(() => {
    const map = new Map<string, SourceBatchOption>();
    for (const b of sourceBatches) {
      map.set(b.batchId, b);
    }
    return map;
  }, [sourceBatches]);

  const usedBatchIdsInOtherLines = useCallback(
    (currentKey: string) => {
      const set = new Set<string>();
      for (const l of draftLines) {
        if (l.key !== currentKey && l.sourceBatchId) {
          set.add(l.sourceBatchId);
        }
      }
      return set;
    },
    [draftLines]
  );

  const handleLineProductSelect = (lineKey: string, sku: string) => {
    setFormError(null);
    const otherUsed = usedBatchIdsInOtherLines(lineKey);
    const prod = sourceProductsSummary.find(p => p.sku === sku);
    const firstAvailableBatch = prod?.batches.find(b => !otherUsed.has(b.batchId)) || prod?.batches[0];
    setDraftLines(prev =>
      prev.map(l =>
        l.key === lineKey
          ? {
              ...l,
              sku,
              sourceBatchId: firstAvailableBatch && !otherUsed.has(firstAvailableBatch.batchId) ? firstAvailableBatch.batchId : '',
              transferQty: 1,
            }
          : l
      )
    );
  };

  const handleLineBatchSelect = (lineKey: string, sourceBatchId: string) => {
    setFormError(null);
    const batch = batchByIdMap.get(sourceBatchId);
    setDraftLines(prev =>
      prev.map(l => {
        if (l.key !== lineKey) return l;
        const maxQty = batch ? batch.availableQty : l.transferQty;
        return {
          ...l,
          sourceBatchId,
          transferQty: Math.max(1, Math.min(l.transferQty || 1, maxQty)),
        };
      })
    );
  };

  const addDraftLine = () => {
    setDraftLines(prev => [
      ...prev,
      {
        key: `line-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        sku: '',
        sourceBatchId: '',
        transferQty: 1,
        remarks: '',
      },
    ]);
  };

  const removeDraftLine = (lineKey: string) => {
    setDraftLines(prev => (prev.length > 1 ? prev.filter(l => l.key !== lineKey) : prev));
  };

  const draftTotals = useMemo(() => {
    let totalUnits = 0;
    let totalCost = 0;
    let totalSelling = 0;
    let validLines = 0;
    let hasValidationError = false;

    for (const line of draftLines) {
      const batch = line.sourceBatchId ? batchByIdMap.get(line.sourceBatchId) : undefined;
      const qty = Math.floor(Number(line.transferQty || 0));
      if (!batch || qty < 1 || qty > batch.availableQty) {
        hasValidationError = true;
      }
      if (batch && qty > 0) {
        validLines++;
        totalUnits += qty;
        totalCost += qty * batch.costPrice;
        totalSelling += qty * batch.sellingPrice;
      }
    }

    return { totalUnits, totalCost, totalSelling, validLines, hasValidationError };
  }, [draftLines, batchByIdMap]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingCreate) return;
    setFormError(null);

    if (!sourceBranchId) {
      setFormError('Source branch is required.');
      return;
    }
    if (!destinationBranchId) {
      setFormError('Destination branch is required.');
      return;
    }
    if (sourceBranchId === destinationBranchId) {
      setFormError('Source and destination branches must be different.');
      return;
    }
    if (draftLines.length === 0) {
      setFormError('Add at least one product to transfer.');
      return;
    }

    const seenBatches = new Set<string>();
    for (let i = 0; i < draftLines.length; i++) {
      const line = draftLines[i];
      const batch = line.sourceBatchId ? batchByIdMap.get(line.sourceBatchId) : undefined;
      if (!line.sku || !batch) {
        setFormError(`Row #${i + 1}: Please select a product and batch.`);
        return;
      }
      if (seenBatches.has(batch.batchId)) {
        setFormError(`Row #${i + 1}: Batch ${batch.batchNo} is already selected on another row.`);
        return;
      }
      seenBatches.add(batch.batchId);

      const qty = Math.floor(Number(line.transferQty || 0));
      if (!Number.isFinite(qty) || qty < 1) {
        setFormError(`Row #${i + 1}: Transfer quantity must be at least 1.`);
        return;
      }
      if (qty > batch.availableQty) {
        setFormError(
          `Row #${i + 1}: Requested quantity (${qty}) exceeds available stock (${batch.availableQty}) for ${batch.productName} [${batch.batchNo}].`
        );
        return;
      }
    }

    setIsSubmittingCreate(true);
    try {
      const res = await fetch('/api/branch-transfers', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          sourceBranchId,
          destinationBranchId,
          transferDate,
          remarks: remarks.trim() || undefined,
          items: draftLines.map(l => ({
            sourceBatchId: l.sourceBatchId,
            transferQty: Math.floor(Number(l.transferQty)),
            remarks: l.remarks.trim() || undefined,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.transfer) {
        setFormError(data?.error || 'Failed to submit transfer request.');
        return;
      }

      setIsCreateOpen(false);
      quickNotification(
        'Transfer Request Created',
        `Transfer ${data.transfer.transferNumber} submitted (${data.transfer.sourceBranchName} -> ${data.transfer.destinationBranchName}) with status Pending.`,
        'success'
      );
      await Promise.all([fetchTransfers(), refreshAuditData()]);
    } catch (err: any) {
      setFormError(err?.message || 'Network error while creating branch transfer.');
    } finally {
      setIsSubmittingCreate(false);
    }
  };

  const openTransferDetail = async (transfer: BranchTransfer) => {
    setSelectedTransfer(transfer);
    setActionError(null);
    setIsRejectBoxOpen(false);
    setRejectionReason('');
    setReceiveNotes('');

    const initReceive: Record<string, number> = {};
    for (const item of transfer.items || []) {
      initReceive[item.id] = Math.max(0, Number(item.dispatchedQty) - Number(item.receivedQty));
    }
    setReceiveInputs(initReceive);

    setIsLoadingDetail(true);
    try {
      const [detailRes, zonesRes] = await Promise.all([
        fetch(`/api/branch-transfers?id=${encodeURIComponent(transfer.id)}`, {
          credentials: 'include',
          headers: getAuthHeaders(),
          cache: 'no-store',
        }),
        fetch(`/api/zones?branchId=${encodeURIComponent(transfer.destinationBranchId)}`, {
          credentials: 'include',
          headers: getAuthHeaders(),
          cache: 'no-store',
        }),
      ]);

      const detailData = await detailRes.json().catch(() => ({}));
      if (detailRes.ok && detailData.success && detailData.transfer) {
        setSelectedTransfer(detailData.transfer);
        const freshInit: Record<string, number> = {};
        for (const item of detailData.transfer.items || []) {
          freshInit[item.id] = Math.max(0, Number(item.dispatchedQty) - Number(item.receivedQty));
        }
        setReceiveInputs(freshInit);
      }

      const zonesData = await zonesRes.json().catch(() => ({}));
      if (zonesRes.ok && zonesData.success && Array.isArray(zonesData.zones)) {
        const destZones = zonesData.zones as WarehouseZone[];
        setDestinationZones(destZones);
        setSelectedDestZone(destZones[0]?.code || '');
      } else {
        setDestinationZones([]);
        setSelectedDestZone('');
      }
    } catch {
      // keep initial row snapshot if detail fetch fails
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const executeTransferAction = async (
    action: 'approve' | 'reject' | 'dispatch' | 'receive' | 'cancel'
  ) => {
    if (!selectedTransfer || actionLoading) return;
    setActionError(null);

    if (action === 'reject' && !rejectionReason.trim()) {
      setActionError('Please enter a reason for rejecting this transfer.');
      return;
    }

    let receivedItemsPayload: Array<{ itemId: string; receiveQty: number; destinationZone?: string }> | undefined;
    if (action === 'receive') {
      receivedItemsPayload = (selectedTransfer.items || []).map(item => ({
        itemId: item.id,
        receiveQty: Math.max(0, Math.floor(Number(receiveInputs[item.id] ?? 0))),
        destinationZone: selectedDestZone || undefined,
      }));
      const totalNow = receivedItemsPayload.reduce((s, r) => s + r.receiveQty, 0);
      if (totalNow <= 0) {
        setActionError('Enter a received quantity greater than 0 for at least one product.');
        return;
      }
    }

    setActionLoading(action);
    try {
      const res = await fetch('/api/branch-transfers', {
        method: 'PATCH',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          id: selectedTransfer.id,
          action,
          reason: action === 'reject' ? rejectionReason.trim() : undefined,
          notes: action === 'receive' ? receiveNotes.trim() || undefined : undefined,
          destinationZone: action === 'receive' && selectedDestZone ? selectedDestZone : undefined,
          receivedItems: receivedItemsPayload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.transfer) {
        setActionError(data?.error || `Could not complete "${action}" action.`);
        return;
      }

      const updated: BranchTransfer = data.transfer;
      setSelectedTransfer(updated);
      setIsRejectBoxOpen(false);
      setRejectionReason('');
      setReceiveNotes('');

      const nextReceive: Record<string, number> = {};
      for (const item of updated.items || []) {
        nextReceive[item.id] = Math.max(0, Number(item.dispatchedQty) - Number(item.receivedQty));
      }
      setReceiveInputs(nextReceive);

      quickNotification(
        `Transfer ${updated.status}`,
        `${updated.transferNumber} is now ${updated.status}.`,
        updated.status === 'Rejected' || updated.status === 'Cancelled' ? 'warning' : 'success'
      );

      await Promise.all([
        fetchTransfers(),
        refreshProducts(),
        refreshBatches(),
        refreshAuditData(),
      ]);
    } catch (err: any) {
      setActionError(err?.message || 'Network error while updating transfer.');
    } finally {
      setActionLoading(null);
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setSourceFilter('all');
    setDestinationFilter('all');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    statusFilter !== 'all' ||
    sourceFilter !== 'all' ||
    destinationFilter !== 'all' ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const canApproveOrDispatchSelected = selectedTransfer
    ? isUserSuper || userMatchesBranch(selectedTransfer.sourceBranchId)
    : false;
  const canReceiveSelected = selectedTransfer
    ? isUserSuper || userMatchesBranch(selectedTransfer.destinationBranchId)
    : false;

  const startIndex = totalCount === 0 ? 0 : (page - 1) * limit + 1;
  const endIndex = Math.min(page * limit, totalCount);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-[#D97706] dark:text-amber-400 flex items-center justify-center shrink-0 border border-amber-200 dark:border-amber-800/70">
            <ArrowLeftRight className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Branch Product Transfer
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
              INTER-BRANCH DISPATCH • BATCH TRACKING • RECEIVING CONFIRMATION
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={fetchTransfers}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E8E2D9] dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-[#FAF8F5] dark:hover:bg-slate-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Branch Transfer</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => {
            setStatusFilter(statusFilter === 'Pending' ? 'all' : 'Pending');
            setPage(1);
          }}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'Pending'
              ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700'
              : 'bg-white dark:bg-slate-900 border-[#E8E2D9] dark:border-slate-800 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Pending Approval</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {summaryCounts.Pending || 0}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter(statusFilter === 'Approved' ? 'all' : 'Approved');
            setPage(1);
          }}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'Approved'
              ? 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-300 dark:border-sky-700'
              : 'bg-white dark:bg-slate-900 border-[#E8E2D9] dark:border-slate-800 hover:border-sky-300'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Ready to Dispatch</span>
            <CheckCircle2 className="w-4 h-4 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {summaryCounts.Approved || 0}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter(statusFilter === 'Dispatched' ? 'all' : 'Dispatched');
            setPage(1);
          }}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'Dispatched' || statusFilter === 'Partially Received'
              ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-300 dark:border-indigo-700'
              : 'bg-white dark:bg-slate-900 border-[#E8E2D9] dark:border-slate-800 hover:border-indigo-300'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">In Transit</span>
            <Truck className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {(summaryCounts.Dispatched || 0) + (summaryCounts['Partially Received'] || 0)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter(statusFilter === 'Received' ? 'all' : 'Received');
            setPage(1);
          }}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'Received'
              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700'
              : 'bg-white dark:bg-slate-900 border-[#E8E2D9] dark:border-slate-800 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Completed Receipt</span>
            <PackageCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {summaryCounts.Received || 0}
          </p>
        </button>
      </div>

      {/* Filters & Transfer History Table Card */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-800 shadow-xs overflow-hidden">
        {/* Filter Bar */}
        <div className="p-4 sm:p-5 border-b border-[#E8E2D9] dark:border-slate-800 space-y-3 bg-[#FAF8F5]/60 dark:bg-slate-950/40">
          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search transfer #, product SKU, batch #, staff..."
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-[#D97706]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setPage(1);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:items-center gap-2.5">
              <select
                value={sourceFilter}
                onChange={e => {
                  setSourceFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by source branch"
                className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#D97706]"
              >
                <option value="all">From: All Branches</option>
                {activeBranches.map(b => (
                  <option key={b.id} value={b.id}>
                    From: {b.name}
                  </option>
                ))}
              </select>

              <select
                value={destinationFilter}
                onChange={e => {
                  setDestinationFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by destination branch"
                className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#D97706]"
              >
                <option value="all">To: All Branches</option>
                {activeBranches.map(b => (
                  <option key={b.id} value={b.id}>
                    To: {b.name}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={e => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by transfer status"
                className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#D97706]"
              >
                <option value="all">Status: All</option>
                {ALL_STATUSES.map(st => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              <input
                type="date"
                value={dateFrom}
                onChange={e => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
                title="From Date"
                className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-800 text-xs font-mono text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#D97706]"
              />

              <input
                type="date"
                value={dateTo}
                onChange={e => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                title="To Date"
                className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-800 text-xs font-mono text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#D97706]"
              />

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Table */}
        {loadError ? (
          <div className="p-10 text-center space-y-2">
            <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
            <p className="text-sm font-bold text-slate-900 dark:text-white">Failed to load transfers</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{loadError}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8E2D9] dark:border-slate-800 bg-[#FAF8F5]/70 dark:bg-slate-950/50 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Transfer Number</th>
                  <th className="py-3 px-4">From Branch</th>
                  <th className="py-3 px-4">To Branch</th>
                  <th className="py-3 px-4">Transfer Date</th>
                  <th className="py-3 px-4 text-right">Products</th>
                  <th className="py-3 px-4 text-right">Total Qty</th>
                  <th className="py-3 px-4">Created By</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E2D9]/80 dark:divide-slate-800 text-xs">
                {isLoading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      <div className="w-6 h-6 border-2 border-[#D97706] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                      Loading branch transfers...
                    </td>
                  </tr>
                ) : transfers.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-14 text-center">
                      <ArrowLeftRight className="w-9 h-9 text-slate-300 dark:text-slate-700 mx-auto mb-2.5" />
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                        No inter-branch transfers found
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        {hasActiveFilters
                          ? 'Try clearing your search or filter criteria.'
                          : 'Create a new branch transfer to dispatch batched stock between branches.'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  transfers.map(trf => (
                    <tr
                      key={trf.id}
                      onClick={() => openTransferDetail(trf)}
                      className="hover:bg-[#FAF8F5] dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-4 font-mono font-bold text-[#B45309] dark:text-amber-400 whitespace-nowrap">
                        {trf.transferNumber}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-800 dark:text-slate-200 max-w-[190px] truncate">
                        {trf.sourceBranchName}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-800 dark:text-slate-200 max-w-[190px] truncate">
                        {trf.destinationBranchName}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {trf.transferDate}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-800 dark:text-slate-200">
                        {trf.totalProducts}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {trf.totalQuantity}
                        {trf.totalReceivedQty > 0 && trf.totalReceivedQty < trf.totalDispatchedQty && (
                          <span className="block text-[10px] font-normal text-purple-600 dark:text-purple-400">
                            {trf.totalReceivedQty}/{trf.totalDispatchedQty} rcvd
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {trf.createdByName}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusBadgeClass(
                            trf.status
                          )}`}
                        >
                          {trf.status}
                        </span>
                      </td>
                      <td
                        className="py-3.5 px-4 text-right whitespace-nowrap"
                        onClick={e => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openTransferDetail(trf)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E8E2D9] dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#D97706] text-slate-700 dark:text-slate-200 font-bold text-[11px] transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#D97706]" />
                          <span>Details</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {totalCount > 0 && (
          <div className="px-4 sm:px-5 py-3.5 border-t border-[#E8E2D9] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs bg-[#FAF8F5]/40 dark:bg-slate-950/30">
            <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400 font-mono">
              <span>
                Showing <strong className="text-slate-800 dark:text-slate-200">{startIndex}</strong> to{' '}
                <strong className="text-slate-800 dark:text-slate-200">{endIndex}</strong> of{' '}
                <strong className="text-slate-800 dark:text-slate-200">{totalCount}</strong> transfers
              </span>
              <select
                value={limit}
                onChange={e => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                className="px-2 py-1 rounded-lg border border-[#E8E2D9] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-bold focus:outline-none"
              >
                <option value={10}>10 / page</option>
                <option value={15}>15 / page</option>
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
              </select>
            </div>

            <div className="flex items-center gap-1 font-mono">
              <button
                type="button"
                onClick={() => setPage(1)}
                disabled={page === 1}
                className="p-1.5 rounded-lg border border-[#E8E2D9] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="p-1.5 rounded-lg border border-[#E8E2D9] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 text-slate-700 dark:text-slate-300 font-bold">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="p-1.5 rounded-lg border border-[#E8E2D9] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPage(totalPages)}
                disabled={page >= totalPages}
                className="p-1.5 rounded-lg border border-[#E8E2D9] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* CREATE NEW TRANSFER MODAL                                             */}
      {/* ===================================================================== */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-[#E8E2D9] dark:border-slate-800 bg-[#FAF8F5] dark:bg-slate-950/60 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-[#D97706] flex items-center justify-center border border-amber-200 dark:border-amber-800">
                  <ArrowLeftRight className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Create Inter-Branch Product Transfer
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Requests start in <strong className="text-amber-700 dark:text-amber-400">Pending</strong> status until approved and dispatched.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handleCreateSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
              {formError && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Metadata Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Transfer Number
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={nextTransferNumber}
                    className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-[#E8E2D9] dark:border-slate-700 text-xs font-mono font-bold text-[#B45309] dark:text-amber-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Transfer Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={transferDate}
                    onChange={e => setTransferDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#D97706]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Source Branch *
                  </label>
                  <div className="relative">
                    <select
                      required
                      disabled={!isUserSuper}
                      value={sourceBranchId}
                      onChange={e => handleSourceBranchChange(e.target.value)}
                      className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold focus:outline-none ${
                        !isUserSuper
                          ? 'bg-slate-100 dark:bg-slate-800 border-[#E8E2D9] dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-not-allowed pr-8'
                          : 'bg-white dark:bg-slate-900 border-[#E8E2D9] dark:border-slate-700 text-slate-900 dark:text-white focus:border-[#D97706]'
                      }`}
                    >
                      <option value="">Select source branch...</option>
                      {activeBranches.map(b => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.code})
                        </option>
                      ))}
                    </select>
                    {!isUserSuper && (
                      <Lock className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    )}
                  </div>
                  {!isUserSuper && (
                    <p className="text-[10px] text-slate-400 mt-1">
                      Locked to your assigned operating branch
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Destination Branch *
                  </label>
                  <select
                    required
                    value={destinationBranchId}
                    onChange={e => {
                      setDestinationBranchId(e.target.value);
                      setFormError(null);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#D97706]"
                  >
                    <option value="">Select destination branch...</option>
                    {activeBranches
                      .filter(b => b.id !== sourceBranchId)
                      .map(b => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.code})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Multi-Product Items Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      Products & Batch Allocations
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Only batches with available stock at the selected source branch are listed.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addDraftLine}
                    disabled={isLoadingBatches || sourceBatches.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-[#B45309] dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Product</span>
                  </button>
                </div>

                {isLoadingBatches ? (
                  <div className="p-8 rounded-xl border border-dashed border-[#E8E2D9] dark:border-slate-800 text-center text-xs text-slate-400">
                    Loading available batches from source branch...
                  </div>
                ) : sourceProductsSummary.length === 0 ? (
                  <div className="p-8 rounded-xl border border-dashed border-[#E8E2D9] dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
                    No available inventory batches found at the selected source branch.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {draftLines.map((line, index) => {
                      const prodSummary = sourceProductsSummary.find(p => p.sku === line.sku);
                      const selectedBatch = line.sourceBatchId
                        ? batchByIdMap.get(line.sourceBatchId)
                        : undefined;
                      const otherUsed = usedBatchIdsInOtherLines(line.key);
                      const maxAvail = selectedBatch?.availableQty || 0;
                      const qtyVal = Number(line.transferQty || 0);
                      const isOverStock = Boolean(selectedBatch && qtyVal > maxAvail);
                      const isInvalidQty = Boolean(selectedBatch && (!Number.isFinite(qtyVal) || qtyVal < 1));

                      return (
                        <div
                          key={line.key}
                          className="p-4 rounded-xl border border-[#E8E2D9] dark:border-slate-800 bg-[#FAF8F5]/40 dark:bg-slate-950/40 space-y-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                              LINE #{index + 1}
                            </span>
                            {draftLines.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeDraftLine(line.key)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Remove</span>
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                            {/* Product Picker */}
                            <div className="md:col-span-4">
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                Product *
                              </label>
                              <select
                                required
                                value={line.sku}
                                onChange={e => handleLineProductSelect(line.key, e.target.value)}
                                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#D97706]"
                              >
                                <option value="">Select product...</option>
                                {sourceProductsSummary.map(p => (
                                  <option key={p.sku} value={p.sku}>
                                    {p.productName} ({p.sku}) — Avail: {p.totalAvailable}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* Batch Picker */}
                            <div className="md:col-span-4">
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                Batch Number *
                              </label>
                              <select
                                required
                                disabled={!line.sku}
                                value={line.sourceBatchId}
                                onChange={e => handleLineBatchSelect(line.key, e.target.value)}
                                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-[#D97706] disabled:opacity-50"
                              >
                                <option value="">Select batch...</option>
                                {(prodSummary?.batches || []).map(b => {
                                  const alreadyUsed = otherUsed.has(b.batchId);
                                  return (
                                    <option key={b.batchId} value={b.batchId} disabled={alreadyUsed}>
                                      {b.batchNo} ({b.warehouseZone}) • Avail: {b.availableQty}
                                      {alreadyUsed ? ' [Already added]' : ''}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>

                            {/* Available Qty */}
                            <div className="md:col-span-2">
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                Available
                              </label>
                              <div className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-[#E8E2D9] dark:border-slate-700 text-xs font-mono tabular-nums font-bold text-slate-800 dark:text-slate-200">
                                {selectedBatch ? `${selectedBatch.availableQty} ${selectedBatch.unit}` : '—'}
                              </div>
                            </div>

                            {/* Transfer Qty */}
                            <div className="md:col-span-2">
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                Transfer Qty *
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={maxAvail || undefined}
                                required
                                disabled={!selectedBatch}
                                value={line.transferQty}
                                onChange={e => {
                                  const val = parseInt(e.target.value || '0', 10);
                                  setDraftLines(prev =>
                                    prev.map(l =>
                                      l.key === line.key ? { ...l, transferQty: Number.isNaN(val) ? 0 : val } : l
                                    )
                                  );
                                }}
                                className={`w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border text-xs font-mono tabular-nums font-bold focus:outline-none ${
                                  isOverStock || isInvalidQty
                                    ? 'border-rose-500 text-rose-600 focus:border-rose-600'
                                    : 'border-[#E8E2D9] dark:border-slate-700 text-slate-900 dark:text-white focus:border-[#D97706]'
                                }`}
                              />
                              {isOverStock && (
                                <p className="text-[10px] font-bold text-rose-600 mt-1">
                                  Max available: {maxAvail}
                                </p>
                              )}
                              {isInvalidQty && (
                                <p className="text-[10px] font-bold text-rose-600 mt-1">
                                  Min qty is 1
                                </p>
                              )}
                            </div>
                          </div>

                          {/* Batch Pricing & Zone Read-only Strip */}
                          {selectedBatch && (
                            <div className="pt-2 border-t border-[#E8E2D9]/70 dark:border-slate-800 flex flex-wrap items-center gap-x-6 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                              <span>
                                Batch: <strong className="text-slate-900 dark:text-white">{selectedBatch.batchNo}</strong>
                              </span>
                              <span>
                                Zone: <strong className="text-slate-900 dark:text-white">{selectedBatch.warehouseZone}</strong>
                              </span>
                              <span>
                                Cost Price:{' '}
                                <strong className="text-slate-900 dark:text-white">
                                  {currency}{selectedBatch.costPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                </strong>
                              </span>
                              <span>
                                Selling Price:{' '}
                                <strong className="text-emerald-700 dark:text-emerald-400">
                                  {currency}{selectedBatch.sellingPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                </strong>
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Totals Bar */}
                {draftTotals.validLines > 0 && (
                  <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-4 text-xs font-mono">
                    <div className="flex flex-wrap items-center gap-5">
                      <span>
                        Products: <strong className="text-slate-900 dark:text-white">{draftTotals.validLines}</strong>
                      </span>
                      <span>
                        Total Transfer Qty:{' '}
                        <strong className="text-[#B45309] dark:text-amber-300">{draftTotals.totalUnits}</strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-5">
                      <span>
                        Cost Value:{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {currency}{draftTotals.totalCost.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </strong>
                      </span>
                      <span>
                        Retail Value:{' '}
                        <strong className="text-emerald-700 dark:text-emerald-400">
                          {currency}{draftTotals.totalSelling.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </strong>
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Remarks */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Remarks (Optional)
                </label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={e => setRemarks(e.target.value)}
                  placeholder="Optional dispatch notes, transport vehicle reference, or festival restock reason..."
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#D97706]"
                />
              </div>

              {/* Footer Actions */}
              <div className="pt-3 border-t border-[#E8E2D9] dark:border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#E8E2D9] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    isSubmittingCreate ||
                    draftTotals.validLines === 0 ||
                    draftTotals.hasValidationError ||
                    !sourceBranchId ||
                    !destinationBranchId
                  }
                  className="px-5 py-2 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmittingCreate ? 'Submitting Transfer...' : 'Submit Transfer Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TRANSFER DETAILS & WORKFLOW MODAL                                     */}
      {/* ===================================================================== */}
      {selectedTransfer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-5xl bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-[#E8E2D9] dark:border-slate-800 bg-[#FAF8F5] dark:bg-slate-950/60 flex items-center justify-between shrink-0 gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-[#D97706] flex items-center justify-center border border-amber-200 dark:border-amber-800 shrink-0">
                  <Package className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-base font-bold font-mono text-slate-900 dark:text-white">
                      {selectedTransfer.transferNumber}
                    </h2>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusBadgeClass(
                        selectedTransfer.status
                      )}`}
                    >
                      {selectedTransfer.status}
                    </span>
                    {isLoadingDetail && (
                      <span className="text-[11px] text-slate-400 font-mono">Refreshing...</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5 truncate">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {selectedTransfer.sourceBranchName}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {selectedTransfer.destinationBranchName}
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedTransfer(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {actionError && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{actionError}</span>
                </div>
              )}

              {/* Metadata Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-slate-950/60 border border-[#E8E2D9] dark:border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Transfer Date</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white mt-1 block">
                    {selectedTransfer.transferDate}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-slate-950/60 border border-[#E8E2D9] dark:border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Created By</span>
                  <span className="font-bold text-slate-900 dark:text-white mt-1 block truncate">
                    {selectedTransfer.createdByName}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-slate-950/60 border border-[#E8E2D9] dark:border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Products / Qty</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white mt-1 block">
                    {selectedTransfer.totalProducts} SKUs • {selectedTransfer.totalQuantity} units
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-slate-950/60 border border-[#E8E2D9] dark:border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Received Progress</span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 mt-1 block">
                    {selectedTransfer.totalReceivedQty} / {selectedTransfer.totalDispatchedQty || selectedTransfer.totalQuantity} units
                  </span>
                </div>
              </div>

              {(selectedTransfer.remarks || selectedTransfer.rejectionReason) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {selectedTransfer.remarks && (
                    <div className="p-3.5 rounded-xl border border-[#E8E2D9] dark:border-slate-800 bg-white dark:bg-slate-950/40">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">Remarks</span>
                      <p className="text-slate-700 dark:text-slate-300">{selectedTransfer.remarks}</p>
                    </div>
                  )}
                  {selectedTransfer.rejectionReason && (
                    <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/30">
                      <span className="text-[10px] uppercase font-bold text-rose-600 dark:text-rose-400 block mb-1">
                        Rejection Reason
                      </span>
                      <p className="text-rose-800 dark:text-rose-200 font-medium">{selectedTransfer.rejectionReason}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Approval, Dispatch, and Receiving Summary */}
              {(selectedTransfer.approvedByName ||
                selectedTransfer.dispatchedByName ||
                selectedTransfer.receivedByName ||
                selectedTransfer.rejectedByName ||
                selectedTransfer.cancelledByName) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  {selectedTransfer.approvedByName && (
                    <div className="p-3 rounded-xl border border-sky-200/80 dark:border-sky-900/60 bg-sky-50/40 dark:bg-sky-950/20">
                      <span className="text-[10px] uppercase font-bold text-sky-700 dark:text-sky-400 block">
                        Approved By
                      </span>
                      <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                        {selectedTransfer.approvedByName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {formatDateTimeDisplay(selectedTransfer.approvedAt)}
                      </p>
                    </div>
                  )}
                  {selectedTransfer.dispatchedByName && (
                    <div className="p-3 rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20">
                      <span className="text-[10px] uppercase font-bold text-indigo-700 dark:text-indigo-400 block">
                        Dispatched By
                      </span>
                      <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                        {selectedTransfer.dispatchedByName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {formatDateTimeDisplay(selectedTransfer.dispatchedAt)}
                      </p>
                    </div>
                  )}
                  {selectedTransfer.receivedByName && (
                    <div className="p-3 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20">
                      <span className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400 block">
                        Last Received By
                      </span>
                      <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                        {selectedTransfer.receivedByName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {formatDateTimeDisplay(selectedTransfer.receivedAt)}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Batch-wise Products Table */}
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                    Batch-Wise Product Details
                  </h3>

                  {(selectedTransfer.status === 'Dispatched' || selectedTransfer.status === 'Partially Received') &&
                    canReceiveSelected && (
                      <div className="flex items-center gap-2 text-xs">
                        <label className="font-bold text-slate-600 dark:text-slate-300">
                          Destination Zone:
                        </label>
                        {destinationZones.length > 0 ? (
                          <select
                            value={selectedDestZone}
                            onChange={e => setSelectedDestZone(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-[#D97706]"
                          >
                            {destinationZones.map(z => (
                              <option key={z.id} value={z.code}>
                                {z.code} — {z.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="font-mono text-slate-500">Main Warehouse</span>
                        )}
                      </div>
                    )}
                </div>

                <div className="rounded-xl border border-[#E8E2D9] dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#FAF8F5] dark:bg-slate-950/60 border-b border-[#E8E2D9] dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-3">Product & SKU</th>
                        <th className="py-2.5 px-3">Batch & Zone</th>
                        <th className="py-2.5 px-3 text-right">Cost</th>
                        <th className="py-2.5 px-3 text-right">Selling</th>
                        <th className="py-2.5 px-3 text-right">Requested</th>
                        <th className="py-2.5 px-3 text-right">Dispatched</th>
                        <th className="py-2.5 px-3 text-right">Received</th>
                        {(selectedTransfer.status === 'Dispatched' ||
                          selectedTransfer.status === 'Partially Received') &&
                          canReceiveSelected && <th className="py-2.5 px-3 text-right">Receive Now</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E2D9]/70 dark:divide-slate-800">
                      {(selectedTransfer.items || []).map(item => {
                        const remainingToReceive = Math.max(
                          0,
                          Number(item.dispatchedQty || 0) - Number(item.receivedQty || 0)
                        );
                        return (
                          <tr key={item.id}>
                            <td className="py-3 px-3">
                              <p className="font-bold text-slate-900 dark:text-white">{item.productName}</p>
                              <p className="text-[11px] font-mono text-slate-500">{item.sku}</p>
                            </td>
                            <td className="py-3 px-3 font-mono">
                              <p className="font-bold text-[#B45309] dark:text-amber-400">{item.batchNo}</p>
                              <p className="text-[10px] text-slate-500">
                                Src: {item.sourceZone || 'Main'}
                                {item.destinationZone ? ` -> Dest: ${item.destinationZone}` : ''}
                              </p>
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {currency}{item.costPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                              {currency}{item.sellingPrice.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                              {item.transferQty}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {item.dispatchedQty}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                              {item.receivedQty}
                            </td>
                            {(selectedTransfer.status === 'Dispatched' ||
                              selectedTransfer.status === 'Partially Received') &&
                              canReceiveSelected && (
                                <td className="py-3 px-3 text-right">
                                  {remainingToReceive > 0 ? (
                                    <input
                                      type="number"
                                      min={0}
                                      max={remainingToReceive}
                                      value={receiveInputs[item.id] ?? remainingToReceive}
                                      onChange={e => {
                                        const val = Math.max(
                                          0,
                                          Math.min(remainingToReceive, parseInt(e.target.value || '0', 10) || 0)
                                        );
                                        setReceiveInputs(prev => ({ ...prev, [item.id]: val }));
                                      }}
                                      className="w-20 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-[#E8E2D9] dark:border-slate-700 text-right font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#D97706]"
                                    />
                                  ) : (
                                    <span className="text-[11px] font-bold text-emerald-600">Complete</span>
                                  )}
                                </td>
                              )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Inline Receipt Notes for Receiving Branch */}
              {(selectedTransfer.status === 'Dispatched' || selectedTransfer.status === 'Partially Received') &&
                canReceiveSelected && (
                  <div className="p-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/70 space-y-2.5">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                      Receiving Confirmation Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={receiveNotes}
                      onChange={e => setReceiveNotes(e.target.value)}
                      placeholder="Condition checked, received at destination store..."
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-xs text-slate-900 dark:text-white focus:outline-none"
                    />
                  </div>
                )}

              {/* Inline Rejection Box */}
              {isRejectBoxOpen && selectedTransfer.status === 'Pending' && canApproveOrDispatchSelected && (
                <div className="p-4 rounded-xl bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 space-y-3">
                  <label className="block text-xs font-bold text-rose-800 dark:text-rose-300">
                    Reason for Rejection *
                  </label>
                  <input
                    type="text"
                    value={rejectionReason}
                    onChange={e => setRejectionReason(e.target.value)}
                    placeholder="Specify reason (e.g., stock reserved for upcoming festival stall)..."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 text-xs text-slate-900 dark:text-white focus:outline-none"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsRejectBoxOpen(false)}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(actionLoading)}
                      onClick={() => executeTransferAction('reject')}
                      className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {actionLoading === 'reject' ? 'Rejecting...' : 'Confirm Rejection'}
                    </button>
                  </div>
                </div>
              )}

              {/* Transfer History & Status Timeline */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-[#D97706]" />
                  <span>Transfer Status & Activity Timeline</span>
                </h3>
                <div className="space-y-2">
                  {(selectedTransfer.logs || []).map(log => (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl bg-[#FAF8F5]/70 dark:bg-slate-950/60 border border-[#E8E2D9] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 dark:text-white">{log.action}</span>
                          <span className="text-[11px] font-mono text-slate-500">
                            {log.fromStatus ? `${log.fromStatus} -> ${log.toStatus}` : log.toStatus}
                          </span>
                        </div>
                        {log.notes && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-400">{log.notes}</p>
                        )}
                      </div>
                      <div className="text-left sm:text-right shrink-0">
                        <p className="font-semibold text-slate-700 dark:text-slate-300">{log.actorName}</p>
                        <p className="text-[10px] font-mono text-slate-400">
                          {formatDateTimeDisplay(log.createdAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Modal Workflow Action Footer */}
            <div className="px-6 py-4 border-t border-[#E8E2D9] dark:border-slate-800 bg-[#FAF8F5] dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {selectedTransfer.status === 'Pending' &&
                  'Awaiting source branch authorization or rejection.'}
                {selectedTransfer.status === 'Approved' &&
                  'Approved. Dispatching will deduct stock from the source branch.'}
                {(selectedTransfer.status === 'Dispatched' ||
                  selectedTransfer.status === 'Partially Received') &&
                  'In transit. Destination branch must confirm receipt to add stock.'}
                {(selectedTransfer.status === 'Received' ||
                  selectedTransfer.status === 'Rejected' ||
                  selectedTransfer.status === 'Cancelled') &&
                  `Transfer finalized with status ${selectedTransfer.status}.`}
              </div>

              <div className="flex items-center gap-2.5 flex-wrap justify-end">
                {selectedTransfer.status === 'Pending' && canApproveOrDispatchSelected && (
                  <>
                    <button
                      type="button"
                      disabled={Boolean(actionLoading)}
                      onClick={() => executeTransferAction('cancel')}
                      className="px-3.5 py-2 rounded-xl border border-[#E8E2D9] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {actionLoading === 'cancel' ? 'Cancelling...' : 'Cancel Transfer'}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(actionLoading)}
                      onClick={() => setIsRejectBoxOpen(v => !v)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(actionLoading)}
                      onClick={() => executeTransferAction('approve')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{actionLoading === 'approve' ? 'Approving...' : 'Approve Transfer'}</span>
                    </button>
                  </>
                )}

                {selectedTransfer.status === 'Approved' && canApproveOrDispatchSelected && (
                  <>
                    <button
                      type="button"
                      disabled={Boolean(actionLoading)}
                      onClick={() => executeTransferAction('cancel')}
                      className="px-3.5 py-2 rounded-xl border border-[#E8E2D9] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {actionLoading === 'cancel' ? 'Cancelling...' : 'Cancel Transfer'}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(actionLoading)}
                      onClick={() => executeTransferAction('dispatch')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>{actionLoading === 'dispatch' ? 'Dispatching...' : 'Dispatch Stock'}</span>
                    </button>
                  </>
                )}

                {(selectedTransfer.status === 'Dispatched' ||
                  selectedTransfer.status === 'Partially Received') &&
                  canReceiveSelected && (
                    <button
                      type="button"
                      disabled={Boolean(actionLoading)}
                      onClick={() => executeTransferAction('receive')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      <span>{actionLoading === 'receive' ? 'Confirming Receipt...' : 'Confirm Receipt'}</span>
                    </button>
                  )}

                <button
                  type="button"
                  onClick={() => setSelectedTransfer(null)}
                  className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
