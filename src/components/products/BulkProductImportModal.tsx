'use client';

import React, { useState, useRef, useMemo } from 'react';
import {
  FileSpreadsheet,
  Upload,
  Download,
  X,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Building2,
  Package,
  RefreshCw,
  ArrowRight,
  ShieldCheck,
  Loader2,
  FileWarning,
  Check,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import type {
  ParsedExcelProductRow,
  BulkImportAnalysis,
  BulkImportExecutionResult,
  DuplicateHandlingMode,
  SupplierOverrideInput,
} from '../../lib/services/bulkImportService';

interface BulkProductImportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type ModalStep = 'upload' | 'preview' | 'importing';
type PreviewTab = 'all' | 'ready' | 'duplicate' | 'errors' | 'suppliers';

export const BulkProductImportModal: React.FC<BulkProductImportModalProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    user,
    currentBranch,
    quickNotification,
    refreshProducts,
    refreshSuppliers,
    refreshBatches,
    getAuthHeaders,
  } = useERP();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<ModalStep>('upload');
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [parsedRows, setParsedRows] = useState<ParsedExcelProductRow[]>([]);
  const [analysis, setAnalysis] = useState<BulkImportAnalysis | null>(null);
  const [duplicateMode, setDuplicateMode] = useState<DuplicateHandlingMode>('skip');
  const [confirmOverwriteExisting, setConfirmOverwriteExisting] = useState<boolean>(false);
  const [supplierOverrides, setSupplierOverrides] = useState<Record<string, SupplierOverrideInput>>({});
  const [activeTab, setActiveTab] = useState<PreviewTab>('all');
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [progressPercent, setProgressPercent] = useState(0);
  const [progressMessage, setProgressMessage] = useState('Preparing import batch...');
  const [processedCount, setProcessedCount] = useState(0);
  const [totalToProcess, setTotalToProcess] = useState(0);
  const [executionResult, setExecutionResult] = useState<BulkImportExecutionResult | null>(null);

  const effectiveBranchId =
    currentBranch?.id && currentBranch.id !== 'all-branches'
      ? currentBranch.id
      : 'branch-mayapur-hq';
  const effectiveBranchName =
    currentBranch?.id && currentBranch.id !== 'all-branches'
      ? currentBranch.name
      : 'Mayapur HQ Central';

  const authHeaders = useMemo(
    () =>
      getAuthHeaders({
        'x-user-email': user?.email || '',
        'x-user-id': user?.id || '',
        'x-branch-id': effectiveBranchId,
      }),
    [getAuthHeaders, user?.email, user?.id, effectiveBranchId]
  );

  const flaggedSuppliers = useMemo(
    () => (analysis?.suppliers || []).filter(s => s.action === 'needs_review'),
    [analysis]
  );

  const filteredPreviewRows = useMemo(() => {
    const rows = analysis?.rows || [];
    if (activeTab === 'ready') return rows.filter(r => r.status === 'ready_create');
    if (activeTab === 'duplicate') return rows.filter(r => r.status === 'duplicate_existing');
    if (activeTab === 'errors') return rows.filter(r => r.status === 'error' || r.supplierAction === 'needs_review');
    return rows;
  }, [analysis, activeTab]);

  if (!isOpen) return null;

  const resetModalState = () => {
    setStep('upload');
    setSelectedFileName('');
    setParsedRows([]);
    setAnalysis(null);
    setDuplicateMode('skip');
    setConfirmOverwriteExisting(false);
    setSupplierOverrides({});
    setActiveTab('all');
    setIsAnalyzing(false);
    setIsExecuting(false);
    setErrorMsg('');
    setProgressPercent(0);
    setProgressMessage('Preparing import batch...');
    setProcessedCount(0);
    setTotalToProcess(0);
    setExecutionResult(null);
  };

  const handleClose = () => {
    if (isExecuting) return;
    resetModalState();
    onClose();
  };

  const handleDownloadTemplate = async () => {
    try {
      const res = await fetch('/api/products/import/template', {
        credentials: 'include',
        headers: authHeaders,
      });
      if (!res.ok) throw new Error('Failed to download Excel template');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ISKCON_Bulk_Product_Import_Template.xlsx';
      a.click();
      URL.revokeObjectURL(url);
      quickNotification('Template Downloaded', 'Downloaded sample Excel bulk import template.', 'info');
    } catch (e: any) {
      setErrorMsg(e?.message || 'Could not download Excel template.');
    }
  };

  const handleUploadExcel = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
      setErrorMsg('Only .xlsx and .xls Excel files are supported.');
      return;
    }

    setErrorMsg('');
    setIsAnalyzing(true);
    setSelectedFileName(file.name);

    try {
      const form = new FormData();
      form.append('action', 'preview');
      form.append('file', file);
      form.append('branchId', effectiveBranchId);
      form.append('branchName', effectiveBranchName);
      form.append('userEmail', user?.email || '');
      form.append('userId', user?.id || '');

      const res = await fetch('/api/products/import', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders,
        body: form,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to parse Excel spreadsheet.');
      }

      setParsedRows(data.parsedRows || []);
      setAnalysis(data.analysis);
      setSupplierOverrides({});
      setStep('preview');
      setActiveTab('all');
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to analyze Excel file.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleRevalidateOverrides = async () => {
    if (parsedRows.length === 0) return;
    setErrorMsg('');
    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/products/import', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          action: 'preview',
          rows: parsedRows,
          supplierOverrides,
          branchId: effectiveBranchId,
          branchName: effectiveBranchName,
          userEmail: user?.email,
          userId: user?.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to re-validate supplier updates.');
      }
      setAnalysis(data.analysis);
      quickNotification('Preview Re-validated', 'Updated supplier resolution and validation summary.', 'success');
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to re-validate changes.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDownloadErrorReport = async () => {
    try {
      const errorItems = executionResult?.failedRows?.length
        ? executionResult.failedRows
        : (analysis?.rows || [])
            .filter(r => r.status === 'error' || r.supplierAction === 'needs_review')
            .map(r => ({
              rowNumber: r.rowNumber,
              sku: r.raw.sku,
              name: r.raw.name,
              supplier: r.raw.supplierName,
              reason: [...r.errors, ...r.warnings].join(' | '),
            }));

      const res = await fetch('/api/products/import', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          action: 'error-report',
          rows: parsedRows,
          supplierOverrides,
          errorItems,
          branchId: effectiveBranchId,
          userEmail: user?.email,
          userId: user?.id,
        }),
      });

      if (!res.ok) throw new Error('Could not generate error report');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Bulk_Import_Error_Report_${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to download error report.');
    }
  };

  const handleExecuteImport = async () => {
    if (!analysis || parsedRows.length === 0) return;
    if (duplicateMode === 'update' && !confirmOverwriteExisting) {
      setErrorMsg('Please confirm that existing SKU records may be overwritten.');
      return;
    }

    setErrorMsg('');
    setStep('importing');
    setIsExecuting(true);
    setProgressPercent(0);
    setProcessedCount(0);
    setTotalToProcess(analysis.summary.totalRows);
    setProgressMessage('Starting atomic bulk product & supplier import...');
    setExecutionResult(null);

    try {
      const res = await fetch('/api/products/import', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          action: 'import',
          rows: parsedRows,
          duplicateMode,
          confirmOverwriteExisting,
          supplierOverrides,
          branchId: effectiveBranchId,
          branchName: effectiveBranchName,
          userEmail: user?.email,
          userId: user?.id,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Import request rejected.');
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Streaming response unavailable.');

      const decoder = new TextDecoder();
      let buffer = '';
      let finalResult: BulkImportExecutionResult | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const evt = JSON.parse(trimmed);
          if (evt.type === 'progress') {
            setProcessedCount(evt.processed || 0);
            setTotalToProcess(evt.total || analysis.summary.totalRows);
            setProgressPercent(evt.percent || 0);
            setProgressMessage(evt.message || 'Importing...');
          } else if (evt.type === 'complete') {
            finalResult = evt.result;
          } else if (evt.type === 'error') {
            throw new Error(evt.error || 'Import execution failed');
          }
        }
      }

      if (finalResult) {
        setExecutionResult(finalResult);
        setProgressPercent(100);
        setProgressMessage('Import completed and persisted.');
        await Promise.all([refreshProducts(), refreshSuppliers(), refreshBatches()]);
        quickNotification(
          'Bulk Import Completed',
          `Created ${finalResult.createdProductsCount} products and ${finalResult.createdSuppliersCount} new suppliers.`,
          'success'
        );
      }
    } catch (e: any) {
      setErrorMsg(e?.message || 'Bulk import failed.');
    } finally {
      setIsExecuting(false);
    }
  };

  const updateSupplierOverrideField = (
    key: string,
    plan: NonNullable<BulkImportAnalysis['suppliers']>[number],
    field: keyof SupplierOverrideInput,
    value: string
  ) => {
    setSupplierOverrides(prev => {
      const existing = prev[key] || {
        supplierKey: key,
        name: plan.name,
        contactPerson: plan.contactPerson,
        phone: plan.phone,
        email: plan.email,
        gstin: plan.gstin,
        address: plan.address,
        city: plan.city,
        state: plan.state,
        paymentTerms: plan.paymentTerms,
        category: plan.category,
      };
      return {
        ...prev,
        [key]: {
          ...existing,
          [field]: value,
        },
      };
    });
  };

  const actionableCount = analysis
    ? analysis.summary.readyToCreateCount +
      (duplicateMode === 'update' ? analysis.summary.duplicateSkuCount : 0)
    : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-3 sm:p-5">
      <div className="w-full max-w-6xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 bg-slate-50/70 dark:bg-slate-950/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                Bulk Product Import (Excel) &amp; Auto-Supplier Sync
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Target Branch: <span className="font-semibold text-slate-700 dark:text-slate-300">{effectiveBranchName}</span> • Supports .xlsx &amp; .xls up to 10 MB
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Template</span>
            </button>
            <button
              type="button"
              onClick={handleClose}
              disabled={isExecuting}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Step Indicator */}
        <div className="px-6 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-4 text-xs font-semibold bg-white dark:bg-slate-900">
          <span className={`flex items-center gap-1.5 ${step === 'upload' ? 'text-amber-600' : 'text-emerald-600'}`}>
            <span className="w-5 h-5 rounded-full flex items-center justify-center bg-current/10 text-[11px] font-bold">1</span>
            Upload Excel Sheet
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
          <span className={`flex items-center gap-1.5 ${step === 'preview' ? 'text-amber-600' : step === 'importing' ? 'text-emerald-600' : 'text-slate-400'}`}>
            <span className="w-5 h-5 rounded-full flex items-center justify-center bg-current/10 text-[11px] font-bold">2</span>
            Review Validation &amp; Suppliers
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
          <span className={`flex items-center gap-1.5 ${step === 'importing' ? 'text-amber-600' : 'text-slate-400'}`}>
            <span className="w-5 h-5 rounded-full flex items-center justify-center bg-current/10 text-[11px] font-bold">3</span>
            Commit &amp; Sync Catalog
          </span>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="font-medium">{errorMsg}</span>
            </div>
          )}

          {/* STEP 1: UPLOAD */}
          {step === 'upload' && (
            <div className="space-y-5">
              <div
                onDragOver={e => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={e => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleUploadExcel(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-10 text-center transition-all cursor-pointer ${
                  isDragging
                    ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20'
                    : 'border-slate-300 dark:border-slate-700 hover:border-amber-500 hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) handleUploadExcel(file);
                    e.target.value = '';
                  }}
                />
                {isAnalyzing ? (
                  <div className="flex flex-col items-center gap-3">
                    <Loader2 className="w-10 h-10 text-amber-600 animate-spin" />
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      Parsing {selectedFileName} &amp; matching suppliers...
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-3">
                    <div className="w-14 h-14 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
                      <Upload className="w-7 h-7" />
                    </div>
                    <div>
                      <p className="text-base font-bold text-slate-900 dark:text-white">
                        Drop your Excel workbook here, or click to browse
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Accepts <span className="font-mono font-semibold">.xlsx</span> and <span className="font-mono font-semibold">.xls</span> files. Supports flexible headers and multi-row supplier deduplication.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                    <Package className="w-4 h-4 text-indigo-500" />
                    <span>Product Catalog Fields</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    SKU, Product Name, Category, Subcategory, Description, Unit (UOM), Purchase Price, Selling Price, GST %, HSN Code, Opening Stock, Min Stock, Warehouse Zone.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                    <Building2 className="w-4 h-4 text-emerald-500" />
                    <span>Automatic Supplier Matching</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Matches existing vendors by Supplier ID/Code, GSTIN, Email, or Normalized Name. New suppliers are deduplicated across rows and created cleanly once.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                    <ShieldCheck className="w-4 h-4 text-amber-500" />
                    <span>Safe Atomic Validation</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Incomplete new suppliers are flagged for quick inline review. Existing SKUs default to Skip unless you explicitly authorize overwrite.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: PREVIEW & VALIDATION */}
          {step === 'preview' && analysis && (
            <div className="space-y-5">
              {/* 6 Summary KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Rows</div>
                  <div className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-1">{analysis.summary.totalRows}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Ready to Create</div>
                  <div className="text-xl font-bold font-mono text-emerald-700 dark:text-emerald-300 mt-1">{analysis.summary.readyToCreateCount}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">Existing SKUs</div>
                  <div className="text-xl font-bold font-mono text-amber-700 dark:text-amber-300 mt-1">{analysis.summary.duplicateSkuCount}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/50">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">Existing Suppliers</div>
                  <div className="text-xl font-bold font-mono text-blue-700 dark:text-blue-300 mt-1">{analysis.summary.existingSuppliersCount}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/50">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">New Suppliers</div>
                  <div className="text-xl font-bold font-mono text-indigo-700 dark:text-indigo-300 mt-1">{analysis.summary.newSuppliersToCreateCount}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">Errors / Flagged</div>
                  <div className="text-xl font-bold font-mono text-rose-700 dark:text-rose-300 mt-1">
                    {analysis.summary.errorRowCount + analysis.summary.flaggedSuppliersCount}
                  </div>
                </div>
              </div>

              {/* Duplicate SKU Policy Bar */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">Duplicate SKU Handling Policy</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {analysis.summary.duplicateSkuCount > 0
                      ? `${analysis.summary.duplicateSkuCount} rows match existing SKUs in the catalog.`
                      : 'No existing catalog SKU collisions detected.'}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer">
                    <input
                      type="radio"
                      name="duplicateMode"
                      checked={duplicateMode === 'skip'}
                      onChange={() => {
                        setDuplicateMode('skip');
                        setConfirmOverwriteExisting(false);
                      }}
                    />
                    <span>Skip Existing SKUs (Safe Default)</span>
                  </label>
                  <label className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer">
                    <input
                      type="radio"
                      name="duplicateMode"
                      checked={duplicateMode === 'update'}
                      onChange={() => setDuplicateMode('update')}
                    />
                    <span>Update Existing Products</span>
                  </label>

                  {duplicateMode === 'update' && (
                    <label className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-xs font-bold text-amber-800 dark:text-amber-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmOverwriteExisting}
                        onChange={e => setConfirmOverwriteExisting(e.target.checked)}
                      />
                      <span>Confirm overwriting {analysis.summary.duplicateSkuCount} existing product(s)</span>
                    </label>
                  )}
                </div>
              </div>

              {/* Flagged Suppliers Inline Editor */}
              {flaggedSuppliers.length > 0 && (
                <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        {flaggedSuppliers.length} New Supplier(s) Require Contact Details Before Auto-Creation
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRevalidateOverrides}
                      disabled={isAnalyzing}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
                      <span>Apply &amp; Re-validate</span>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {flaggedSuppliers.map(sup => {
                      const ov = supplierOverrides[sup.supplierKey];
                      return (
                        <div
                          key={sup.supplierKey}
                          className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-slate-800 grid grid-cols-1 md:grid-cols-5 gap-2.5 items-end"
                        >
                          <div className="md:col-span-5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold text-slate-900 dark:text-white">
                              Rows: {sup.rowNumbers.join(', ')} • Code: {sup.code}
                            </span>
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">
                              {sup.issues.join(' ')}
                            </span>
                          </div>
                          <div>
                            <label className="text-[10px] font-bold uppercase text-slate-400">Supplier Name</label>
                            <input
                              type="text"
                              value={ov?.name ?? sup.name}
                              onChange={e => updateSupplierOverrideField(sup.supplierKey, sup, 'name', e.target.value)}
                              className="w-full mt-0.5 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold uppercase text-slate-400">Contact Person</label>
                            <input
                              type="text"
                              value={ov?.contactPerson ?? sup.contactPerson}
                              onChange={e => updateSupplierOverrideField(sup.supplierKey, sup, 'contactPerson', e.target.value)}
                              className="w-full mt-0.5 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold uppercase text-slate-400">Phone</label>
                            <input
                              type="text"
                              value={ov?.phone ?? sup.phone}
                              placeholder="+91 98..."
                              onChange={e => updateSupplierOverrideField(sup.supplierKey, sup, 'phone', e.target.value)}
                              className="w-full mt-0.5 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold uppercase text-slate-400">Email</label>
                            <input
                              type="email"
                              value={ov?.email ?? sup.email}
                              placeholder="vendor@example.org"
                              onChange={e => updateSupplierOverrideField(sup.supplierKey, sup, 'email', e.target.value)}
                              className="w-full mt-0.5 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold uppercase text-slate-400">GSTIN</label>
                            <input
                              type="text"
                              value={ov?.gstin ?? sup.gstin}
                              placeholder="29ABCDE1234F1Z5"
                              onChange={e => updateSupplierOverrideField(sup.supplierKey, sup, 'gstin', e.target.value.toUpperCase())}
                              className="w-full mt-0.5 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Tabs & Error Export */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  {[
                    { id: 'all', label: `All Rows (${analysis.summary.totalRows})` },
                    { id: 'ready', label: `Ready (${analysis.summary.readyToCreateCount})` },
                    { id: 'duplicate', label: `Existing SKUs (${analysis.summary.duplicateSkuCount})` },
                    { id: 'errors', label: `Errors/Flagged (${analysis.summary.errorRowCount + analysis.rows.filter(r => r.supplierAction === 'needs_review' && r.status !== 'error').length})` },
                    { id: 'suppliers', label: `Suppliers (${analysis.suppliers.length})` },
                  ].map(t => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id as PreviewTab)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        activeTab === t.id
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {(analysis.summary.errorRowCount > 0 || analysis.summary.flaggedSuppliersCount > 0) && (
                  <button
                    type="button"
                    onClick={handleDownloadErrorReport}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-bold cursor-pointer"
                  >
                    <FileWarning className="w-3.5 h-3.5" />
                    <span>Download Error Report</span>
                  </button>
                )}
              </div>

              {/* Preview Table */}
              {activeTab !== 'suppliers' ? (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="max-h-72 overflow-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase tracking-wider text-slate-500 sticky top-0 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-3 py-2.5">Row</th>
                          <th className="px-3 py-2.5">SKU / Name</th>
                          <th className="px-3 py-2.5">Category</th>
                          <th className="px-3 py-2.5">Pricing &amp; GST</th>
                          <th className="px-3 py-2.5">Stock</th>
                          <th className="px-3 py-2.5">Supplier Resolution</th>
                          <th className="px-3 py-2.5">Row Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredPreviewRows.slice(0, 150).map(r => (
                          <tr key={`${r.rowNumber}-${r.raw.sku}`} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                            <td className="px-3 py-2.5 font-mono text-slate-400">#{r.rowNumber}</td>
                            <td className="px-3 py-2.5">
                              <div className="font-bold text-slate-900 dark:text-white">{r.raw.name || '—'}</div>
                              <div className="font-mono text-[10px] text-slate-500">{r.raw.sku || 'MISSING SKU'} • {r.raw.unit}</div>
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="text-slate-700 dark:text-slate-300 font-medium">{r.raw.category}</div>
                              {r.raw.subcategory && <div className="text-[10px] text-slate-400">{r.raw.subcategory}</div>}
                            </td>
                            <td className="px-3 py-2.5 font-mono">
                              <div className="text-slate-900 dark:text-white font-semibold">
                                Buy ₹{Number.isFinite(r.raw.cost) ? r.raw.cost : 0} → Sell ₹{Number.isFinite(r.raw.price) ? r.raw.price : 0}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                GST {Number.isFinite(r.raw.taxRate) ? r.raw.taxRate : 0}% {r.raw.hsnCode ? `• HSN ${r.raw.hsnCode}` : ''}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 font-mono font-semibold text-slate-700 dark:text-slate-300">
                              {Number.isFinite(r.raw.openingStock) ? r.raw.openingStock : 0}
                            </td>
                            <td className="px-3 py-2.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  r.supplierAction === 'reuse'
                                    ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                                    : r.supplierAction === 'create_new'
                                    ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                }`}
                              >
                                {r.supplierAction === 'reuse'
                                  ? 'Reuse Existing'
                                  : r.supplierAction === 'create_new'
                                  ? 'Auto-Create'
                                  : 'Needs Review'}
                              </span>
                              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{r.supplierLabel}</div>
                            </td>
                            <td className="px-3 py-2.5">
                              {r.status === 'ready_create' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                                  <Check className="w-3 h-3" /> Ready
                                </span>
                              ) : r.status === 'duplicate_existing' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] font-bold">
                                  {duplicateMode === 'update' ? 'Will Update' : 'Will Skip'}
                                </span>
                              ) : (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[10px] font-bold">
                                    Error
                                  </span>
                                  <div className="text-[10px] text-rose-600 dark:text-rose-400 max-w-xs">{r.errors.join(' ')}</div>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="max-h-72 overflow-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase tracking-wider text-slate-500 sticky top-0 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-3 py-2.5">Code</th>
                          <th className="px-3 py-2.5">Supplier Name</th>
                          <th className="px-3 py-2.5">Contact Details</th>
                          <th className="px-3 py-2.5">GSTIN</th>
                          <th className="px-3 py-2.5">Rows Linked</th>
                          <th className="px-3 py-2.5">Resolution</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {analysis.suppliers.map(s => (
                          <tr key={s.supplierKey} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                            <td className="px-3 py-2.5 font-mono font-bold text-slate-700 dark:text-slate-300">{s.code}</td>
                            <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white">{s.name || 'Unnamed'}</td>
                            <td className="px-3 py-2.5 text-[11px] text-slate-600 dark:text-slate-400">
                              <div>{s.contactPerson}</div>
                              <div>{s.phone || '—'} • {s.email || '—'}</div>
                            </td>
                            <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">{s.gstin || '—'}</td>
                            <td className="px-3 py-2.5 font-mono">{s.rowNumbers.length} row(s)</td>
                            <td className="px-3 py-2.5">
                              {s.action === 'reuse' ? (
                                <span className="px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[10px] font-bold">
                                  Reuse ({s.matchedBy})
                                </span>
                              ) : s.action === 'create_new' ? (
                                <span className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-[10px] font-bold">
                                  Auto-Create Once
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] font-bold">
                                  Needs Review
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: PROGRESS & FINAL SUMMARY */}
          {step === 'importing' && (
            <div className="space-y-5 py-2">
              <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-800 dark:text-slate-200 flex items-center gap-2">
                    {isExecuting ? (
                      <Loader2 className="w-4 h-4 text-amber-600 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    )}
                    <span>{progressMessage}</span>
                  </span>
                  <span className="font-mono text-slate-600 dark:text-slate-400">
                    {processedCount} / {totalToProcess} ({progressPercent}%)
                  </span>
                </div>
                <div className="w-full h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-200"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>

              {executionResult && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50">
                      <div className="text-[10px] font-bold uppercase text-emerald-600">Products Created</div>
                      <div className="text-xl font-bold font-mono text-emerald-700 dark:text-emerald-300 mt-1">{executionResult.createdProductsCount}</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/50">
                      <div className="text-[10px] font-bold uppercase text-blue-600">Products Updated</div>
                      <div className="text-xl font-bold font-mono text-blue-700 dark:text-blue-300 mt-1">{executionResult.updatedProductsCount}</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50">
                      <div className="text-[10px] font-bold uppercase text-amber-600">SKUs Skipped</div>
                      <div className="text-xl font-bold font-mono text-amber-700 dark:text-amber-300 mt-1">{executionResult.skippedProductsCount}</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/50">
                      <div className="text-[10px] font-bold uppercase text-indigo-600">Suppliers Created</div>
                      <div className="text-xl font-bold font-mono text-indigo-700 dark:text-indigo-300 mt-1">{executionResult.createdSuppliersCount}</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] font-bold uppercase text-slate-500">Batches Logged</div>
                      <div className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-1">{executionResult.createdBatchesCount}</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50">
                      <div className="text-[10px] font-bold uppercase text-rose-600">Failed Rows</div>
                      <div className="text-xl font-bold font-mono text-rose-700 dark:text-rose-300 mt-1">{executionResult.failedRowsCount}</div>
                    </div>
                  </div>

                  {executionResult.createdSuppliers.length > 0 && (
                    <div className="p-4 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800/50">
                      <div className="text-xs font-bold text-indigo-800 dark:text-indigo-300 mb-2">
                        Auto-Created Suppliers &amp; Vendors
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {executionResult.createdSuppliers.map(s => (
                          <span
                            key={s.id}
                            className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-slate-800 dark:text-slate-200"
                          >
                            {s.name} ({s.code})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {executionResult.failedRows.length > 0 && (
                    <div className="p-4 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/50 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-rose-700 dark:text-rose-300">
                          {executionResult.failedRows.length} Row(s) Skipped Due to Validation Errors
                        </span>
                        <button
                          type="button"
                          onClick={handleDownloadErrorReport}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Export Error Report (.xlsx)</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-3">
          {step === 'preview' ? (
            <>
              <button
                type="button"
                onClick={resetModalState}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Upload Different File
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExecuteImport}
                  disabled={
                    isAnalyzing ||
                    actionableCount === 0 ||
                    (duplicateMode === 'update' && !confirmOverwriteExisting)
                  }
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-all disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Import {actionableCount} Product(s) &amp; Create {analysis?.summary.newSuppliersToCreateCount || 0} Supplier(s)
                  </span>
                </button>
              </div>
            </>
          ) : step === 'importing' ? (
            <div className="w-full flex items-center justify-end gap-3">
              {!isExecuting && (
                <>
                  <button
                    type="button"
                    onClick={resetModalState}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Import Another Sheet
                  </button>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-5 py-2 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-bold cursor-pointer"
                  >
                    Done
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="w-full flex items-center justify-end">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Close
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
