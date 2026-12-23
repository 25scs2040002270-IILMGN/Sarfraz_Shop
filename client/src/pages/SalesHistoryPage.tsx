import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Edit3, Eye, History, Search } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDisplayDate, formatINR } from '../lib/format';
import { downloadInvoicePdf } from '../local/pdfGenerator';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { PrintableInvoiceModal } from '../components/billing/PrintableInvoiceModal';
import type { FullInvoiceRecord, InvoiceSummaryRecord } from '../types';

export function SalesHistoryPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<InvoiceSummaryRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [status, setStatus] = useState('');
  const [docFilter, setDocFilter] = useState('');

  const [selectedInvoice, setSelectedInvoice] = useState<FullInvoiceRecord | null>(null);

  const loadSales = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (status) params.set('status', status);
      if (docFilter) params.set('recordType', docFilter);

      const res = await apiRequest<{ items: InvoiceSummaryRecord[] }>(
        `/invoices?${params.toString()}`
      );
      setItems(res.items);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [q, dateFrom, dateTo, status, docFilter]);

  useEffect(() => {
    void loadSales();
  }, [loadSales]);

  async function openInvoice(id: number) {
    try {
      const res = await apiRequest<{ invoice: FullInvoiceRecord }>(`/invoices/${id}`);
      setSelectedInvoice(res.invoice);
    } catch {
      // ignore
    }
  }

  const totalRevenue = items.reduce((s, i) => s + i.totalAmount, 0);
  const totalCollected = items.reduce((s, i) => s + i.amountPaid, 0);
  const totalBalance = items.reduce((s, i) => s + i.balanceDue, 0);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Customer &amp; Sales History</h2>
        <p className="text-sm text-slate-500">
          Search bills by invoice number, customer name, mobile number, vehicle number, or date
        </p>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Invoice #, customer, mobile, vehicle no..."
            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
          />
        </div>

        <div>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="From date"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 focus:border-amber-500 focus:outline-none"
          />
        </div>

        <div>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="To date"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 focus:border-amber-500 focus:outline-none"
          />
        </div>

        <div>
          <select
            value={docFilter}
            onChange={(e) => setDocFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 focus:border-amber-500 focus:outline-none"
          >
            <option value="">All (Bills &amp; Receipts)</option>
            <option value="bill">Final Bills Only</option>
            <option value="receipt">Service Receipts Only</option>
          </select>
        </div>

        <div className="flex gap-2">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 focus:border-amber-500 focus:outline-none"
          >
            <option value="">All Status</option>
            <option value="paid">Paid</option>
            <option value="partial">Partial</option>
            <option value="unpaid">Unpaid</option>
          </select>
          {(q || dateFrom || dateTo || status || docFilter) && (
            <button
              type="button"
              onClick={() => {
                setQ('');
                setDateFrom('');
                setDateTo('');
                setStatus('');
                setDocFilter('');
              }}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-slate-500">Matching Bills Total ({items.length})</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{formatINR(totalRevenue)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-slate-500">Total Collected</p>
          <p className="mt-1 text-lg font-bold text-emerald-700">{formatINR(totalCollected)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-slate-500">Outstanding Balance</p>
          <p className="mt-1 text-lg font-bold text-rose-700">{formatINR(totalBalance)}</p>
        </div>
      </div>

      {/* Results Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        {loading ? (
          <LoadingSpinner label="Searching sales history..." />
        ) : items.length === 0 ? (
          <EmptyState
            icon={History}
            title="No sales invoices found"
            description="Adjust your search filters or create a bill in Billing & Invoices."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 pr-4">Bill #</th>
                  <th className="py-2.5 pr-4">Customer &amp; Phone</th>
                  <th className="py-2.5 pr-4">Vehicle</th>
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4 text-right">Total / Due</th>
                  <th className="py-2.5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 font-semibold text-slate-900">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>{inv.invoiceNumber}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            inv.recordType === 'receipt'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {inv.recordType === 'receipt' ? 'Receipt' : 'Bill'}
                        </span>
                      </div>
                      <span className="block text-[11px] font-normal text-slate-400">
                        {inv.itemCount} item{inv.itemCount === 1 ? '' : 's'}
                        {inv.deliveryDate ? ` · Del: ${formatDisplayDate(inv.deliveryDate)}` : ''}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-800">{inv.customerName}</p>
                      {inv.customerPhone && (
                        <p className="text-xs text-slate-500">{inv.customerPhone}</p>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {inv.vehicleNumber || inv.vehicleType || '—'}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {formatDisplayDate(inv.invoiceDate)}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                          inv.paymentStatus === 'paid'
                            ? 'bg-emerald-50 text-emerald-700'
                            : inv.paymentStatus === 'partial'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {inv.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-right">
                      <p className="font-bold text-slate-900">
                        {formatINR(inv.totalAmount)}
                      </p>
                      {inv.balanceDue > 0 && (
                        <p className="text-[11px] text-rose-600">
                          Due: {formatINR(inv.balanceDue)}
                        </p>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openInvoice(inv.id)}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            apiRequest<{ invoice: FullInvoiceRecord }>(`/invoices/${inv.id}`)
                              .then((res) => downloadInvoicePdf(res.invoice))
                              .catch(() => {});
                          }}
                          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100"
                          title="Download PDF"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/billing?editId=${inv.id}`)}
                          className="rounded-md p-1.5 text-slate-600 hover:bg-amber-50 hover:text-amber-700"
                          title="Edit Invoice"
                        >
                          <Edit3 className="h-4 w-4" />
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

      {selectedInvoice && (
        <PrintableInvoiceModal
          invoice={selectedInvoice}
          onClose={() => setSelectedInvoice(null)}
          onInvoiceUpdated={(updated) => {
            setSelectedInvoice(updated);
            void loadSales();
          }}
          onEditRequested={(inv) => navigate(`/billing?editId=${inv.id}`)}
        />
      )}
    </div>
  );
}
