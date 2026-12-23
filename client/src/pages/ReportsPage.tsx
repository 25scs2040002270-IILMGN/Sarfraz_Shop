import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet, FileText, Info } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { exportReportCsvLocal, exportReportPdfLocal } from '../local/pdfGenerator';
import type { ReportPreviewResponse, ReportTypeKey } from '../types';

const REPORT_CATALOG: Array<{
  key: ReportTypeKey;
  label: string;
  description: string;
  hasDateRange: boolean;
}> = [
  {
    key: 'daily-sales',
    label: '1. Daily Sales Report',
    description: 'Day-by-day bill count, subtotal, discount, sales & collections',
    hasDateRange: true,
  },
  {
    key: 'weekly-sales',
    label: '2. Weekly Sales Report',
    description: 'Week-by-week sales summary',
    hasDateRange: true,
  },
  {
    key: 'monthly-sales',
    label: '3. Monthly Sales Report',
    description: 'Month-by-month revenue & collections',
    hasDateRange: true,
  },
  {
    key: 'yearly-sales',
    label: '4. Yearly Sales Report',
    description: 'Annual sales overview',
    hasDateRange: true,
  },
  {
    key: 'purchases',
    label: '5. Purchase Report',
    description: 'Supplier purchases, amounts paid & balances payable',
    hasDateRange: true,
  },
  {
    key: 'expenses',
    label: '6. Expense Report',
    description: 'Shop operating costs by date and category',
    hasDateRange: true,
  },
  {
    key: 'inventory',
    label: '7. Inventory Report',
    description: 'All manual stock items, pricing & estimated stock cost value',
    hasDateRange: false,
  },
  {
    key: 'low-stock',
    label: '8. Low-Stock Report',
    description: 'Products at or below minimum stock thresholds',
    hasDateRange: false,
  },
  {
    key: 'profit-loss',
    label: '9. Profit & Loss Summary',
    description: 'Tyre sales, service income, COGS, expenses & estimated profit',
    hasDateRange: true,
  },
  {
    key: 'customer-payments',
    label: '10. Customer Payment Report',
    description: 'Paid, partial, and unpaid customer bills & outstanding dues',
    hasDateRange: true,
  },
];

function defaultMonthStart(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function ReportsPage() {
  const { shopInfo } = useAuth();
  const [selectedType, setSelectedType] = useState<ReportTypeKey>('daily-sales');
  const [startDate, setStartDate] = useState(defaultMonthStart());
  const [endDate, setEndDate] = useState(todayIso());
  const [report, setReport] = useState<ReportPreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const selectedMeta = REPORT_CATALOG.find((r) => r.key === selectedType)!;

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedMeta.hasDateRange && startDate && endDate) {
        params.set('startDate', startDate);
        params.set('endDate', endDate);
      }
      const queryStr = params.toString();
      const res = await apiRequest<ReportPreviewResponse>(
        `/reports/${selectedType}${queryStr ? `?${queryStr}` : ''}`
      );
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load report.');
    } finally {
      setLoading(false);
    }
  }, [selectedType, selectedMeta.hasDateRange, startDate, endDate]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  async function handleExport(format: 'csv' | 'pdf') {
    const current = report ?? (await apiRequest<ReportPreviewResponse>(
      `/reports/${selectedType}${
        selectedMeta.hasDateRange && startDate && endDate
          ? `?startDate=${startDate}&endDate=${endDate}`
          : ''
      }`
    ));
    if (format === 'csv') {
      exportReportCsvLocal(current);
      return;
    }
    exportReportPdfLocal(current, shopInfo.shopName, shopInfo.shopAddress);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Business Reports</h2>
          <p className="text-sm text-slate-500">
            Generate, filter, and download PDF or CSV reports calculated from local device records
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExport('pdf')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <FileText className="h-4 w-4" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={() => void handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Report Selector Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {REPORT_CATALOG.map((item) => {
          const active = item.key === selectedType;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setSelectedType(item.key)}
              className={`text-left rounded-xl border p-3 transition-colors ${
                active
                  ? 'border-amber-500 bg-amber-50/70 shadow-sm'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <p
                className={`text-xs font-bold ${
                  active ? 'text-amber-900' : 'text-slate-900'
                }`}
              >
                {item.label}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 line-clamp-2">
                {item.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Date Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{selectedMeta.label}</h3>
          <p className="text-xs text-slate-500">{selectedMeta.description}</p>
        </div>

        {selectedMeta.hasDateRange ? (
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-medium text-slate-600">From:</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <label className="text-xs font-medium text-slate-600">To:</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </button>
          </div>
        ) : (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
            Live Current Stock Snapshot
          </span>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Generating report from PostgreSQL..." />
      ) : report ? (
        <div className="space-y-4">
          {/* Summary Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {report.summary.map((s) => (
              <div
                key={s.label}
                className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm"
              >
                <p className="text-[11px] font-medium text-slate-500">{s.label}</p>
                <p className="mt-1 text-sm font-bold text-slate-900">{s.value}</p>
              </div>
            ))}
          </div>

          {/* Data Table */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            {report.rows.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="No records for this report"
                description="No matching transactions or items exist in PostgreSQL for the selected report and date range."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <tr>
                      {report.columns.map((col) => (
                        <th key={col} className="py-2.5 pr-4">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70">
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={`py-2.5 pr-4 ${
                              cIdx === 0 ? 'font-medium text-slate-900' : 'text-slate-700'
                            }`}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {report.note && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                <Info className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                <span>{report.note}</span>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
