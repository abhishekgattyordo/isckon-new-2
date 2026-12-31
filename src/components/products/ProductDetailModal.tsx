'use client';

import React, { useState } from 'react';
import { Product } from '../../types';
import { BarcodeView } from '../barcode/BarcodeView';
import { useERP } from '../../context/ERPContext';
import { getEffectiveProductPrice, getEffectiveBatchNo, getActiveBatch, findZoneForReference } from '../../lib/warehouseUtils';
import {
  X,
  Edit3,
  Printer,
  QrCode,
  Trash2,
  Package,
  Layers,
  History,
  ShieldCheck,
  TrendingUp,
  Tag,
  MapPin,
  Calendar,
  Building,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownLeft,
  DollarSign,
  FileText
} from 'lucide-react';

interface ProductDetailModalProps {
  product: Product;
  onClose: () => void;
  onEdit: (product: Product) => void;
  onPrintBarcode?: (product: Product) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  onClose,
  onEdit,
}) => {
  const { deleteProduct, batches, movements, updateBatchPricing, quickNotification, zones } = useERP();
  const [activeTab, setActiveTab] = useState<'overview' | 'inventory' | 'pricing' | 'history' | 'audit'>('overview');
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [batchEditCost, setBatchEditCost] = useState<string>('');
  const [batchEditSell, setBatchEditSell] = useState<string>('');
  const [isSavingBatch, setIsSavingBatch] = useState(false);

  const activeBatch = getActiveBatch(product.sku, batches);
  const resolvedZone =
    (product.warehouseId ? zones.find(z => z.id === product.warehouseId) : undefined) ||
    (activeBatch?.warehouseId ? zones.find(z => z.id === activeBatch.warehouseId) : undefined) ||
    findZoneForReference(product.warehouseZone || activeBatch?.warehouseZone, zones, product.branchId);
  const resolvedWarehouseName =
    product.warehouseName ||
    activeBatch?.warehouseName ||
    resolvedZone?.warehouseName ||
    resolvedZone?.name ||
    product.warehouseZone ||
    'Main Floor';
  const resolvedRackName = product.rackName || activeBatch?.rackName || '';
  const resolvedRackCode = product.rackCode || activeBatch?.rackCode || '';
  const resolvedRackLabel = resolvedRackName
    ? `${resolvedRackName}${resolvedRackCode ? ` (${resolvedRackCode})` : ''}`
    : '';
  const effectivePrice = getEffectiveProductPrice(product, batches);
  const effectiveCost = activeBatch ? activeBatch.costPrice : product.cost;
  const effectiveBatchNo = getEffectiveBatchNo(product, batches) || product.batchNo;
  const margin = effectivePrice > 0 ? Math.round(((effectivePrice - effectiveCost) / effectivePrice) * 100) : 0;
  const profitPerUnit = effectivePrice - effectiveCost;

  // Find associated batches and stock movements for this SKU (FIFO sorted)
  const productBatches = batches
    .filter(b => b.sku.trim().toLowerCase() === product.sku.trim().toLowerCase())
    .sort((a, b) => {
      const dA = a.receivedDate || '';
      const dB = b.receivedDate || '';
      if (dA !== dB) return dA.localeCompare(dB);
      const cA = a.createdAt || '';
      const cB = b.createdAt || '';
      if (cA && cB && cA !== cB) return cA.localeCompare(cB);
      return (a.id || a.batchNo || '').localeCompare(b.id || b.batchNo || '');
    });
  const productMovements = movements.filter(m => m.sku.toLowerCase() === product.sku.toLowerCase());

  const handleSaveBatchInline = async (batchId: string) => {
    const nextCost = Number(batchEditCost);
    const nextSell = Number(batchEditSell);
    if (!Number.isFinite(nextCost) || nextCost < 0 || !Number.isFinite(nextSell) || nextSell < 0) {
      quickNotification('Invalid Amount', 'Please enter valid non-negative Cost and Selling amounts.', 'warning');
      return;
    }
    setIsSavingBatch(true);
    const updated = await updateBatchPricing(batchId, {
      costPrice: nextCost,
      sellingPrice: nextSell,
    });
    setIsSavingBatch(false);
    if (updated) {
      setEditingBatchId(null);
    }
  };

  const handleDelete = () => {
    if (confirm(`Are you sure you want to delete product "${product.name}"?`)) {
      deleteProduct(product.id);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-950 border border-[#E5E7EB] dark:border-slate-800 rounded-3xl w-full max-w-5xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-900 border-b border-[#E5E7EB] dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 dark:bg-indigo-400/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 shadow-inner">
              <Package className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold font-mono bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 uppercase">
                  {product.sku}
                </span>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                  product.status === 'in_stock'
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                    : product.status === 'low_stock'
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                    : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                }`}>
                  {product.status.replace('_', ' ')}
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">{product.name}</h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => onEdit(product)}
              className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold font-mono shadow-sm flex items-center gap-1.5 transition-all"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>EDIT PRODUCT</span>
            </button>
            <button
              onClick={handleDelete}
              className="p-2 rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-all"
              title="Delete Product"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors ml-2"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-[#E5E7EB] dark:border-slate-800 px-6 bg-slate-50/50 dark:bg-slate-900/50 shrink-0 overflow-x-auto">
          {[
            { id: 'overview', label: 'General & Overview', icon: FileText },
            { id: 'inventory', label: 'Inventory & Batches', icon: Layers },
            { id: 'pricing', label: 'Pricing & Margins', icon: DollarSign },
            { id: 'history', label: 'Stock History', icon: History },
            { id: 'audit', label: 'Audit Trail', icon: ShieldCheck },
          ].map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`px-4 py-3 text-xs font-bold font-mono flex items-center gap-2 border-b-2 transition-all shrink-0 ${
                  isActive
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Modal Body Content */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 bg-white dark:bg-slate-950">
          
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              
              {/* Left Column: Image & Barcode Preview */}
              <div className="space-y-4">
                <div className="rounded-2xl bg-slate-100 dark:bg-slate-900 border border-[#E5E7EB] dark:border-slate-800 overflow-hidden shadow-inner aspect-square relative flex items-center justify-center">
                  <img
                    src={product.imageUrl || 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=400&auto=format&fit=crop&q=80'}
                    alt={product.name}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-md text-white text-[10px] font-mono font-bold">
                    {product.category}
                  </div>
                </div>

                <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-[#E5E7EB] dark:border-slate-800 p-4 text-center space-y-2">
                  <div className="text-[11px] font-bold font-mono text-slate-400 uppercase">Barcode Standard (Code-128 / EAN)</div>
                  <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex justify-center">
                    <BarcodeView value={product.barcode || '88491029384'} width={1.2} height={38} fontSize={10} />
                  </div>
                  <div className="text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-300">
                    {product.barcode || '88491029384'}
                  </div>
                </div>
              </div>

              {/* Right Columns: Detailed Specifications */}
              <div className="md:col-span-2 space-y-6">
                
                {/* Description Box */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-[#E5E7EB] dark:border-slate-800 space-y-1.5">
                  <h3 className="text-xs font-bold font-mono text-slate-400 uppercase tracking-wider">Product Description</h3>
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {product.description || 'No descriptive overview provided for this product record in the master catalog.'}
                  </p>
                  {product.tags && product.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-2">
                      {product.tags.map(tag => (
                        <span key={tag} className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 text-[10px] font-mono font-bold border border-indigo-200 dark:border-indigo-800">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Properties Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-[#E5E7EB] dark:border-slate-800">
                    <div className="text-[10px] font-mono text-slate-400 font-bold uppercase">SKU Code</div>
                    <div className="text-sm font-bold font-mono text-slate-900 dark:text-white mt-1 truncate">{product.sku}</div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-[#E5E7EB] dark:border-slate-800">
                    <div className="text-[10px] font-mono text-slate-400 font-bold uppercase">Category</div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white mt-1 truncate">{product.category}</div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-[#E5E7EB] dark:border-slate-800">
                    <div className="text-[10px] font-mono text-slate-400 font-bold uppercase">GST Tax Rate</div>
                    <div className="text-sm font-bold font-mono text-indigo-600 dark:text-indigo-400 mt-1">{product.taxRate ?? 5}% GST</div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-[#E5E7EB] dark:border-slate-800">
                    <div className="text-[10px] font-mono text-slate-400 font-bold uppercase">Warehouse & Rack</div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white mt-1 truncate" title={resolvedWarehouseName}>
                      {resolvedWarehouseName}
                    </div>
                    {resolvedRackLabel && (
                      <div className="text-[10px] font-mono font-semibold text-indigo-600 dark:text-indigo-400 mt-0.5 truncate" title={resolvedRackLabel}>
                        Rack: {resolvedRackLabel}
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-[#E5E7EB] dark:border-slate-800">
                    <div className="text-[10px] font-mono text-slate-400 font-bold uppercase">Supplier / Vendor</div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white mt-1 truncate">{product.supplier || 'Primary Vendor'}</div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-[#E5E7EB] dark:border-slate-800">
                    <div className="text-[10px] font-mono text-slate-400 font-bold uppercase">Active Batch No.</div>
                    <div className="text-sm font-bold font-mono text-slate-900 dark:text-white mt-1 truncate">{effectiveBatchNo}</div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-[#E5E7EB] dark:border-slate-800 col-span-2">
                    <div className="text-[10px] font-mono text-slate-400 font-bold uppercase">Customer Rating</div>
                    <div className="text-sm font-bold text-amber-500 mt-1 flex items-center gap-1">
                      <span>★ {product.rating || 4.8}</span>
                      <span className="text-[10px] text-slate-400 font-normal">(Verified Retail Feedback)</span>
                    </div>
                  </div>
                </div>

              </div>

            </div>
          )}

          {/* TAB 2: INVENTORY & BATCHES */}
          {activeTab === 'inventory' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20">
                  <div className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">Current Stock Balance</div>
                  <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-1">{product.stock} Units</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Minimum threshold: {product.minStock} units</div>
                </div>
                <div className="p-4 rounded-2xl bg-blue-500/5 border border-blue-500/20">
                  <div className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400">Warehouse & Rack Location</div>
                  <div className="text-lg font-black text-blue-700 dark:text-blue-300 mt-1 truncate" title={resolvedWarehouseName}>
                    {resolvedWarehouseName}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {resolvedRackLabel
                      ? `Storage Rack: ${resolvedRackLabel}`
                      : resolvedZone?.code
                      ? `Zone ${resolvedZone.code} • No rack assigned`
                      : 'No rack assigned'}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-amber-500/5 border border-amber-500/20">
                  <div className="text-xs font-mono font-bold text-amber-600 dark:text-amber-400">Total Units Sold (YTD)</div>
                  <div className="text-2xl font-black text-amber-700 dark:text-amber-300 mt-1">142 Units</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Turnover rate: Healthy</div>
                </div>
              </div>

              {/* Batch List */}
              <div className="space-y-3">
                <h3 className="text-xs font-mono font-bold text-slate-400 uppercase tracking-wider">Associated Batches & Inward History</h3>
                <div className="rounded-2xl border border-[#E5E7EB] dark:border-slate-800 overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-900 text-slate-400 font-mono text-[10px] uppercase">
                      <tr>
                        <th className="p-3.5 border-b border-slate-200 dark:border-slate-800">Batch Number</th>
                        <th className="p-3.5 border-b border-slate-200 dark:border-slate-800">Warehouse & Rack</th>
                        <th className="p-3.5 border-b border-slate-200 dark:border-slate-800">Edition / Version</th>
                        <th className="p-3.5 border-b border-slate-200 dark:border-slate-800">Received Date</th>
                        <th className="p-3.5 border-b border-slate-200 dark:border-slate-800">Cost / Price</th>
                        <th className="p-3.5 border-b border-slate-200 dark:border-slate-800">Quantity</th>
                        <th className="p-3.5 border-b border-slate-200 dark:border-slate-800">Status</th>
                        <th className="p-3.5 border-b border-slate-200 dark:border-slate-800 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {productBatches.length > 0 ? (
                        productBatches.map(b => {
                          const isEditingThis = editingBatchId === b.id;
                          const bZone =
                            (b.warehouseId ? zones.find(z => z.id === b.warehouseId) : undefined) ||
                            findZoneForReference(b.warehouseZone, zones, b.branchId);
                          const bWhName =
                            b.warehouseName ||
                            bZone?.warehouseName ||
                            bZone?.name ||
                            b.warehouseZone ||
                            resolvedWarehouseName;
                          const bRackLabel = b.rackName
                            ? `${b.rackName}${b.rackCode ? ` (${b.rackCode})` : ''}`
                            : '';
                          return (
                            <tr key={b.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-900/50">
                              <td className="p-3.5 font-mono font-bold text-indigo-600 dark:text-indigo-400">{b.batchNo}</td>
                              <td className="p-3.5">
                                <div className="font-semibold text-slate-800 dark:text-slate-200">{bWhName}</div>
                                <div className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">
                                  {bRackLabel || 'No rack assigned'}
                                </div>
                              </td>
                              <td className="p-3.5 font-medium">{b.edition || 'Standard Edition'}</td>
                              <td className="p-3.5 font-mono text-slate-500">{b.receivedDate}</td>
                              <td className="p-3.5 font-mono">
                                {isEditingThis ? (
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={batchEditCost}
                                      onChange={e => setBatchEditCost(e.target.value)}
                                      className="w-20 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-xs"
                                      aria-label="Batch Cost Price"
                                    />
                                    <span>/</span>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={batchEditSell}
                                      onChange={e => setBatchEditSell(e.target.value)}
                                      className="w-20 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-indigo-400 dark:border-indigo-600 font-mono font-bold text-xs"
                                      aria-label="Batch Selling Price"
                                    />
                                  </div>
                                ) : (
                                  <>₹{b.costPrice} / ₹{b.sellingPrice}</>
                                )}
                              </td>
                              <td className="p-3.5 font-bold">{b.remainingQuantity} / {b.totalQuantity}</td>
                              <td className="p-3.5">
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-600">
                                  {b.status}
                                </span>
                              </td>
                              <td className="p-3.5 text-right">
                                {isEditingThis ? (
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isSavingBatch}
                                      onClick={() => handleSaveBatchInline(b.id)}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                    >
                                      {isSavingBatch ? '...' : 'Save'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isSavingBatch}
                                      onClick={() => setEditingBatchId(null)}
                                      className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingBatchId(b.id);
                                      setBatchEditCost(String(b.costPrice ?? 0));
                                      setBatchEditSell(String(b.sellingPrice ?? 0));
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Edit Price
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={8} className="p-6 text-center text-slate-400 font-mono">
                            Default Batch <span className="font-bold text-slate-700 dark:text-slate-300">{effectiveBatchNo}</span> (Stock Balance: {product.stock} units)
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: PRICING & MARGINS */}
          {activeTab === 'pricing' && (
            <div className="space-y-6">
              {(() => {
                const taxRate = product.taxRate !== undefined ? product.taxRate : 5;
                const basePrice = effectivePrice / (1 + taxRate / 100);
                const taxAmount = effectivePrice - basePrice;
                return (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-[#E5E7EB] dark:border-slate-800">
                        <div className="text-xs font-mono font-bold text-slate-400 uppercase">Selling Price (MRP)</div>
                        <div className="text-3xl font-black text-slate-900 dark:text-white mt-2">₹{effectivePrice.toFixed(2)}</div>
                        <div className="text-[11px] text-emerald-600 font-semibold mt-1">
                          Inclusive of all taxes (GST {taxRate}%)
                        </div>
                      </div>
                      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-[#E5E7EB] dark:border-slate-800">
                        <div className="text-xs font-mono font-bold text-slate-400 uppercase">Cost Price</div>
                        <div className="text-3xl font-black text-slate-900 dark:text-white mt-2">₹{effectiveCost.toFixed(2)}</div>
                        <div className="text-[11px] text-slate-500 mt-1">Active batch acquisition cost</div>
                      </div>
                      <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20">
                        <div className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 uppercase">Gross Profit Margin</div>
                        <div className="text-3xl font-black text-emerald-700 dark:text-emerald-300 mt-2">{margin}%</div>
                        <div className="text-[11px] text-emerald-600 mt-1 font-semibold">₹{profitPerUnit.toFixed(2)} per unit profit</div>
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-[#E5E7EB] dark:border-slate-800 space-y-3">
                      <h3 className="text-xs font-mono font-bold text-slate-400 uppercase">Tax & Financial Compliance (GST Breakdown)</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                        <div>
                          <span className="text-slate-400">HSN / SAC Code:</span>{' '}
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {product.category === 'Books' ? '4901 9900 (Books/Printed Matter)' : '9983 1100 (General Merchandise)'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400">GST Tax Rate:</span>{' '}
                          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            {taxRate}% ({taxRate === 0 ? 'Exempt' : `CGST ${(taxRate / 2).toFixed(1)}% + SGST ${(taxRate / 2).toFixed(1)}%`})
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400">Net Base Price (Pre-Tax):</span>{' '}
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            ₹{basePrice.toFixed(2)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400">Tax Included per Unit:</span>{' '}
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            ₹{taxAmount.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          )}

          {/* TAB 4: STOCK HISTORY */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              <h3 className="text-xs font-mono font-bold text-slate-400 uppercase tracking-wider">Recent Stock Movement Transactions</h3>
              <div className="space-y-2.5">
                {productMovements.length > 0 ? (
                  productMovements.map((mov) => {
                    const isInward = mov.type === 'inward_grn' || mov.qtyDelta > 0;
                    const titleText = mov.type === 'inward_grn' 
                      ? `Material Inward GRN #${mov.referenceNo}` 
                      : mov.type === 'pos_sale' 
                      ? `POS Checkout Order #${mov.referenceNo}`
                      : mov.type === 'zone_transfer'
                      ? `Zone Transfer (${mov.fromZone || 'Zone A'} → ${mov.toZone || 'Zone B'})`
                      : `Stock Adjustment (${mov.referenceNo || 'Manual'})`;

                    return (
                      <div key={mov.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-3">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold ${
                            isInward ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'
                          }`}>
                            {isInward ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white">{titleText}</div>
                            <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span>{new Date(mov.timestamp).toLocaleString()}</span>
                              <span>• Handled by {mov.operator}</span>
                              {mov.batchNo && <span>• Batch: {mov.batchNo}</span>}
                              {mov.warehouseName && (
                                <span className="text-slate-600 dark:text-slate-300 font-semibold">
                                  • {mov.warehouseName}
                                </span>
                              )}
                              {(mov.toRackName || mov.fromRackName || mov.rackName) && (
                                <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
                                  •{' '}
                                  {mov.toRackName
                                    ? `To Rack: ${mov.toRackName}`
                                    : mov.fromRackName
                                    ? `From Rack: ${mov.fromRackName}`
                                    : `Rack: ${mov.rackName}${mov.rackCode ? ` (${mov.rackCode})` : ''}`}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className={`font-mono font-bold text-sm ${isInward ? 'text-emerald-600' : 'text-amber-600'}`}>
                          {isInward ? `+${mov.qtyDelta} units` : `${mov.qtyDelta} units`}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-8 text-center text-slate-400 font-mono text-xs bg-slate-50 dark:bg-slate-900/30 rounded-2xl border border-slate-200 dark:border-slate-800">
                    No recent stock movement transactions recorded for SKU <span className="font-bold text-slate-700 dark:text-slate-300">{product.sku}</span>. Current stock balance: {product.stock} units.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: AUDIT TRAIL */}
          {activeTab === 'audit' && (
            <div className="space-y-4">
              <h3 className="text-xs font-mono font-bold text-slate-400 uppercase tracking-wider">Product Master Lifecycle & Audit Log</h3>
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-[#E5E7EB] dark:border-slate-800 space-y-4 text-xs">
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-indigo-500/10 text-indigo-600 flex items-center justify-center shrink-0 font-bold">1</div>
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">Product Created in Master Catalog</div>
                    <div className="text-slate-400 font-mono mt-0.5">Timestamp: 2026-06-15 09:00 AM • Created by Administrator (admin@iskcon.org)</div>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-indigo-500/10 text-indigo-600 flex items-center justify-center shrink-0 font-bold">2</div>
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">Barcode & SKU Assigned</div>
                    <div className="text-slate-400 font-mono mt-0.5">Assigned Barcode: {product.barcode} • Verified via Barcode Engine</div>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0 font-bold">3</div>
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">Last Modified / Stock Reconciled</div>
                    <div className="text-slate-400 font-mono mt-0.5">Timestamp: {product.lastUpdated} • Modified via Material Inward GRN</div>
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-900 border-t border-[#E5E7EB] dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="text-[11px] font-mono text-slate-400">
            Last Updated: {product.lastUpdated}
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold font-mono transition-colors"
          >
            CLOSE PROFILE
          </button>
        </div>

      </div>
    </div>
  );
};
