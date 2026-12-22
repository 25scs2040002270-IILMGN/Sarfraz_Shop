import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Edit3,
  History,
  Package,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import { formatINR, formatNumber } from '../lib/format';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { CustomDropdownSelect } from '../components/common/CustomDropdownSelect';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import type {
  DropdownCatalog,
  DropdownOption,
  InventoryHistoryRecord,
  InventoryItemRecord,
  JobServiceOption,
} from '../types';

export function InventoryPage() {
  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [summary, setSummary] = useState({ totalProducts: 0, totalUnits: 0, lowStockCount: 0 });
  const [dropdowns, setDropdowns] = useState<DropdownCatalog | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState('');
  const [filterBrandId, setFilterBrandId] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Add / Edit Product Form
  const [showForm, setShowForm] = useState(false);
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [tyreNumber, setTyreNumber] = useState('');
  const [itemKind, setItemKind] = useState<'tyre' | 'tube' | 'repair_material' | 'other'>('tyre');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [brandId, setBrandId] = useState<number | null>(null);
  const [tyreTypeId, setTyreTypeId] = useState<number | null>(null);
  const [sizeId, setSizeId] = useState<number | null>(null);
  const [unit, setUnit] = useState('pcs');
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [quantityOnHand, setQuantityOnHand] = useState('0');
  const [lowStockThreshold, setLowStockThreshold] = useState('');
  const [storageLocation, setStorageLocation] = useState('');
  const [notes, setNotes] = useState('');

  // Manual Stock Adjustment Modal
  const [adjustItem, setAdjustItem] = useState<InventoryItemRecord | null>(null);
  const [adjustMode, setAdjustMode] = useState<'increase' | 'decrease' | 'set'>('increase');
  const [adjustQty, setAdjustQty] = useState('1');
  const [adjustNotes, setAdjustNotes] = useState('');

  // Inventory History Modal
  const [historyTitle, setHistoryTitle] = useState<string | null>(null);
  const [historyRecords, setHistoryRecords] = useState<InventoryHistoryRecord[]>([]);
  const [confirmDeleteItem, setConfirmDeleteItem] =
    useState<InventoryItemRecord | null>(null);

  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (filterCategoryId) params.set('categoryId', filterCategoryId);
      if (filterBrandId) params.set('brandId', filterBrandId);
      if (lowStockOnly) params.set('lowStockOnly', 'true');

      const [invRes, ddRes] = await Promise.all([
        apiRequest<{
          items: InventoryItemRecord[];
          summary: { totalProducts: number; totalUnits: number; lowStockCount: number };
        }>(`/inventory?${params.toString()}`),
        apiRequest<DropdownCatalog>('/settings/dropdowns'),
      ]);
      setItems(invRes.items);
      setSummary(invRes.summary);
      setDropdowns(ddRes);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load inventory.',
      });
    } finally {
      setLoading(false);
    }
  }, [searchQuery, filterCategoryId, filterBrandId, lowStockOnly]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function handleOptionCreated(
    kind: 'categories' | 'brands' | 'types' | 'sizes' | 'job-types',
    option: DropdownOption | JobServiceOption
  ) {
    setDropdowns((prev) => {
      if (!prev) return prev;
      if (kind === 'categories') return { ...prev, categories: [...prev.categories, option] };
      if (kind === 'brands') return { ...prev, brands: [...prev.brands, option] };
      if (kind === 'types') return { ...prev, types: [...prev.types, option] };
      if (kind === 'sizes') return { ...prev, sizes: [...prev.sizes, option] };
      return prev;
    });
  }

  function resetForm() {
    setEditingProductId(null);
    setName('');
    setSku('');
    setTyreNumber('');
    setItemKind('tyre');
    setCategoryId(null);
    setBrandId(null);
    setTyreTypeId(null);
    setSizeId(null);
    setUnit('pcs');
    setPurchasePrice('0');
    setSellingPrice('0');
    setQuantityOnHand('0');
    setLowStockThreshold('');
    setStorageLocation('');
    setNotes('');
  }

  function startEdit(item: InventoryItemRecord) {
    setEditingProductId(item.productId);
    setName(item.name);
    setSku(item.sku);
    setTyreNumber(item.tyreNumber);
    setItemKind(item.itemKind);
    setCategoryId(item.categoryId);
    setBrandId(item.brandId);
    setTyreTypeId(item.tyreTypeId);
    setSizeId(item.sizeId);
    setUnit(item.unit);
    setPurchasePrice(String(item.purchasePrice));
    setSellingPrice(String(item.sellingPrice));
    setQuantityOnHand(String(item.quantityOnHand));
    setLowStockThreshold(
      item.lowStockThreshold !== null ? String(item.lowStockThreshold) : ''
    );
    setStorageLocation(item.storageLocation);
    setNotes(item.notes);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSaveProduct(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const basePayload = {
        name: name.trim(),
        sku: sku.trim(),
        tyreNumber: tyreNumber.trim(),
        itemKind,
        categoryId,
        brandId,
        tyreTypeId,
        sizeId,
        unit: unit.trim() || 'pcs',
        costPrice: Number(purchasePrice || 0),
        sellingPrice: Number(sellingPrice || 0),
        lowStockThreshold: lowStockThreshold === '' ? null : Number(lowStockThreshold),
        storageLocation: storageLocation.trim(),
        notes: notes.trim(),
      };

      if (editingProductId) {
        const res = await apiRequest<{ message: string }>(`/inventory/${editingProductId}`, {
          method: 'PUT',
          body: JSON.stringify(basePayload),
        });
        setBanner({ type: 'success', text: res.message });
      } else {
        const res = await apiRequest<{ message: string }>('/inventory', {
          method: 'POST',
          body: JSON.stringify({
            ...basePayload,
            quantityOnHand: Number(quantityOnHand || 0),
          }),
        });
        setBanner({ type: 'success', text: res.message });
      }

      resetForm();
      setShowForm(false);
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to save product.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleStockAdjustment(e: FormEvent) {
    e.preventDefault();
    if (!adjustItem) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await apiRequest<{
        message: string;
        previousQuantity: number;
        newQuantity: number;
      }>(`/inventory/${adjustItem.productId}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          mode: adjustMode,
          quantity: Number(adjustQty),
          notes: adjustNotes.trim(),
        }),
      });
      setBanner({
        type: 'success',
        text: `${adjustItem.name}: stock updated from ${res.previousQuantity} to ${res.newQuantity}.`,
      });
      setAdjustItem(null);
      setAdjustNotes('');
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Stock adjustment failed.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteProduct(item: InventoryItemRecord) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>(`/inventory/${item.productId}`, {
        method: 'DELETE',
      });
      setBanner({ type: 'success', text: res.message });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Cannot delete product.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function openHistory(productId?: number, productName?: string) {
    try {
      const url = productId ? `/inventory/${productId}/history` : '/inventory/history';
      const res = await apiRequest<{ history: InventoryHistoryRecord[] }>(url);
      setHistoryRecords(res.history);
      setHistoryTitle(productName ? `Stock History: ${productName}` : 'All Inventory Stock History');
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to load stock history.',
      });
    }
  }

  if (loading && !dropdowns) {
    return <LoadingSpinner label="Loading inventory management..." />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Inventory Management</h2>
          <p className="text-sm text-slate-500">
            100% manual stock control — billing and purchases never auto-modify stock
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void openHistory()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <History className="h-4 w-4" />
            Stock History
          </button>
          <button
            type="button"
            onClick={() => {
              if (showForm && !editingProductId) {
                setShowForm(false);
              } else {
                resetForm();
                setShowForm(true);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        </div>
      </div>

      {/* Low Stock Alert Banner */}
      {summary.lowStockCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-900">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
            <div>
              <strong className="font-bold">LOW STOCK ALERT:</strong>{' '}
              {summary.lowStockCount} product{summary.lowStockCount === 1 ? '' : 's'} at or
              below minimum stock threshold.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLowStockOnly((v) => !v)}
            className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 self-start sm:self-auto"
          >
            {lowStockOnly ? 'Show All Products' : 'View Low-Stock Items'}
          </button>
        </div>
      )}

      {banner && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm font-medium ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{banner.text}</span>
        </div>
      )}

      {/* Add / Edit Product Form */}
      {showForm && dropdowns && (
        <form
          onSubmit={handleSaveProduct}
          className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-base font-semibold text-slate-900">
              {editingProductId ? 'Edit Product & Threshold' : 'Add New Product / Shop Item'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="rounded-md p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Product Name <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., MRF Nylogrip Zapper / Patch Kit / Tube"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Item Kind
              </label>
              <select
                value={itemKind}
                onChange={(e) =>
                  setItemKind(
                    e.target.value as 'tyre' | 'tube' | 'repair_material' | 'other'
                  )
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              >
                <option value="tyre">Tyre</option>
                <option value="tube">Tube / Valve</option>
                <option value="repair_material">Repair Material / Patch</option>
                <option value="other">Other Shop Item</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tyre Number (Optional)
              </label>
              <input
                type="text"
                value={tyreNumber}
                onChange={(e) => setTyreNumber(e.target.value)}
                placeholder="Serial / ID"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            <CustomDropdownSelect
              label="Tyre Category"
              kind="categories"
              options={dropdowns.categories}
              value={categoryId}
              onChange={(id) => setCategoryId(id)}
              onOptionCreated={handleOptionCreated}
              placeholder="Select category..."
            />

            <CustomDropdownSelect
              label="Tyre Brand"
              kind="brands"
              options={dropdowns.brands}
              value={brandId}
              onChange={(id) => setBrandId(id)}
              onOptionCreated={handleOptionCreated}
              placeholder="Select brand..."
            />

            <CustomDropdownSelect
              label="Tyre Type"
              kind="types"
              options={dropdowns.types}
              value={tyreTypeId}
              onChange={(id) => setTyreTypeId(id)}
              onOptionCreated={handleOptionCreated}
              placeholder="Select type..."
            />

            <CustomDropdownSelect
              label="Tyre Size"
              kind="sizes"
              options={dropdowns.sizes}
              value={sizeId}
              onChange={(id) => setSizeId(id)}
              onOptionCreated={handleOptionCreated}
              placeholder="Select size..."
            />

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Purchase Price (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Selling Price (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            {!editingProductId && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Initial Available Qty
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={quantityOnHand}
                  onChange={(e) => setQuantityOnHand(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Minimum Stock Threshold
              </label>
              <input
                type="number"
                min={0}
                step="1"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                placeholder="Blank = shop default"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Unit
              </label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="pcs / box / set"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Storage Rack / Location
              </label>
              <input
                type="text"
                value={storageLocation}
                onChange={(e) => setStorageLocation(e.target.value)}
                placeholder="e.g., Rack A-2"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Notes
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional supplier or stock notes"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {busy
                ? 'Saving...'
                : editingProductId
                  ? 'Save Product Changes'
                  : 'Add to Inventory'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search product name, tyre number, brand, size..."
            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterCategoryId}
            onChange={(e) => setFilterCategoryId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="">All Categories</option>
            {dropdowns?.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={filterBrandId}
            onChange={(e) => setFilterBrandId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="">All Brands</option>
            {dropdowns?.brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => setLowStockOnly(e.target.checked)}
              className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            />
            Low Stock Only
          </label>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        {items.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No inventory items found"
            description="Click 'Add Product' above to add tyres, tubes, or repair materials manually. Billing and purchases will never auto-modify your stock."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4">Product &amp; Tyre Details</th>
                  <th className="py-2.5 pr-4">Purchase / Selling</th>
                  <th className="py-2.5 pr-4">Available Qty</th>
                  <th className="py-2.5 pr-4">Min Threshold</th>
                  <th className="py-2.5 text-right">Manual Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr
                    key={item.productId}
                    className={item.isLowStock ? 'bg-rose-50/40' : 'hover:bg-slate-50/70'}
                  >
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-slate-900">{item.name}</span>
                        {item.isLowStock && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-700">
                            <AlertTriangle className="h-3 w-3" />
                            LOW STOCK ALERT
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {[
                          item.categoryName,
                          item.brandName,
                          item.tyreTypeName,
                          item.sizeName,
                          item.tyreNumber ? `Tyre#: ${item.tyreNumber}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ') || item.itemKind}
                      </p>
                    </td>

                    <td className="py-3 pr-4 text-xs">
                      <p className="text-slate-500">
                        Buy: <span className="font-medium text-slate-700">{formatINR(item.purchasePrice)}</span>
                      </p>
                      <p className="text-slate-700 font-semibold">
                        Sell: {formatINR(item.sellingPrice)}
                      </p>
                    </td>

                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-bold ${
                          item.isLowStock
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-slate-100 text-slate-900'
                        }`}
                      >
                        {formatNumber(item.quantityOnHand)} {item.unit}
                      </span>
                    </td>

                    <td className="py-3 pr-4 text-xs text-slate-600">
                      {item.effectiveThreshold} {item.unit}
                      {item.lowStockThreshold === null && (
                        <span className="block text-[10px] text-slate-400">
                          (shop default)
                        </span>
                      )}
                    </td>

                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setAdjustItem(item);
                            setAdjustMode('increase');
                            setAdjustQty('1');
                            setAdjustNotes('');
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                          title="Manually adjust stock"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          Update Stock
                        </button>
                        <button
                          type="button"
                          onClick={() => void openHistory(item.productId, item.name)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                          title="View stock history"
                        >
                          <History className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                          title="Edit product"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteItem(item)}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete product"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Manual Stock Adjustment Modal */}
      {adjustItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleStockAdjustment}
            className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Manual Stock Update</h3>
                <p className="text-xs text-slate-500">
                  {adjustItem.name} · Current: {formatNumber(adjustItem.quantityOnHand)}{' '}
                  {adjustItem.unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                className="rounded p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setAdjustMode('increase')}
                className={`flex items-center justify-center gap-1 rounded-lg border py-2 text-xs font-semibold ${
                  adjustMode === 'increase'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <ArrowUpCircle className="h-4 w-4" />
                Increase
              </button>
              <button
                type="button"
                onClick={() => setAdjustMode('decrease')}
                className={`flex items-center justify-center gap-1 rounded-lg border py-2 text-xs font-semibold ${
                  adjustMode === 'decrease'
                    ? 'border-rose-600 bg-rose-50 text-rose-800'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <ArrowDownCircle className="h-4 w-4" />
                Decrease
              </button>
              <button
                type="button"
                onClick={() => setAdjustMode('set')}
                className={`flex items-center justify-center gap-1 rounded-lg border py-2 text-xs font-semibold ${
                  adjustMode === 'set'
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                Set Exact
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {adjustMode === 'set'
                  ? `New Total Quantity (${adjustItem.unit})`
                  : `Quantity to ${adjustMode} (${adjustItem.unit})`}
              </label>
              <input
                type="number"
                min={adjustMode === 'set' ? 0 : 0.01}
                step="0.01"
                required
                value={adjustQty}
                onChange={(e) => setAdjustQty(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reason / Note (Optional)
              </label>
              <input
                type="text"
                value={adjustNotes}
                onChange={(e) => setAdjustNotes(e.target.value)}
                placeholder="e.g., Physical stock count / New arrival checked"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {busy ? 'Updating...' : 'Apply Manual Update'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inventory History Modal */}
      {historyTitle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl rounded-xl bg-white p-5 shadow-xl border border-slate-200 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
              <h3 className="text-base font-bold text-slate-900">{historyTitle}</h3>
              <button
                type="button"
                onClick={() => setHistoryTitle(null)}
                className="rounded p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 divide-y divide-slate-100 text-xs">
              {historyRecords.length === 0 ? (
                <p className="py-8 text-center text-slate-500">
                  No manual stock adjustments recorded yet.
                </p>
              ) : (
                historyRecords.map((h) => (
                  <div key={h.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">{h.productName}</p>
                      <p className="text-slate-600 mt-0.5">
                        <span className="uppercase font-medium text-slate-700">
                          {h.actionType.replace('_', ' ')}
                        </span>{' '}
                        · {formatNumber(h.previousQuantity)} →{' '}
                        <strong>{formatNumber(h.newQuantity)}</strong> (
                        {h.quantityChange >= 0 ? `+${h.quantityChange}` : h.quantityChange})
                      </p>
                      {h.notes && <p className="text-slate-500 mt-0.5">{h.notes}</p>}
                    </div>
                    <span className="text-slate-400 shrink-0">
                      {new Date(h.createdAt).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteItem !== null}
        title="Delete Inventory Product"
        message={
          confirmDeleteItem
            ? `Are you sure you want to delete "${confirmDeleteItem.name}" from inventory? Deletion is blocked if it is referenced by existing invoices or purchases.`
            : ''
        }
        busy={busy}
        onCancel={() => setConfirmDeleteItem(null)}
        onConfirm={() => {
          if (confirmDeleteItem) {
            const target = confirmDeleteItem;
            setConfirmDeleteItem(null);
            void handleDeleteProduct(target);
          }
        }}
      />
    </div>
  );
}
