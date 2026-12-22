import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  IndianRupee,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import { formatDisplayDate, formatINR, formatNumber } from '../lib/format';
import { CustomDropdownSelect } from '../components/common/CustomDropdownSelect';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import type {
  DropdownCatalog,
  DropdownOption,
  InventoryItemRecord,
  JobServiceOption,
  PurchaseRecord,
} from '../types';

interface DraftPurchaseItem {
  key: string;
  productId: number | null;
  productName: string;
  brandId: number | null;
  tyreTypeId: number | null;
  sizeId: number | null;
  quantity: string;
  unitCost: string;
}

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function emptyPurchaseLine(): DraftPurchaseItem {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    productId: null,
    productName: '',
    brandId: null,
    tyreTypeId: null,
    sizeId: null,
    quantity: '1',
    unitCost: '0',
  };
}

export function PurchasesPage() {
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [products, setProducts] = useState<InventoryItemRecord[]>([]);
  const [dropdowns, setDropdowns] = useState<DropdownCatalog | null>(null);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Create Purchase Form
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayIso());
  const [discountAmount, setDiscountAmount] = useState('0');
  const [amountPaid, setAmountPaid] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<
    'cash' | 'upi' | 'card' | 'bank_transfer' | 'other'
  >('cash');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<DraftPurchaseItem[]>([emptyPurchaseLine()]);

  // Record Balance Payment Modal
  const [payingPurchase, setPayingPurchase] = useState<PurchaseRecord | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<
    'cash' | 'upi' | 'card' | 'bank_transfer' | 'other'
  >('cash');
  const [payRef, setPayRef] = useState('');

  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (statusFilter) params.set('status', statusFilter);

      const [purRes, invRes, ddRes] = await Promise.all([
        apiRequest<{ items: PurchaseRecord[] }>(`/purchases?${params.toString()}`),
        apiRequest<{ items: InventoryItemRecord[] }>('/inventory'),
        apiRequest<DropdownCatalog>('/settings/dropdowns'),
      ]);
      setPurchases(purRes.items);
      setProducts(invRes.items);
      setDropdowns(ddRes);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load purchases.',
      });
    } finally {
      setLoading(false);
    }
  }, [searchQuery, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function handleOptionCreated(
    kind: 'categories' | 'brands' | 'types' | 'sizes' | 'job-types',
    option: DropdownOption | JobServiceOption
  ) {
    setDropdowns((prev) => {
      if (!prev) return prev;
      if (kind === 'brands') return { ...prev, brands: [...prev.brands, option] };
      if (kind === 'types') return { ...prev, types: [...prev.types, option] };
      if (kind === 'sizes') return { ...prev, sizes: [...prev.sizes, option] };
      return prev;
    });
  }

  function updateItem(key: string, patch: Partial<DraftPurchaseItem>) {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  }

  function handlePickProduct(key: string, productIdStr: string) {
    if (!productIdStr) {
      updateItem(key, { productId: null });
      return;
    }
    const found = products.find((p) => p.productId === Number(productIdStr));
    if (!found) return;
    updateItem(key, {
      productId: found.productId,
      productName: found.name,
      brandId: found.brandId,
      tyreTypeId: found.tyreTypeId,
      sizeId: found.sizeId,
      unitCost: String(found.purchasePrice),
    });
  }

  const subtotalPaise = items.reduce((sum, item) => {
    const qty = Number(item.quantity || 0);
    const costPaise = Math.round(Number(item.unitCost || 0) * 100);
    return sum + Math.round(qty * costPaise);
  }, 0);
  const discountPaise = Math.round(Number(discountAmount || 0) * 100);
  const totalAmount = Math.max(0, (subtotalPaise - discountPaise) / 100);
  const paidNum = Number(amountPaid || 0);
  const remainingBalance = Math.max(0, Number((totalAmount - paidNum).toFixed(2)));
  const computedStatus =
    paidNum <= 0 ? 'Unpaid' : paidNum >= totalAmount ? 'Paid' : 'Partial';

  async function handleSavePurchase(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>('/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierName: supplierName.trim(),
          supplierPhone: supplierPhone.trim(),
          supplierInvoiceNo: supplierInvoiceNo.trim(),
          purchaseDate,
          discountAmount: Number(discountAmount || 0),
          amountPaid: paidNum,
          paymentMethod,
          notes: notes.trim(),
          items: items.map((it) => ({
            productId: it.productId,
            productName: it.productName.trim(),
            brandId: it.brandId,
            tyreTypeId: it.tyreTypeId,
            sizeId: it.sizeId,
            quantity: Number(it.quantity),
            unitCost: Number(it.unitCost),
          })),
        }),
      });
      setBanner({ type: 'success', text: res.message });
      setSupplierName('');
      setSupplierPhone('');
      setSupplierInvoiceNo('');
      setPurchaseDate(todayIso());
      setDiscountAmount('0');
      setAmountPaid('0');
      setNotes('');
      setItems([emptyPurchaseLine()]);
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to record purchase.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRecordPayment(e: FormEvent) {
    e.preventDefault();
    if (!payingPurchase) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>(
        `/purchases/${payingPurchase.id}/payments`,
        {
          method: 'POST',
          body: JSON.stringify({
            amount: Number(payAmount),
            paymentMethod: payMethod,
            referenceNo: payRef.trim(),
          }),
        }
      );
      setBanner({ type: 'success', text: res.message });
      setPayingPurchase(null);
      setPayRef('');
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to record payment.',
      });
    } finally {
      setBusy(false);
    }
  }

  if (loading && !dropdowns) {
    return <LoadingSpinner label="Loading purchase management..." />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Purchase Management</h2>
        <p className="text-sm text-slate-500">
          Record supplier purchases &amp; payments — inventory must be updated manually in Inventory Management
        </p>
      </div>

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

      {/* Record Purchase Form */}
      {dropdowns && (
        <form
          onSubmit={handleSavePurchase}
          className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-base font-semibold text-slate-900">
              Record New Purchase
            </h3>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-medium text-slate-600">
              Does not auto-increase stock
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Supplier Name <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Distributor / Wholesaler name"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Supplier Phone
              </label>
              <input
                type="tel"
                value={supplierPhone}
                onChange={(e) => setSupplierPhone(e.target.value)}
                placeholder="Mobile / Phone"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Purchase Invoice Number
              </label>
              <input
                type="text"
                value={supplierInvoiceNo}
                onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                placeholder="Supplier bill number"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Purchase Date <span className="text-rose-600">*</span>
              </label>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900">Purchased Items</h4>
              <button
                type="button"
                onClick={() => setItems((prev) => [...prev, emptyPurchaseLine()])}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item
              </button>
            </div>

            {items.map((item, idx) => {
              const lineTotal =
                Math.round(Number(item.quantity || 0) * Math.round(Number(item.unitCost || 0) * 100)) /
                100;

              return (
                <div
                  key={item.key}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-slate-600">
                      Item #{idx + 1}
                    </span>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setItems((prev) => prev.filter((it) => it.key !== item.key))
                        }
                        className="text-xs text-rose-600 hover:text-rose-700 inline-flex items-center gap-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Link Existing Product (Optional)
                      </label>
                      <select
                        value={item.productId ?? ''}
                        onChange={(e) => handlePickProduct(item.key, e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                      >
                        <option value="">— Enter product manually —</option>
                        {products.map((p) => (
                          <option key={p.productId} value={p.productId}>
                            {p.name} ({p.brandName || 'No Brand'})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Product Name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={item.productName}
                        onChange={(e) =>
                          updateItem(item.key, { productName: e.target.value })
                        }
                        placeholder="e.g., MRF Zapper 90/90-18 / Patch Roll"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                    <CustomDropdownSelect
                      label="Tyre Brand"
                      kind="brands"
                      options={dropdowns.brands}
                      value={item.brandId}
                      onChange={(id) => updateItem(item.key, { brandId: id })}
                      onOptionCreated={handleOptionCreated}
                    />
                    <CustomDropdownSelect
                      label="Tyre Type"
                      kind="types"
                      options={dropdowns.types}
                      value={item.tyreTypeId}
                      onChange={(id) => updateItem(item.key, { tyreTypeId: id })}
                      onOptionCreated={handleOptionCreated}
                    />
                    <CustomDropdownSelect
                      label="Tyre Size"
                      kind="sizes"
                      options={dropdowns.sizes}
                      value={item.sizeId}
                      onChange={(id) => updateItem(item.key, { sizeId: id })}
                      onOptionCreated={handleOptionCreated}
                    />

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Qty Purchased <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="number"
                        min={0.01}
                        step="0.01"
                        required
                        value={item.quantity}
                        onChange={(e) => updateItem(item.key, { quantity: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Purchase Rate (₹) <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        required
                        value={item.unitCost}
                        onChange={(e) => updateItem(item.key, { unitCost: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>

                    <div className="text-right">
                      <p className="text-[11px] text-slate-500">Line Total</p>
                      <p className="text-sm font-bold text-slate-900 py-2">
                        {formatINR(lineTotal)}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 border-t border-slate-200 pt-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Discount (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Amount Paid (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  max={totalAmount}
                  step="0.01"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(
                      e.target.value as 'cash' | 'upi' | 'card' | 'bank_transfer' | 'other'
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Purchase Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional remarks"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col justify-between space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">Total Purchase Amount</span>
                <span className="font-bold text-slate-900">{formatINR(totalAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Amount Paid</span>
                <span className="font-semibold text-emerald-700">{formatINR(paidNum)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Remaining Balance ({computedStatus})</span>
                <span
                  className={`font-bold ${
                    remainingBalance > 0 ? 'text-rose-700' : 'text-slate-900'
                  }`}
                >
                  {formatINR(remainingBalance)}
                </span>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 mt-2"
              >
                {busy ? 'Saving Purchase...' : 'Save Purchase Record'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Searchable Purchase List */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-slate-900">Recorded Purchases</h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search supplier, bill #..."
                className="rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">All Status</option>
              <option value="paid">Paid</option>
              <option value="partial">Partial</option>
              <option value="unpaid">Unpaid</option>
            </select>
          </div>
        </div>

        {purchases.length === 0 ? (
          <EmptyState
            icon={ShoppingBag}
            title="No purchase records yet"
            description="Supplier invoices and stock purchase entries recorded above will appear here."
            compact
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4">Purchase #</th>
                  <th className="py-2.5 pr-4">Supplier</th>
                  <th className="py-2.5 pr-4">Items</th>
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4 text-right">Total / Balance</th>
                  <th className="py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {purchases.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-slate-900">{p.purchaseNumber}</p>
                      {p.supplierInvoiceNo && (
                        <p className="text-[11px] text-slate-500">
                          Inv: {p.supplierInvoiceNo}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-800">{p.supplierName}</p>
                      {p.supplierPhone && (
                        <p className="text-[11px] text-slate-500">{p.supplierPhone}</p>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600">
                      {p.items.map((it) => (
                        <div key={it.id}>
                          {it.productName} × {formatNumber(it.quantity)}
                        </div>
                      ))}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {formatDisplayDate(p.purchaseDate)}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                          p.paymentStatus === 'paid'
                            ? 'bg-emerald-50 text-emerald-700'
                            : p.paymentStatus === 'partial'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {p.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-right">
                      <p className="font-bold text-slate-900">{formatINR(p.totalAmount)}</p>
                      {p.remainingBalance > 0 && (
                        <p className="text-[11px] text-rose-600">
                          Bal: {formatINR(p.remainingBalance)}
                        </p>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      {p.remainingBalance > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPayingPurchase(p);
                            setPayAmount(String(p.remainingBalance));
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-amber-400"
                        >
                          <IndianRupee className="h-3.5 w-3.5" />
                          Pay
                        </button>
                      ) : (
                        <span className="text-xs text-emerald-700 font-medium">Settled</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record Supplier Balance Payment Modal */}
      {payingPurchase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleRecordPayment}
            className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Supplier Payment ({payingPurchase.purchaseNumber})
                </h3>
                <p className="text-xs text-slate-500">
                  {payingPurchase.supplierName} · Balance:{' '}
                  {formatINR(payingPurchase.remainingBalance)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingPurchase(null)}
                className="rounded p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Amount (₹)
              </label>
              <input
                type="number"
                min={0.01}
                max={payingPurchase.remainingBalance}
                step="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payment Method
              </label>
              <select
                value={payMethod}
                onChange={(e) =>
                  setPayMethod(
                    e.target.value as 'cash' | 'upi' | 'card' | 'bank_transfer' | 'other'
                  )
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reference No (Optional)
              </label>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayingPurchase(null)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {busy ? 'Saving...' : 'Save Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
