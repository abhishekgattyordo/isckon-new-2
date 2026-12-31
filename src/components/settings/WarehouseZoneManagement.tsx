'use client';

import React, { useState, useMemo } from 'react';
import { useERP } from '../../context/ERPContext';
import { WarehouseRack, WarehouseZone } from '../../types';
import { calculateOverallOccupancy, isProductInZone } from '../../lib/warehouseUtils';
import { isSuperAdmin, isBranchAdmin } from '../../lib/authUtils';
import {
  Warehouse,
  Plus,
  Search,
  Layers,
  Thermometer,
  Building2,
  Package,
  Boxes,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  MapPin,
  Lock,
  Snowflake,
  X,
  Eye,
  ArrowLeft,
  Grid3X3,
  Check
} from 'lucide-react';

const STORAGE_TYPES = [
  {
    id: 'ambient',
    label: 'Ambient Room Temp',
    desc: 'Spiritual books, incenses, cloth & regular merchandise',
    icon: Thermometer,
    badgeColor: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
  },
  {
    id: 'cold',
    label: 'Cold Storage (2°C–8°C)',
    desc: 'Pure Cow Ghee, Sandalwood paste, sacred oils & prasadam',
    icon: Snowflake,
    badgeColor: 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800'
  },
  {
    id: 'secure_cage',
    label: 'Secure Vault & Brassware Cage',
    desc: 'Locked cage for Deity brass idols, silver lamps & high-value items',
    icon: Lock,
    badgeColor: 'bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800'
  },
  {
    id: 'quarantine',
    label: 'Quarantine & Inspection Bay',
    desc: 'Pending QC, damaged books return & vendor rejection hold',
    icon: AlertTriangle,
    badgeColor: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
  }
];

const PRESET_WAREHOUSES = [
  'Main Temple Store — Mayapur HQ',
  'Mayapur Central Godown',
  'Bengaluru Central Distribution Depot',
  'Sri Radha Vrindavan Hub',
  'Delhi Sri Sri Radha Parthasarathi Hub',
  'Festival Mobile Container Unit'
];

export const WarehouseZoneManagement: React.FC = () => {
  const {
    zones,
    fetchNextZoneCode,
    addZone,
    updateZone,
    deleteZone,
    addWarehouseRack,
    updateWarehouseRack,
    deleteWarehouseRack,
    products,
    batches,
    users,
    user,
    quickNotification
  } = useERP();

  const canManageWarehouses =
    isSuperAdmin(user) ||
    isBranchAdmin(user) ||
    (user?.role || '').toLowerCase().trim() === 'warehouse manager';

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedWarehouseFilter, setSelectedWarehouseFilter] = useState('all');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('table');

  // Modal & Details States
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isLoadingNextCode, setIsLoadingNextCode] = useState(false);
  const [nextCodeError, setNextCodeError] = useState<string | null>(null);
  const [isSubmittingZone, setIsSubmittingZone] = useState(false);
  const [editingZone, setEditingZone] = useState<WarehouseZone | null>(null);
  const [deletingZone, setDeletingZone] = useState<WarehouseZone | null>(null);
  const [inspectingZoneId, setInspectingZoneId] = useState<string | null>(null);

  const inspectingZone = useMemo(
    () => (inspectingZoneId ? zones.find(z => z.id === inspectingZoneId) || null : null),
    [zones, inspectingZoneId]
  );

  // Racks Draft State inside Create Warehouse Modal
  const [draftRacks, setDraftRacks] = useState<Array<{ tempId: string; name: string; code: string; description: string }>>([]);

  // Rack Management States inside Warehouse Details View
  const [isAddingRackInDetails, setIsAddingRackInDetails] = useState(false);
  const [newRackForm, setNewRackForm] = useState({ name: '', code: '', description: '' });
  const [editingRack, setEditingRack] = useState<WarehouseRack | null>(null);
  const [editRackForm, setEditRackForm] = useState({ name: '', code: '', description: '' });
  const [deletingRack, setDeletingRack] = useState<WarehouseRack | null>(null);
  const [isSubmittingRack, setIsSubmittingRack] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    warehouseName: 'Main Temple Store — Mayapur HQ',
    customWarehouseName: '',
    capacity: 2000,
    tempType: 'ambient' as WarehouseZone['tempType'],
    manager: 'Sri Rama Das',
    aislesCount: 4,
    shelvesPerAisle: 4,
    location: '',
    description: ''
  });

  // Calculate live occupancy and active products per zone & overall totals using shared batch-aware logic
  const occupancySummary = useMemo(() => {
    return calculateOverallOccupancy(zones, products, batches);
  }, [zones, products, batches]);

  const zoneStats = occupancySummary.byZoneId;

  // Unique list of warehouses
  const uniqueWarehouses = useMemo(() => {
    const set = new Set<string>();
    zones.forEach(z => {
      if (z.warehouseName) set.add(z.warehouseName);
    });
    PRESET_WAREHOUSES.forEach(w => set.add(w));
    return Array.from(set);
  }, [zones]);

  // Filtered zones
  const filteredZones = useMemo(() => {
    return zones.filter(zone => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        zone.name.toLowerCase().includes(q) ||
        zone.code.toLowerCase().includes(q) ||
        (zone.warehouseName && zone.warehouseName.toLowerCase().includes(q)) ||
        zone.manager.toLowerCase().includes(q) ||
        zone.description.toLowerCase().includes(q);

      const matchesWarehouse =
        selectedWarehouseFilter === 'all' || zone.warehouseName === selectedWarehouseFilter;

      const matchesType =
        selectedTypeFilter === 'all' || zone.tempType === selectedTypeFilter;

      return matchesSearch && matchesWarehouse && matchesType;
    });
  }, [zones, searchQuery, selectedWarehouseFilter, selectedTypeFilter]);

  // Fetch sequential backend zone code preview
  const loadNextZoneCode = async () => {
    setIsLoadingNextCode(true);
    setNextCodeError(null);
    const nextCode = await fetchNextZoneCode();
    if (nextCode) {
      setFormData(prev => ({ ...prev, code: nextCode }));
    } else {
      setNextCodeError('Could not fetch next Zone Code from PostgreSQL.');
    }
    setIsLoadingNextCode(false);
  };

  // Open Add Modal
  const handleOpenAdd = async () => {
    const nextIndex = zones.length + 1;
    const suffixChar = String.fromCharCode(64 + Math.min(26, nextIndex));

    setFormData({
      code: '',
      name: `Zone ${suffixChar} — General Literature Storage`,
      warehouseName: uniqueWarehouses[0] || 'Main Temple Store — Mayapur HQ',
      customWarehouseName: '',
      capacity: 2500,
      tempType: 'ambient',
      manager: users[0]?.name || 'Store Manager',
      aislesCount: 6,
      shelvesPerAisle: 4,
      location: 'Ground Floor, North Wing',
      description: 'Standard pallet and shelving storage for devotional goods.'
    });
    setDraftRacks([]);
    setIsAddModalOpen(true);
    await loadNextZoneCode();
  };

  // Draft Rack Helpers for Create Warehouse Form
  const handleAddDraftRack = () => {
    setDraftRacks(prev => {
      const nextNum = prev.length + 1;
      const padded = String(nextNum).padStart(2, '0');
      let candidateCode = `RACK-${padded}`;
      const existingCodes = new Set(prev.map(r => r.code.trim().toUpperCase()));
      let counter = nextNum;
      while (existingCodes.has(candidateCode)) {
        counter += 1;
        candidateCode = `RACK-${String(counter).padStart(2, '0')}`;
      }
      return [
        ...prev,
        {
          tempId: `draft-rack-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          name: `Rack ${String(counter).padStart(2, '0')}`,
          code: candidateCode,
          description: '',
        },
      ];
    });
  };

  const handleUpdateDraftRack = (tempId: string, field: 'name' | 'code' | 'description', value: string) => {
    setDraftRacks(prev =>
      prev.map(r =>
        r.tempId === tempId
          ? { ...r, [field]: field === 'code' ? value.toUpperCase() : value }
          : r
      )
    );
  };

  const handleRemoveDraftRack = (tempId: string) => {
    setDraftRacks(prev => prev.filter(r => r.tempId !== tempId));
  };

  const duplicateDraftRackCodes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of draftRacks) {
      const c = r.code.trim().toUpperCase();
      if (c) counts.set(c, (counts.get(c) || 0) + 1);
    }
    const dups = new Set<string>();
    for (const [c, cnt] of counts.entries()) {
      if (cnt > 1) dups.add(c);
    }
    return dups;
  }, [draftRacks]);

  // Open Edit Modal
  const handleOpenEdit = (zone: WarehouseZone) => {
    setEditingZone(zone);
    setFormData({
      code: zone.code,
      name: zone.name,
      warehouseName: zone.warehouseName || 'Main Temple Store — Mayapur HQ',
      customWarehouseName: '',
      capacity: zone.capacity,
      tempType: zone.tempType,
      manager: zone.manager,
      aislesCount: zone.aislesCount || 4,
      shelvesPerAisle: zone.shelvesPerAisle || 4,
      location: zone.location || '',
      description: zone.description || ''
    });
  };

  // Submit Add Zone (+ Racks atomically)
  const handleSubmitAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingZone || isLoadingNextCode) return;

    if (!formData.name.trim()) {
      quickNotification('Missing Fields', 'Please provide a valid warehouse / zone name.', 'alert');
      return;
    }

    // Validate draft racks
    const seenRackCodes = new Set<string>();
    const preparedRacks: Array<{ name: string; code: string; description?: string }> = [];
    for (let i = 0; i < draftRacks.length; i++) {
      const r = draftRacks[i];
      const rName = r.name.trim();
      const rCode = r.code.trim().toUpperCase();
      if (!rName) {
        quickNotification('Incomplete Rack', `Rack #${i + 1} is missing a Rack Name.`, 'alert');
        return;
      }
      if (!rCode) {
        quickNotification('Incomplete Rack', `Rack "${rName}" is missing a Rack Code.`, 'alert');
        return;
      }
      if (seenRackCodes.has(rCode)) {
        quickNotification('Duplicate Rack Code', `Rack Code "${rCode}" is duplicated. Each rack code must be unique within the warehouse.`, 'alert');
        return;
      }
      seenRackCodes.add(rCode);
      preparedRacks.push({
        name: rName,
        code: rCode,
        description: r.description.trim() || undefined,
      });
    }

    const finalWarehouse =
      formData.warehouseName === 'custom'
        ? formData.customWarehouseName.trim() || 'Custom Facility'
        : formData.warehouseName;

    setIsSubmittingZone(true);
    const created = await addZone({
      code: formData.code.trim().toUpperCase(),
      name: formData.name.trim(),
      warehouseName: finalWarehouse,
      capacity: Number(formData.capacity) || 1000,
      tempType: formData.tempType,
      manager: formData.manager.trim() || 'Store Manager',
      aislesCount: Number(formData.aislesCount) || 4,
      shelvesPerAisle: Number(formData.shelvesPerAisle) || 4,
      location: formData.location.trim(),
      description: formData.description.trim(),
      racks: preparedRacks,
    });
    setIsSubmittingZone(false);

    if (created) {
      setDraftRacks([]);
      setIsAddModalOpen(false);
    }
  };

  // Submit Edit Zone
  const handleSubmitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingZone || isSubmittingZone) return;

    if (!formData.name.trim()) {
      quickNotification('Missing Fields', 'Please provide a valid zone title / section name.', 'alert');
      return;
    }

    const finalWarehouse =
      formData.warehouseName === 'custom'
        ? formData.customWarehouseName.trim() || 'Custom Facility'
        : formData.warehouseName;

    setIsSubmittingZone(true);
    // Keep existing Zone Code immutable on edits
    const updated = await updateZone(editingZone.id, {
      name: formData.name.trim(),
      warehouseName: finalWarehouse,
      capacity: Number(formData.capacity) || 1000,
      tempType: formData.tempType,
      manager: formData.manager.trim(),
      aislesCount: Number(formData.aislesCount) || 4,
      shelvesPerAisle: Number(formData.shelvesPerAisle) || 4,
      location: formData.location.trim(),
      description: formData.description.trim()
    });
    setIsSubmittingZone(false);

    if (updated) {
      setEditingZone(null);
    }
  };

  // Confirm Delete
  const handleConfirmDelete = async () => {
    if (!deletingZone || isSubmittingZone) return;
    setIsSubmittingZone(true);
    const deleted = await deleteZone(deletingZone.id);
    setIsSubmittingZone(false);
    if (deleted && inspectingZoneId === deletingZone.id) {
      setInspectingZoneId(null);
    }
    setDeletingZone(null);
  };

  // Rack CRUD Handlers inside Warehouse Details View
  const handleOpenAddRackInDetails = () => {
    const existingRacks = inspectingZone?.racks || [];
    const nextNum = existingRacks.length + 1;
    let candidateCode = `RACK-${String(nextNum).padStart(2, '0')}`;
    const existingCodes = new Set(existingRacks.map(r => r.code.trim().toUpperCase()));
    let counter = nextNum;
    while (existingCodes.has(candidateCode)) {
      counter += 1;
      candidateCode = `RACK-${String(counter).padStart(2, '0')}`;
    }
    setNewRackForm({
      name: `Rack ${String(counter).padStart(2, '0')}`,
      code: candidateCode,
      description: '',
    });
    setEditingRack(null);
    setIsAddingRackInDetails(true);
  };

  const handleSaveNewRackInDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectingZone || isSubmittingRack) return;
    const cleanName = newRackForm.name.trim();
    const cleanCode = newRackForm.code.trim().toUpperCase();
    if (!cleanName || !cleanCode) {
      quickNotification('Missing Fields', 'Both Rack Name and Rack Code are required.', 'alert');
      return;
    }
    setIsSubmittingRack(true);
    const created = await addWarehouseRack(inspectingZone.id, {
      name: cleanName,
      code: cleanCode,
      description: newRackForm.description.trim() || undefined,
    });
    setIsSubmittingRack(false);
    if (created) {
      setIsAddingRackInDetails(false);
      setNewRackForm({ name: '', code: '', description: '' });
    }
  };

  const handleStartEditRack = (rack: WarehouseRack) => {
    setIsAddingRackInDetails(false);
    setEditingRack(rack);
    setEditRackForm({
      name: rack.name,
      code: rack.code,
      description: rack.description || '',
    });
  };

  const handleSaveEditRack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRack || isSubmittingRack) return;
    const cleanName = editRackForm.name.trim();
    const cleanCode = editRackForm.code.trim().toUpperCase();
    if (!cleanName || !cleanCode) {
      quickNotification('Missing Fields', 'Both Rack Name and Rack Code are required.', 'alert');
      return;
    }
    setIsSubmittingRack(true);
    const updated = await updateWarehouseRack(editingRack.id, {
      name: cleanName,
      code: cleanCode,
      description: editRackForm.description.trim(),
    });
    setIsSubmittingRack(false);
    if (updated) {
      setEditingRack(null);
    }
  };

  const handleConfirmDeleteRack = async () => {
    if (!inspectingZone || !deletingRack || isSubmittingRack) return;
    setIsSubmittingRack(true);
    const ok = await deleteWarehouseRack(inspectingZone.id, deletingRack.id);
    setIsSubmittingRack(false);
    if (ok) {
      setDeletingRack(null);
    }
  };

  // Total summary metrics synced with individual zone rows
  const totalCapacitySum = occupancySummary.totalCapacity;
  const totalUnitsStored = occupancySummary.totalUnitsStored;
  const overallOccupancy = occupancySummary.overallOccupancyPercent;
  const totalWarehousesCount = new Set(zones.map(z => z.warehouseName || 'Main')).size;

  return (
    <div className="space-y-6">
      {/* WAREHOUSE DETAILS VIEW */}
      {inspectingZone ? (
        <div className="space-y-6 animate-in fade-in duration-200">
          {(() => {
            const stats = zoneStats[inspectingZone.id] || { productCount: 0, totalUnits: 0, occupancyPercent: 0 };
            const typeConfig = STORAGE_TYPES.find(t => t.id === inspectingZone.tempType) || STORAGE_TYPES[0];
            const TypeIcon = typeConfig.icon;
            const zoneRacks = inspectingZone.racks || [];

            return (
              <>
                {/* Top Navigation & Warehouse Header */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-5 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setInspectingZoneId(null);
                        setIsAddingRackInDetails(false);
                        setEditingRack(null);
                      }}
                      className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 transition-colors cursor-pointer self-start"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>Back to Warehouses</span>
                    </button>

                    <div className="flex items-center gap-2">
                      {canManageWarehouses && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(inspectingZone)}
                            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-slate-700 dark:text-slate-200 hover:text-amber-700 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>Edit Warehouse</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleOpenAddRackInDetails}
                            className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-sm shadow-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Rack</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-black px-2.5 py-1 rounded-md bg-slate-900 text-white dark:bg-slate-800 dark:text-amber-400">
                          {inspectingZone.code}
                        </span>
                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border flex items-center gap-1 ${typeConfig.badgeColor}`}>
                          <TypeIcon className="w-3.5 h-3.5" />
                          <span>{typeConfig.label}</span>
                        </span>
                        {inspectingZone.branchName && (
                          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800">
                            {inspectingZone.branchName}
                          </span>
                        )}
                      </div>
                      <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white">
                        {inspectingZone.name}
                      </h2>
                      <p className="text-xs text-amber-700 dark:text-amber-400 font-semibold flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{inspectingZone.warehouseName || 'Main Temple Store'}</span>
                        {inspectingZone.location && (
                          <>
                            <span className="text-slate-300 dark:text-slate-700">•</span>
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="text-slate-500 dark:text-slate-400 font-normal">{inspectingZone.location}</span>
                          </>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
                        {inspectingZone.description || 'No operational description provided.'}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 shrink-0">
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                        <span className="text-[10px] font-mono uppercase text-slate-400 block">Supervisor</span>
                        <span className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 block">{inspectingZone.manager}</span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                        <span className="text-[10px] font-mono uppercase text-slate-400 block">Occupancy</span>
                        <span className="text-xs font-bold font-mono text-slate-900 dark:text-white mt-0.5 block">
                          {stats.totalUnits.toLocaleString()} / {inspectingZone.capacity.toLocaleString()} ({stats.occupancyPercent}%)
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/40 col-span-2 sm:col-span-1">
                        <span className="text-[10px] font-mono uppercase text-amber-700 dark:text-amber-400 block">Configured Racks</span>
                        <span className="text-sm font-black font-mono text-amber-900 dark:text-amber-200 mt-0.5 block">
                          {zoneRacks.length} {zoneRacks.length === 1 ? 'Rack' : 'Racks'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* RACKS MANAGEMENT SECTION IN WAREHOUSE DETAILS */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-5 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-500/20">
                        <Grid3X3 className="w-4.5 h-4.5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                          Warehouse Racks ({zoneRacks.length})
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          Manage storage racks, unique rack codes, and shelf descriptions inside {inspectingZone.name}.
                        </p>
                      </div>
                    </div>

                    {canManageWarehouses && !isAddingRackInDetails && (
                      <button
                        type="button"
                        onClick={handleOpenAddRackInDetails}
                        className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Rack</span>
                      </button>
                    )}
                  </div>

                  {/* Inline Add Rack Form */}
                  {isAddingRackInDetails && canManageWarehouses && (
                    <form
                      onSubmit={handleSaveNewRackInDetails}
                      className="p-4 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                          Add New Rack to {inspectingZone.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsAddingRackInDetails(false)}
                          className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                            Rack Name *
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. Rack A1 — Hardcover Books"
                            value={newRackForm.name}
                            onChange={(e) => setNewRackForm(prev => ({ ...prev, name: e.target.value }))}
                            className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                            Rack Code * (Unique)
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. RACK-01"
                            value={newRackForm.code}
                            onChange={(e) => setNewRackForm(prev => ({ ...prev, code: e.target.value.toUpperCase() }))}
                            className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold uppercase text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                            Description (Optional)
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Top 4 shelves for Gita editions"
                            value={newRackForm.description}
                            onChange={(e) => setNewRackForm(prev => ({ ...prev, description: e.target.value }))}
                            className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setIsAddingRackInDetails(false)}
                          disabled={isSubmittingRack}
                          className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmittingRack}
                          className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{isSubmittingRack ? 'Saving Rack...' : 'Save Rack'}</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Racks Table / Empty State */}
                  {zoneRacks.length === 0 ? (
                    <div className="p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-2">
                      <Grid3X3 className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        No racks configured for this warehouse yet
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Click &ldquo;Add Rack&rdquo; to register storage racks and unique rack codes for {inspectingZone.name}.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200/80 dark:border-slate-800 rounded-xl">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200/80 dark:border-slate-800 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                          <tr>
                            <th className="py-3 px-4">Rack Code</th>
                            <th className="py-3 px-4">Rack Name</th>
                            <th className="py-3 px-4">Description</th>
                            {canManageWarehouses && <th className="py-3 px-4 text-right">Actions</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                          {zoneRacks.map(rack => {
                            const isEditingThis = editingRack?.id === rack.id;
                            return isEditingThis ? (
                              <tr key={rack.id} className="bg-amber-50/40 dark:bg-amber-950/10">
                                <td className="py-2.5 px-4">
                                  <input
                                    type="text"
                                    required
                                    value={editRackForm.code}
                                    onChange={(e) => setEditRackForm(prev => ({ ...prev, code: e.target.value.toUpperCase() }))}
                                    className="w-full py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-mono font-bold uppercase text-slate-900 dark:text-white"
                                  />
                                </td>
                                <td className="py-2.5 px-4">
                                  <input
                                    type="text"
                                    required
                                    value={editRackForm.name}
                                    onChange={(e) => setEditRackForm(prev => ({ ...prev, name: e.target.value }))}
                                    className="w-full py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-bold text-slate-900 dark:text-white"
                                  />
                                </td>
                                <td className="py-2.5 px-4">
                                  <input
                                    type="text"
                                    value={editRackForm.description}
                                    onChange={(e) => setEditRackForm(prev => ({ ...prev, description: e.target.value }))}
                                    placeholder="Optional description"
                                    className="w-full py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs text-slate-900 dark:text-white"
                                  />
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={handleSaveEditRack}
                                      disabled={isSubmittingRack}
                                      className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                    >
                                      {isSubmittingRack ? 'Saving...' : 'Save'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingRack(null)}
                                      disabled={isSubmittingRack}
                                      className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-bold cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ) : (
                              <tr key={rack.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                                <td className="py-3 px-4 font-mono font-bold">
                                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-amber-400">
                                    {rack.code}
                                  </span>
                                </td>
                                <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                                  {rack.name}
                                </td>
                                <td className="py-3 px-4 text-slate-500 dark:text-slate-400">
                                  {rack.description || '—'}
                                </td>
                                {canManageWarehouses && (
                                  <td className="py-3 px-4 text-right">
                                    <div className="flex items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => handleStartEditRack(rack)}
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors cursor-pointer"
                                        title="Edit rack"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setDeletingRack(rack)}
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                        title="Delete rack"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            );
          })()}
        </div>
      ) : (
      <>
      {/* Top Header & Action Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-widest">
            <Warehouse className="w-4 h-4" />
            <span>Facility & Storage Infrastructure</span>
          </div>
          <h2 className="text-xl font-bold font-display tracking-tight text-slate-900 dark:text-white uppercase mt-1">
            Warehouse & Storage Zones Configuration
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Configure godowns, secondary distribution hubs, temperature classifications, storage zones, and racks.
          </p>
        </div>

        {canManageWarehouses && (
          <button
            type="button"
            onClick={handleOpenAdd}
            className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 active:scale-95 text-white text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 cursor-pointer self-start sm:self-auto shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Warehouse / Storage Zone</span>
          </button>
        )}
      </div>

      {/* KPI Stats Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-4.5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
              Warehouses & Hubs
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black font-display text-slate-900 dark:text-white">
              {totalWarehousesCount}
            </span>
            <span className="text-[11px] font-medium text-slate-400">Facilities Active</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-4.5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
              Total Storage Zones
            </span>
            <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black font-display text-slate-900 dark:text-white">
              {zones.length}
            </span>
            <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
              {zones.filter(z => z.tempType === 'cold').length} Cold / {zones.filter(z => z.tempType === 'secure_cage').length} Vault
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-4.5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
              Total Pallet / Unit Capacity
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Boxes className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black font-display text-slate-900 dark:text-white">
              {totalCapacitySum.toLocaleString()}
            </span>
            <span className="text-[11px] font-medium text-slate-400">Slots Configured</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-4.5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
              Overall Space Occupancy
            </span>
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-black font-display text-slate-900 dark:text-white">
              {overallOccupancy}%
            </span>
            <span className="text-[11px] font-mono font-bold text-slate-500">
              {totalUnitsStored.toLocaleString()} units stored
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                overallOccupancy > 85 ? 'bg-rose-500' : overallOccupancy > 60 ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.min(100, overallOccupancy)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-3.5 shadow-xs">
        <div className="flex flex-1 items-center gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search zones by title, code (ZA-01), warehouse or manager..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
            />
          </div>

          {/* Warehouse Facility Filter */}
          <select
            value={selectedWarehouseFilter}
            onChange={(e) => setSelectedWarehouseFilter(e.target.value)}
            className="py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 cursor-pointer font-medium"
          >
            <option value="all">All Warehouses ({uniqueWarehouses.length})</option>
            {uniqueWarehouses.map(w => (
              <option key={w} value={w}>{w}</option>
            ))}
          </select>

          {/* Storage Type Filter */}
          <select
            value={selectedTypeFilter}
            onChange={(e) => setSelectedTypeFilter(e.target.value)}
            className="py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 cursor-pointer font-medium hidden md:block"
          >
            <option value="all">All Storage Types</option>
            <option value="ambient">Ambient Room Temp</option>
            <option value="cold">Cold Storage (2°C–8°C)</option>
            <option value="secure_cage">Locked Secure Vault</option>
            <option value="quarantine">Quarantine & Returns</option>
          </select>
        </div>

        {/* View Toggle */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl self-end sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Grid Cards
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              viewMode === 'table'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Data Table
          </button>
        </div>
      </div>

      {/* Grid Cards View */}
      {viewMode === 'grid' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredZones.map(zone => {
            const stats = zoneStats[zone.id] || { productCount: 0, totalUnits: 0, occupancyPercent: 0 };
            const typeConfig = STORAGE_TYPES.find(t => t.id === zone.tempType) || STORAGE_TYPES[0];
            const TypeIcon = typeConfig.icon;

            return (
              <div
                key={zone.id}
                className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl p-5 shadow-xs hover:border-amber-500/40 transition-all flex flex-col justify-between group relative"
              >
                <div>
                  {/* Top line with Code & Type Badge */}
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-black px-2.5 py-0.5 rounded-md bg-slate-900 text-white dark:bg-slate-800 dark:text-amber-400">
                          {zone.code}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 ${typeConfig.badgeColor}`}>
                          <TypeIcon className="w-3 h-3" />
                          <span>{typeConfig.label.split(' ')[0]}</span>
                        </span>
                      </div>
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white mt-1.5 leading-snug">
                        {zone.name}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => setInspectingZoneId(zone.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors cursor-pointer"
                        title="View warehouse details & racks"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {canManageWarehouses && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(zone)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors cursor-pointer"
                            title="Edit storage zone configuration"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingZone(zone)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title="Delete storage zone"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Warehouse Facility Tag */}
                  <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400 font-semibold bg-amber-50/60 dark:bg-amber-950/20 px-2.5 py-1 rounded-lg mb-3 border border-amber-200/50 dark:border-amber-900/30">
                    <Building2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{zone.warehouseName || 'Main Temple Store — Mayapur HQ'}</span>
                  </div>

                  {/* Description */}
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mb-4 leading-relaxed">
                    {zone.description || 'No specific operational notes defined.'}
                  </p>

                  {/* Supervisor & Racks summary */}
                  <div className="grid grid-cols-2 gap-2 mb-4 text-[11px]">
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800/60">
                      <span className="text-slate-400 block text-[10px] uppercase font-mono">Supervisor</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200 truncate block">
                        {zone.manager}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectingZoneId(zone.id)}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800/60 hover:border-amber-400/60 text-left transition-colors cursor-pointer"
                    >
                      <span className="text-slate-400 block text-[10px] uppercase font-mono">Racks</span>
                      <span className="font-bold text-amber-700 dark:text-amber-400 truncate block">
                        {(zone.racks || []).length} {(zone.racks || []).length === 1 ? 'Rack' : 'Racks'} →
                      </span>
                    </button>
                  </div>
                </div>

                {/* Capacity & Live Inventory Progress */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400 font-medium">Occupancy</span>
                    <span className="font-bold text-slate-900 dark:text-white font-mono">
                      {stats.totalUnits.toLocaleString()} / {zone.capacity.toLocaleString()} slots ({stats.occupancyPercent}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        stats.occupancyPercent > 85 ? 'bg-rose-500' : stats.occupancyPercent > 60 ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${stats.occupancyPercent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                    <span>{stats.productCount} SKUs Stored</span>
                    <span>{zone.capacity - stats.totalUnits > 0 ? `${(zone.capacity - stats.totalUnits).toLocaleString()} slots free` : 'Capacity Full'}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Data Table View */}
      {viewMode === 'table' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200/80 dark:border-slate-800/80 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Zone & Description</th>
                  <th className="py-3 px-4">Facility Warehouse</th>
                  <th className="py-3 px-4">Storage Climate</th>
                  <th className="py-3 px-4">Racks</th>
                  <th className="py-3 px-4">Supervisor</th>
                  <th className="py-3 px-4">Capacity & Occupancy</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {filteredZones.map(zone => {
                  const stats = zoneStats[zone.id] || { productCount: 0, totalUnits: 0, occupancyPercent: 0 };
                  const typeConfig = STORAGE_TYPES.find(t => t.id === zone.tempType) || STORAGE_TYPES[0];
                  const rackCount = (zone.racks || []).length;

                  return (
                    <tr key={zone.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900 dark:text-white">
                        <span className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                          {zone.code}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => setInspectingZoneId(zone.id)}
                          className="font-bold text-slate-900 dark:text-white hover:text-amber-600 dark:hover:text-amber-400 text-left cursor-pointer"
                        >
                          {zone.name}
                        </button>
                        <p className="text-[11px] text-slate-400 truncate max-w-xs">{zone.description || '—'}</p>
                      </td>
                      <td className="py-3.5 px-4 font-medium text-amber-700 dark:text-amber-400">
                        {zone.warehouseName || 'Main Temple Store — Mayapur HQ'}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${typeConfig.badgeColor}`}>
                          {typeConfig.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => setInspectingZoneId(zone.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/50 text-[11px] font-bold hover:bg-amber-100 dark:hover:bg-amber-950/60 transition-colors cursor-pointer"
                        >
                          <Grid3X3 className="w-3 h-3" />
                          <span>{rackCount} {rackCount === 1 ? 'Rack' : 'Racks'}</span>
                        </button>
                      </td>
                      <td className="py-3.5 px-4 font-medium text-slate-700 dark:text-slate-300">
                        {zone.manager}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="w-32 space-y-1">
                          <div className="flex justify-between text-[10px] font-mono">
                            <span>{stats.totalUnits} / {zone.capacity}</span>
                            <span className="font-bold">{stats.occupancyPercent}%</span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${
                                stats.occupancyPercent > 85 ? 'bg-rose-500' : stats.occupancyPercent > 60 ? 'bg-amber-500' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${stats.occupancyPercent}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectingZoneId(zone.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors cursor-pointer"
                            title="View warehouse details & manage racks"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canManageWarehouses && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(zone)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors cursor-pointer"
                                title="Edit warehouse"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingZone(zone)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                title="Delete warehouse"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </>
      )}

      {/* ADD NEW ZONE / WAREHOUSE MODAL */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-500/20">
                  <Warehouse className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[11px] text-slate-400 font-mono">
                    PHYSICAL GODOWN & INVENTORY PLACEMENT CONFIGURATION
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitAdd} className="space-y-4">
              {/* Facility Selection */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Warehouse Facility / Godown Location *
                </label>
                <select
                  value={formData.warehouseName}
                  onChange={(e) => setFormData(prev => ({ ...prev, warehouseName: e.target.value }))}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                >
                  {uniqueWarehouses.map(w => (
                    <option key={w} value={w}>{w}</option>
                  ))}
                  <option value="custom">+ Create New Warehouse Facility Name...</option>
                </select>
              </div>

              {formData.warehouseName === 'custom' && (
                <div className="space-y-1.5 p-3 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-800/40 animate-in fade-in">
                  <label className="block text-xs font-bold text-amber-900 dark:text-amber-200">
                    New Warehouse / Godown Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Vrindavan Ashram Distribution Depot"
                    value={formData.customWarehouseName}
                    onChange={(e) => setFormData(prev => ({ ...prev, customWarehouseName: e.target.value }))}
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              )}

              {/* Code & Title */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Zone Code *
                    </label>
                    <span className="text-[10px] font-mono font-semibold text-amber-600 dark:text-amber-400">
                      Auto-generated
                    </span>
                  </div>
                  <input
                    type="text"
                    readOnly
                    aria-readonly="true"
                    placeholder="ZONE-001"
                    value={isLoadingNextCode ? 'Generating...' : formData.code}
                    title="Sequential Zone Code generated automatically by backend"
                    className="w-full py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 text-xs font-mono font-bold text-slate-600 dark:text-slate-300 uppercase cursor-not-allowed select-none focus:outline-none"
                  />
                  {nextCodeError && (
                    <div className="flex items-center justify-between gap-2 text-[10px] text-rose-600 dark:text-rose-400">
                      <span>{nextCodeError}</span>
                      <button
                        type="button"
                        onClick={loadNextZoneCode}
                        className="underline font-bold hover:text-rose-700 cursor-pointer shrink-0"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Zone Title / Section Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Zone E — Festival Stalls & Prasadam Hub"
                    value={formData.name}
                    onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Capacity */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Pallet / Unit Capacity Limit *
                </label>
                <input
                  type="number"
                  required
                  min={100}
                  max={50000}
                  value={formData.capacity}
                  onChange={(e) => setFormData(prev => ({ ...prev, capacity: Number(e.target.value) }))}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              {/* Supervisor */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Zone Supervisor *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Staff Manager Name"
                  value={formData.manager}
                  onChange={(e) => setFormData(prev => ({ ...prev, manager: e.target.value }))}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Zone Description & Goods Handled
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Storage for translated sets of Bhagavad-gita As It Is, prasadam gift boxes, and deity paraphernalia."
                  value={formData.description}
                  onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                  className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 resize-none"
                />
              </div>

              {/* RACKS SECTION INSIDE CREATE WAREHOUSE FORM */}
              <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Grid3X3 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <span>Racks ({draftRacks.length})</span>
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      Optionally create racks for this warehouse now. All racks save automatically with the warehouse.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddDraftRack}
                    className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Rack</span>
                  </button>
                </div>

                {draftRacks.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-950/50 border border-dashed border-slate-200 dark:border-slate-800 text-center text-[11px] text-slate-400">
                    No racks added yet. Click <strong className="text-slate-600 dark:text-slate-300">&ldquo;Add Rack&rdquo;</strong> to add storage racks while creating this warehouse.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                    {draftRacks.map((rack, idx) => {
                      const normCode = rack.code.trim().toUpperCase();
                      const isDup = Boolean(normCode && duplicateDraftRackCodes.has(normCode));
                      return (
                        <div
                          key={rack.tempId}
                          className={`p-3 rounded-xl border space-y-2.5 ${
                            isDup
                              ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-300 dark:border-rose-800'
                              : 'bg-slate-50 dark:bg-slate-950/70 border-slate-200/80 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-mono font-bold uppercase text-slate-400">
                              Rack #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveDraftRack(rack.tempId)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700 dark:text-rose-400 cursor-pointer"
                              title="Remove rack"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div className="space-y-1">
                              <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400">
                                Rack Name *
                              </label>
                              <input
                                type="text"
                                required
                                placeholder="e.g. Rack A1"
                                value={rack.name}
                                onChange={(e) => handleUpdateDraftRack(rack.tempId, 'name', e.target.value)}
                                className="w-full py-2 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400">
                                Rack Code *
                              </label>
                              <input
                                type="text"
                                required
                                placeholder="e.g. RACK-01"
                                value={rack.code}
                                onChange={(e) => handleUpdateDraftRack(rack.tempId, 'code', e.target.value)}
                                className={`w-full py-2 px-2.5 rounded-lg bg-white dark:bg-slate-900 border text-xs font-mono font-bold uppercase text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                                  isDup
                                    ? 'border-rose-400 focus:ring-rose-500'
                                    : 'border-slate-200 dark:border-slate-700 focus:ring-amber-500'
                                }`}
                              />
                              {isDup && (
                                <p className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold">
                                  Duplicate rack code
                                </p>
                              )}
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400">
                                Description (Optional)
                              </label>
                              <input
                                type="text"
                                placeholder="Optional notes..."
                                value={rack.description}
                                onChange={(e) => handleUpdateDraftRack(rack.tempId, 'description', e.target.value)}
                                className="w-full py-2 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Modal Actions */}
              <div className="flex gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  disabled={isSubmittingZone}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingZone || isLoadingNextCode || duplicateDraftRackCodes.size > 0}
                  className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-md shadow-amber-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {isSubmittingZone
                      ? 'Saving...'
                      : draftRacks.length > 0
                      ? `Create Warehouse & ${draftRacks.length} Rack${draftRacks.length > 1 ? 's' : ''}`
                      : 'Create Storage Zone'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT ZONE MODAL */}
      {editingZone && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 sm:p-8 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-500/20">
                  <Edit2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-white">
                    Edit Storage Zone Configuration
                  </h3>
                  <p className="text-[11px] text-slate-400 font-mono">
                    ZONE {editingZone.code} • {editingZone.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingZone(null)}
                className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitEdit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Warehouse Facility / Godown Location *
                </label>
                <select
                  value={formData.warehouseName}
                  onChange={(e) => setFormData(prev => ({ ...prev, warehouseName: e.target.value }))}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                >
                  {uniqueWarehouses.map(w => (
                    <option key={w} value={w}>{w}</option>
                  ))}
                  <option value="custom">+ Create New Warehouse Facility Name...</option>
                </select>
              </div>

              {formData.warehouseName === 'custom' && (
                <div className="space-y-1.5 p-3 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-800/40">
                  <label className="block text-xs font-bold text-amber-900 dark:text-amber-200">
                    New Warehouse / Godown Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Vrindavan Ashram Distribution Depot"
                    value={formData.customWarehouseName}
                    onChange={(e) => setFormData(prev => ({ ...prev, customWarehouseName: e.target.value }))}
                    className="w-full py-2 px-3 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Zone Code *
                    </label>
                    <span className="text-[10px] font-mono text-slate-400">
                      Locked
                    </span>
                  </div>
                  <input
                    type="text"
                    readOnly
                    aria-readonly="true"
                    value={formData.code}
                    title="Zone Code cannot be modified"
                    className="w-full py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 text-xs font-mono font-bold text-slate-600 dark:text-slate-300 uppercase cursor-not-allowed select-none focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Zone Title / Section Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Storage Climate & Security *
                  </label>
                  <select
                    value={formData.tempType}
                    onChange={(e) => setFormData(prev => ({ ...prev, tempType: e.target.value as any }))}
                    className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {STORAGE_TYPES.map(t => (
                      <option key={t.id} value={t.id}>{t.label}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Pallet / Unit Capacity Limit *
                  </label>
                  <input
                    type="number"
                    required
                    min={100}
                    max={50000}
                    value={formData.capacity}
                    onChange={(e) => setFormData(prev => ({ ...prev, capacity: Number(e.target.value) }))}
                    className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Zone Supervisor *
                </label>
                <input
                  type="text"
                  required
                  value={formData.manager}
                  onChange={(e) => setFormData(prev => ({ ...prev, manager: e.target.value }))}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Zone Description & Goods Handled
                </label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                  className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white resize-none"
                />
              </div>

              <div className="flex gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingZone(null)}
                  disabled={isSubmittingZone}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingZone}
                  className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-md shadow-amber-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isSubmittingZone ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deletingZone && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 sm:p-7 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center border border-rose-500/20 mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Delete Storage Zone "{deletingZone.name}"?
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Are you sure you want to remove zone <strong>{deletingZone.code}</strong> from <strong>{deletingZone.warehouseName}</strong>?
              </p>
            </div>

            {/* Inventory warning if items are mapped */}
            {(() => {
              const count = products.filter(
                p => isProductInZone(p, deletingZone, zones, batches)
              ).length;
              if (count > 0) {
                return (
                  <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 rounded-xl space-y-1">
                    <p className="font-bold">Cannot delete active zone:</p>
                    <p>{count} catalog products are currently mapped to this zone. Please reassign products to another zone before deleting.</p>
                  </div>
                );
              }
              return (
                <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-600 dark:text-slate-400">
                  This zone currently has no assigned products and can be safely removed.
                </div>
              );
            })()}

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeletingZone(null)}
                disabled={isSubmittingZone}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isSubmittingZone}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-md shadow-rose-500/20 transition-all cursor-pointer disabled:opacity-50"
              >
                {isSubmittingZone ? 'Moving to Bin...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE RACK CONFIRMATION MODAL */}
      {deletingRack && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center border border-rose-500/20 mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="text-center space-y-1">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Delete Rack &ldquo;{deletingRack.name}&rdquo;?
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Are you sure you want to remove rack <strong className="font-mono">{deletingRack.code}</strong> from this warehouse?
              </p>
            </div>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeletingRack(null)}
                disabled={isSubmittingRack}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteRack}
                disabled={isSubmittingRack}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-md shadow-rose-500/20 transition-all cursor-pointer disabled:opacity-50"
              >
                {isSubmittingRack ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
