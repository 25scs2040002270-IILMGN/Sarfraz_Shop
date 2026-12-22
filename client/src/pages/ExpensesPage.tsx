import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import { formatDisplayDate, formatINR } from '../lib/format';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import type { ExpenseRecord } from '../types';

const DEFAULT_EXPENSE_CATEGORIES = [
  'Shop Rent',
  'Electricity & Water',
  'Resole Material & Rubber',
  'Repair Consumables & Patches',
  'Tools & Machinery',
  'Helper / Tea & Refreshments',
  'Transport & Freight',
  'General',
];

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function ExpensesPage() {
  const [items, setItems] = useState<ExpenseRecord[]>([]);
  const [totalAmount, setTotalAmount] = useState(0);
  const [existingCategories, setExistingCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [q, setQ] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Form
  const [editingId, setEditingId] = useState<number | null>(null);
  const [expenseDate, setExpenseDate] = useState(todayIso());
  const [category, setCategory] = useState('Shop Rent');
  const [customCategory, setCustomCategory] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<
    'cash' | 'upi' | 'card' | 'bank_transfer' | 'other'
  >('cash');
  const [paidTo, setPaidTo] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [confirmDelete, setConfirmDelete] = useState<ExpenseRecord | null>(null);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (filterCategory) params.set('category', filterCategory);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await apiRequest<{
        items: ExpenseRecord[];
        totalAmount: number;
        categories: string[];
      }>(`/expenses?${params.toString()}`);

      setItems(res.items);
      setTotalAmount(res.totalAmount);
      setExistingCategories(res.categories);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load expenses.',
      });
    } finally {
      setLoading(false);
    }
  }, [q, filterCategory, dateFrom, dateTo]);

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses]);

  const allCategoryOptions = Array.from(
    new Set([...DEFAULT_EXPENSE_CATEGORIES, ...existingCategories])
  );

  function resetForm() {
    setEditingId(null);
    setExpenseDate(todayIso());
    setCategory('Shop Rent');
    setCustomCategory('');
    setTitle('');
    setAmount('');
    setPaymentMethod('cash');
    setPaidTo('');
    setReferenceNo('');
    setNotes('');
  }

  function startEdit(exp: ExpenseRecord) {
    setEditingId(exp.id);
    setExpenseDate(exp.expenseDate);
    if (allCategoryOptions.includes(exp.category)) {
      setCategory(exp.category);
      setCustomCategory('');
    } else {
      setCategory('__CUSTOM__');
      setCustomCategory(exp.category);
    }
    setTitle(exp.title);
    setAmount(String(exp.amount));
    setPaymentMethod(exp.paymentMethod);
    setPaidTo(exp.paidTo);
    setReferenceNo(exp.referenceNo);
    setNotes(exp.notes);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const resolvedCategory =
      category === '__CUSTOM__' ? customCategory.trim() : category.trim();
    if (!resolvedCategory) {
      setBanner({ type: 'error', text: 'Please enter a category name.' });
      return;
    }

    setBusy(true);
    setBanner(null);
    try {
      const payload = {
        expenseDate,
        category: resolvedCategory,
        title: title.trim(),
        amount: Number(amount),
        paymentMethod,
        paidTo: paidTo.trim(),
        referenceNo: referenceNo.trim(),
        notes: notes.trim(),
      };

      if (editingId) {
        const res = await apiRequest<{ message: string }>(`/expenses/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'success', text: res.message });
      } else {
        const res = await apiRequest<{ message: string }>('/expenses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'success', text: res.message });
      }

      resetForm();
      await loadExpenses();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to save expense.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>(`/expenses/${confirmDelete.id}`, {
        method: 'DELETE',
      });
      setBanner({ type: 'success', text: res.message });
      setConfirmDelete(null);
      await loadExpenses();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to delete expense.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Shop Expenses</h2>
        <p className="text-sm text-slate-500">
          Record rent, electricity, repair consumables, and daily operating costs — feeds directly into Estimated Profit and Expense Reports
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

      {/* Add / Edit Expense Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-semibold text-slate-900">
            {editingId ? 'Edit Expense Entry' : 'Add Shop Expense'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700"
            >
              <X className="h-3.5 w-3.5" />
              Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Expense Date <span className="text-rose-600">*</span>
            </label>
            <input
              type="date"
              required
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Category <span className="text-rose-600">*</span>
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            >
              {allCategoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
              <option value="__CUSTOM__">+ Custom Category</option>
            </select>
            {category === '__CUSTOM__' && (
              <input
                type="text"
                required
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder="Enter custom category..."
                className="mt-2 w-full rounded-lg border border-amber-300 bg-amber-50/40 px-3 py-1.5 text-xs focus:border-amber-500 focus:outline-none"
              />
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Description / Title <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Monthly shop electricity bill"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Amount (₹) <span className="text-rose-600">*</span>
            </label>
            <input
              type="number"
              min={0.01}
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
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
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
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
              Paid To (Optional)
            </label>
            <input
              type="text"
              value={paidTo}
              onChange={(e) => setPaidTo(e.target.value)}
              placeholder="Vendor / Landlord"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reference No (Optional)
            </label>
            <input
              type="text"
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="UPI / Receipt #"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {busy ? 'Saving...' : editingId ? 'Save Expense' : 'Record Expense'}
            </button>
          </div>
        </div>
      </form>

      {/* Filters & Total Strip */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 flex-1">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search description, paid to..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
            />
          </div>
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          >
            <option value="">All Categories</option>
            {allCategoryOptions.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Expense from date"
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Expense to date"
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </div>

        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-2 text-xs shrink-0">
          <span className="text-rose-700 font-medium">Filtered Total: </span>
          <strong className="text-rose-900 text-sm">{formatINR(totalAmount)}</strong>
        </div>
      </div>

      {/* Expense Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        {loading ? (
          <LoadingSpinner label="Loading shop expenses..." />
        ) : items.length === 0 ? (
          <EmptyState
            icon={FileSpreadsheet}
            title="No expenses recorded yet"
            description="Record shop rent, electricity, tools, or material expenses above."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 pr-4">Category</th>
                  <th className="py-2.5 pr-4">Description</th>
                  <th className="py-2.5 pr-4">Method</th>
                  <th className="py-2.5 pr-4 text-right">Amount</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 text-slate-600">
                      {formatDisplayDate(exp.expenseDate)}
                    </td>
                    <td className="py-3 pr-4">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                        {exp.category}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-900">{exp.title}</p>
                      {exp.paidTo && (
                        <p className="text-[11px] text-slate-500">Paid to: {exp.paidTo}</p>
                      )}
                    </td>
                    <td className="py-3 pr-4 uppercase text-xs text-slate-600">
                      {exp.paymentMethod}
                    </td>
                    <td className="py-3 pr-4 text-right font-bold text-slate-900">
                      {formatINR(exp.amount)}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(exp)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                          title="Edit expense"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(exp)}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete expense"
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

      <ConfirmDialog
        open={confirmDelete !== null}
        title="Delete Expense Record"
        message={
          confirmDelete
            ? `Are you sure you want to delete "${confirmDelete.title}" (${formatINR(
                confirmDelete.amount
              )})? This will update your profit and expense reports.`
            : ''
        }
        busy={busy}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
