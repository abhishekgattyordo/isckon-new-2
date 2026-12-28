'use client';

import React, { useState, useEffect } from 'react';
import { useERP } from '../../context/ERPContext';
import {
  Tags,
  Search,
  Download,
  FileText,
  FileSpreadsheet,
  Users,
  Calendar,
  Building,
  ArrowLeft,
  Filter,
  X
} from 'lucide-react';
import {
  exportDiscountLedgerToExcel,
  exportDiscountLedgerToPdf,
  exportDiscountLedgerToCsv
} from '../../lib/exportUtils';

export const StallMemberLedgerPage: React.FC = () => {
  const { events, setActiveModule, getAuthHeaders } = useERP();
  const [discountLedgerEntries, setDiscountLedgerEntries] = useState<any[]>([]);
  const [ledgerSearchQuery, setLedgerSearchQuery] = useState('');
  const [ledgerEventFilter, setLedgerEventFilter] = useState('all');
  const [ledgerManagerFilter, setLedgerManagerFilter] = useState('all');
  const [ledgerCategoryFilter, setLedgerCategoryFilter] = useState('all');
  const [ledgerReportMode, setLedgerReportMode] = useState<'all' | 'member' | 'event' | 'monthly' | 'yearly'>('all');
  const [selectedLedgerMemberId, setSelectedLedgerMemberId] = useState<string>('');

  useEffect(() => {
    fetch('/api/events/discount-ledger', { credentials: 'include', headers: getAuthHeaders(), cache: 'no-store' })
      .then(r => r.json())
      .then(data => {
        if (data.success && Array.isArray(data.entries)) {
          setDiscountLedgerEntries(data.entries);
        }
      })
      .catch(() => {});
  }, [getAuthHeaders]);

  // Filter entries based on search query, event filter, manager filter, and category filter
  const filteredEntries = discountLedgerEntries.filter(entry => {
    if (ledgerEventFilter !== 'all' && entry.eventName !== ledgerEventFilter) return false;
    if (ledgerManagerFilter !== 'all' && entry.memberName !== ledgerManagerFilter && entry.memberId !== ledgerManagerFilter) return false;
    if (ledgerCategoryFilter !== 'all' && (entry.category || 'General') !== ledgerCategoryFilter) return false;
    if (ledgerSearchQuery) {
      const q = ledgerSearchQuery.toLowerCase();
      return (
        entry.memberName.toLowerCase().includes(q) ||
        entry.memberEmail.toLowerCase().includes(q) ||
        entry.sku.toLowerCase().includes(q) ||
        entry.productName.toLowerCase().includes(q) ||
        entry.eventName.toLowerCase().includes(q) ||
        (entry.category && entry.category.toLowerCase().includes(q)) ||
        (entry.stallName && entry.stallName.toLowerCase().includes(q)) ||
        (entry.allocatedBy && entry.allocatedBy.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const totalDisc = filteredEntries.reduce((a, c) => a + (c.totalDiscountGiven || 0), 0);
  const totalOrig = filteredEntries.reduce((a, c) => a + (c.totalOriginalValue || 0), 0);
  const uniqueMems = new Set(filteredEntries.map(e => e.memberId)).size;
  const uniqueEvts = new Set(filteredEntries.map(e => e.eventId)).size;
  const totalQty = filteredEntries.reduce((a, c) => a + (c.allocatedQty || 0), 0);

  const resetFilters = () => {
    setLedgerSearchQuery('');
    setLedgerEventFilter('all');
    setLedgerManagerFilter('all');
    setLedgerCategoryFilter('all');
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6 text-xs">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <button
              onClick={() => setActiveModule('events')}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-bold flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Sales Events</span>
            </button>
          </div>
          <h1 className="font-bold text-slate-950 dark:text-white font-display text-lg flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
              <Tags className="w-5 h-5" />
            </div>
            <span>Stall Member Discount Ledger & Historical Tracking (All Events)</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Permanent centralized tracking of all bulk discounts given to stall members across active, upcoming, and closed/ended events.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => exportDiscountLedgerToExcel(filteredEntries, 'Stall_Member_Discount_Ledger')}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-700 dark:text-slate-200 hover:text-emerald-700 flex items-center gap-1.5 font-bold text-xs transition-colors shadow-xs"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span>Export Excel</span>
          </button>
          <button
            onClick={() => exportDiscountLedgerToPdf(filteredEntries, 'Stall_Member_Discount_Ledger')}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-700 dark:text-slate-200 hover:text-rose-700 flex items-center gap-1.5 font-bold text-xs transition-colors shadow-xs"
          >
            <FileText className="w-3.5 h-3.5 text-rose-600" />
            <span>Export PDF</span>
          </button>
          <button
            onClick={() => exportDiscountLedgerToCsv(filteredEntries, 'Stall_Member_Discount_Ledger')}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-slate-700 dark:text-slate-200 hover:text-amber-700 flex items-center gap-1.5 font-bold text-xs transition-colors shadow-xs"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-amber-600" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-1">
          <span className="text-[10px] font-mono text-slate-400 uppercase font-bold">Total Discount Given</span>
          <p className="font-bold text-emerald-600 font-mono text-lg">₹{totalDisc.toLocaleString('en-IN')}</p>
          <span className="text-[10px] text-slate-500 block">Across filtered events & members</span>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-1">
          <span className="text-[10px] font-mono text-slate-400 uppercase font-bold">Members Benefited</span>
          <p className="font-bold text-amber-600 font-mono text-lg">{uniqueMems} Members</p>
          <span className="text-[10px] text-slate-500 block">Stable unique member IDs</span>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-1">
          <span className="text-[10px] font-mono text-slate-400 uppercase font-bold">Events Tracked</span>
          <p className="font-bold text-indigo-600 font-mono text-lg">{uniqueEvts} Events</p>
          <span className="text-[10px] text-slate-500 block">Includes closed & ended events</span>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-1">
          <span className="text-[10px] font-mono text-slate-400 uppercase font-bold">Products Distributed</span>
          <p className="font-bold text-slate-900 dark:text-white font-mono text-lg">{totalQty} Units</p>
          <span className="text-[10px] text-slate-500 block">Original value: ₹{totalOrig.toLocaleString('en-IN')}</span>
        </div>
      </div>

      {/* Global Filter & Search Bar */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col md:flex-row gap-3 items-center justify-between">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 w-full">
          {/* Search Box */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder="Search member, SKU, product..."
              value={ledgerSearchQuery}
              onChange={e => setLedgerSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white"
            />
          </div>

          {/* Event Filter Dropdown */}
          <div>
            <select
              value={ledgerEventFilter}
              onChange={e => setLedgerEventFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              <option value="all">🌐 All Events (Active & Closed)</option>
              {Array.from(new Set(discountLedgerEntries.map(e => e.eventName))).map(evName => (
                <option key={evName} value={evName}>{evName}</option>
              ))}
            </select>
          </div>

          {/* Stall Member / Manager Filter Dropdown */}
          <div>
            <select
              value={ledgerManagerFilter}
              onChange={e => setLedgerManagerFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              <option value="all">👤 All Stall Members / Managers</option>
              {Array.from(new Set(discountLedgerEntries.map(e => e.memberName))).map(mName => (
                <option key={mName} value={mName}>{mName}</option>
              ))}
            </select>
          </div>

          {/* Category Filter Dropdown */}
          <div>
            <select
              value={ledgerCategoryFilter}
              onChange={e => setLedgerCategoryFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              <option value="all">🏷️ All Categories</option>
              {Array.from(new Set(discountLedgerEntries.map(e => e.category || 'General'))).map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
        </div>

        {(ledgerSearchQuery || ledgerEventFilter !== 'all' || ledgerManagerFilter !== 'all' || ledgerCategoryFilter !== 'all') && (
          <button
            onClick={resetFilters}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 font-bold text-xs flex items-center gap-1 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* View Mode Selector Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'all', label: 'Complete Ledger Transactions' },
          { id: 'member', label: 'Individual Member Ledger' },
          { id: 'event', label: 'Event-Wise Reports (Active & Closed)' },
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
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-400 font-mono text-[10px] uppercase border-y border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-3">Member Name & ID</th>
                  <th className="py-3 px-3">Event & Stall</th>
                  <th className="py-3 px-3">Product SKU & Name</th>
                  <th className="py-3 px-3">Category</th>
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
                {filteredEntries.map(entry => (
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
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
                        {entry.category || 'General'}
                      </span>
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
                {filteredEntries.length === 0 && (
                  <tr>
                    <td colSpan={12} className="py-8 text-center text-slate-400">
                      No matching discount ledger transactions found for the selected filters.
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
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row gap-4 items-center justify-between">
              <div>
                <h4 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono">Select Stall Member / Manager</h4>
                <p className="text-xs text-slate-400">View complete continuous discount history across all events (including closed ones).</p>
              </div>
              <select
                value={selectedLedgerMemberId}
                onChange={e => setSelectedLedgerMemberId(e.target.value)}
                className="px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white w-full sm:w-72"
              >
                <option value="">-- Choose Member / Manager --</option>
                {Array.from(new Set(filteredEntries.map(e => e.memberId))).map(memId => {
                  const memEntry = filteredEntries.find(e => e.memberId === memId);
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
              const memberEntries = filteredEntries.filter(e => e.memberId === selectedLedgerMemberId);
              const memberInfo = memberEntries[0];
              const totalEvents = new Set(memberEntries.map(e => e.eventId)).size;
              const totalProductsReceived = memberEntries.reduce((a, c) => a + c.allocatedQty, 0);
              const totalOrigVal = memberEntries.reduce((a, c) => a + c.totalOriginalValue, 0);
              const totalDiscGiven = memberEntries.reduce((a, c) => a + c.totalDiscountGiven, 0);
              const totalMemberVal = memberEntries.reduce((a, c) => a + c.totalDiscountedValue, 0);
              const avgDiscPct = totalOrigVal > 0 ? ((totalDiscGiven / totalOrigVal) * 100).toFixed(1) : '0';

              return (
                <div className="space-y-6">
                  <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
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

                  <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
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
                            <th className="py-3 px-3">Category</th>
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
                              <td className="py-3 px-3">
                                <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
                                  {entry.category || 'General'}
                                </span>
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
              Please select a stall member / manager from the dropdown above to inspect their permanent continuous discount ledger.
            </div>
          )}
        </div>
      )}

      {/* Mode 3: Event-Wise Report */}
      {ledgerReportMode === 'event' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <h4 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono">Event-Wise Discount Reports (Filtered)</h4>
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
                {Array.from(new Set(filteredEntries.map(e => e.eventId))).map(evId => {
                  const evEntries = filteredEntries.filter(e => e.eventId === evId);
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
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Mode 4: Monthly Report */}
      {ledgerReportMode === 'monthly' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <h4 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono">Monthly Discount Calculations (Filtered)</h4>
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
                {Array.from(new Set(filteredEntries.map(e => new Date(e.allocationDate).toLocaleString('en-IN', { month: 'long', year: 'numeric' })))).map(monthStr => {
                  const mEntries = filteredEntries.filter(e => new Date(e.allocationDate).toLocaleString('en-IN', { month: 'long', year: 'numeric' }) === monthStr);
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

      {/* Mode 5: Yearly Report & Rankings */}
      {ledgerReportMode === 'yearly' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <h4 className="font-bold text-sm text-slate-950 dark:text-white uppercase font-mono">Yearly Discount Calculations & Comparisons (Filtered)</h4>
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
                  {Array.from(new Set(filteredEntries.map(e => new Date(e.allocationDate).getFullYear()))).sort().reverse().map(yr => {
                    const yEntries = filteredEntries.filter(e => new Date(e.allocationDate).getFullYear() === yr);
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
        </div>
      )}
    </div>
  );
};
