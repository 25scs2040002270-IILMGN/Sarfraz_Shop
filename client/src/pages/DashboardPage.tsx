import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  Database,
  Download,
  FileText,
  IndianRupee,
  Package,
  RefreshCw,
  Trash2,
  TrendingUp,
  Usb,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatINR, formatNumber } from '../lib/format';
import { exportBackupForPenDrive, getBackupStatus } from '../local/backup';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { StatCard } from '../components/common/StatCard';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { SalesAnalyticsChart } from '../components/dashboard/SalesAnalyticsChart';
import { FinancialAnalyticsChart } from '../components/dashboard/FinancialAnalyticsChart';
import { InventoryAnalyticsCharts } from '../components/dashboard/InventoryAnalyticsCharts';
import { ServiceAnalyticsChart } from '../components/dashboard/ServiceAnalyticsChart';
import type {
  DashboardOverviewResponse,
  DateRangePreset,
  SalesGranularity,
} from '../types';

const rangePresets: Array<{ value: DateRangePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 Days' },
  { value: 'month', label: 'This Month' },
  { value: 'year', label: 'This Year' },
  { value: 'custom', label: 'Custom' },
];

export function DashboardPage() {
  const [range, setRange] = useState<DateRangePreset>('month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [salesGranularity, setSalesGranularity] = useState<SalesGranularity>('daily');
  const [data, setData] = useState<DashboardOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [demoStatus, setDemoStatus] = useState<{
    hasDemoData: boolean;
    counts: { invoices: number; products: number; purchases: number; expenses: number };
  } | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const [confirmClearDemo, setConfirmClearDemo] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  useEffect(() => {
    const syncBackup = () => {
      getBackupStatus()
        .then((s) => setLastBackupAt(s.lastBackupAt))
        .catch(() => {});
    };
    syncBackup();
    window.addEventListener('sarfraz-backup-updated', syncBackup);
    return () => window.removeEventListener('sarfraz-backup-updated', syncBackup);
  }, []);

  async function handleQuickPenDriveBackup() {
    setBackupBusy(true);
    setBackupMsg(null);
    try {
      const res = await exportBackupForPenDrive();
      if (res.status === 'saved') {
        setBackupMsg(
          res.usedPicker
            ? `Saved "${res.filename}" to your selected drive.`
            : `Downloaded "${res.filename}" — copy it to your pen drive.`
        );
      }
    } finally {
      setBackupBusy(false);
    }
  }

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        range,
        salesGranularity,
      });
      if (range === 'custom' && startDate && endDate) {
        params.set('startDate', startDate);
        params.set('endDate', endDate);
      }
      const [res, demoRes] = await Promise.all([
        apiRequest<DashboardOverviewResponse>(
          `/dashboard/overview?${params.toString()}`
        ),
        apiRequest<{
          hasDemoData: boolean;
          counts: { invoices: number; products: number; purchases: number; expenses: number };
        }>('/settings/demo-data/status').catch(() => null),
      ]);
      setData(res);
      if (demoRes) setDemoStatus(demoRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [range, salesGranularity, startDate, endDate]);

  async function handleLoadDemo() {
    setDemoBusy(true);
    setError(null);
    try {
      await apiRequest('/settings/demo-data/load', { method: 'POST' });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample data.');
    } finally {
      setDemoBusy(false);
    }
  }

  async function handleClearDemo() {
    setDemoBusy(true);
    setError(null);
    try {
      await apiRequest('/settings/demo-data/clear', { method: 'DELETE' });
      setConfirmClearDemo(false);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete sample data.');
    } finally {
      setDemoBusy(false);
    }
  }

  useEffect(() => {
    if (range === 'custom' && (!startDate || !endDate)) {
      return;
    }
    void loadDashboard();
  }, [loadDashboard, range, startDate, endDate]);

  return (
    <div className="space-y-6">
      {/* Header & Date Filters */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Shop Dashboard</h2>
          <p className="text-sm text-slate-500">
            Live overview calculated from local device storage (zero cloud/online data)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
            {rangePresets.map((preset) => (
              <button
                key={preset.value}
                type="button"
                onClick={() => setRange(preset.value)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  range === preset.value
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {range === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-sm">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="text-xs text-slate-700 focus:outline-none"
                aria-label="Start date"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="text-xs text-slate-700 focus:outline-none"
                aria-label="End date"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 shadow-sm"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Daily Pen Drive Backup Quick Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950">
        <div className="flex items-start sm:items-center gap-2.5">
          <Usb className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5 sm:mt-0" />
          <div>
            <span className="font-bold">Local Device Only · Daily Pen Drive Backup:</span>{' '}
            {backupMsg ? (
              <span className="font-medium text-emerald-800">{backupMsg}</span>
            ) : lastBackupAt ? (
              <span>
                Last exported on{' '}
                <strong>
                  {new Date(lastBackupAt).toLocaleString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </strong>
                .
              </span>
            ) : (
              <span>No backup exported yet today. Save a daily copy to your pen drive.</span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleQuickPenDriveBackup()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            {backupBusy ? 'Saving...' : 'Export to Pen Drive'}
          </button>
          <Link
            to="/settings"
            className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            Import / Manage
          </Link>
        </div>
      </div>

      {loading && !data ? (
        <LoadingSpinner label="Loading shop analytics..." />
      ) : data ? (
        <>
          {demoStatus?.hasDemoData && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-900">
              <div className="flex items-start sm:items-center gap-2.5">
                <Database className="h-5 w-5 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
                <div>
                  <span className="font-bold">3-Month Sample Data Active:</span>{' '}
                  {demoStatus.counts.invoices} bills, {demoStatus.counts.products} products,{' '}
                  {demoStatus.counts.purchases} purchases, {demoStatus.counts.expenses} expenses.
                  Explore everything freely, then delete sample data anytime to start fresh.
                </div>
              </div>
              <button
                type="button"
                disabled={demoBusy}
                onClick={() => setConfirmClearDemo(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 shrink-0 self-start sm:self-auto"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Sample Data
              </button>
            </div>
          )}

          {!demoStatus?.hasDemoData &&
            data.summary.totalBillsGenerated === 0 &&
            data.summary.totalInventoryItems === 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs sm:text-sm text-blue-900">
                <div className="flex items-start sm:items-center gap-2.5">
                  <Database className="h-5 w-5 text-blue-700 shrink-0 mt-0.5 sm:mt-0" />
                  <div>
                    <span className="font-bold">New Shop — No Records Yet:</span> Want to see how all charts, bills, low-stock alerts, and reports work? Load 3 months of sample data (you can delete it in one click later).
                  </div>
                </div>
                <button
                  type="button"
                  disabled={demoBusy}
                  onClick={() => void handleLoadDemo()}
                  className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 shrink-0 self-start sm:self-auto disabled:opacity-60"
                >
                  {demoBusy ? 'Loading...' : 'Load 3-Month Sample Data'}
                </button>
              </div>
            )}

          {data.summary.lowStockItems > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-900">
              <div className="flex items-start sm:items-center gap-2.5">
                <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5 sm:mt-0" />
                <div>
                  <span className="font-bold">LOW STOCK ALERT:</span>{' '}
                  {data.summary.lowStockItems} item
                  {data.summary.lowStockItems === 1 ? '' : 's'} at or below minimum
                  threshold (
                  {data.inventoryAnalytics.lowStockProducts
                    .slice(0, 3)
                    .map((p) => `${p.name}: ${formatNumber(p.quantityOnHand)}/${p.threshold}`)
                    .join(', ')}
                  {data.inventoryAnalytics.lowStockProducts.length > 3 ? ', ...' : ''}).
                </div>
              </div>
              <Link
                to="/inventory"
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 shrink-0 self-start sm:self-auto"
              >
                Update Stock
              </Link>
            </div>
          )}

          {/* 6 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            <StatCard
              title="Today's Sales"
              value={formatINR(data.summary.todaysSales)}
              subtitle="Invoices dated today"
              icon={IndianRupee}
              tone="amber"
            />
            <StatCard
              title="Monthly Sales"
              value={formatINR(data.summary.monthlySales)}
              subtitle="Current calendar month"
              icon={TrendingUp}
              tone="blue"
            />
            <StatCard
              title="Total Inventory Items"
              value={formatNumber(data.summary.totalInventoryItems)}
              subtitle={`${formatNumber(data.summary.totalStockUnits)} total units (manual stock)`}
              icon={Package}
              tone="default"
            />
            <StatCard
              title="Low Stock Items"
              value={formatNumber(data.summary.lowStockItems)}
              subtitle="At or below configured threshold"
              icon={AlertTriangle}
              tone={data.summary.lowStockItems > 0 ? 'rose' : 'emerald'}
            />
            <StatCard
              title="Total Bills Generated"
              value={formatNumber(data.summary.totalBillsGenerated)}
              subtitle={
                (data.summary.pendingReceiptsCount ?? 0) > 0
                  ? `${data.summary.pendingReceiptsCount} pending service receipt(s) awaiting delivery`
                  : 'All finalized invoices / cash memos'
              }
              icon={FileText}
              tone="default"
            />
            <StatCard
              title="Estimated Monthly Profit"
              value={formatINR(data.summary.estimatedMonthlyProfit)}
              subtitle={`COGS: ${formatINR(data.summary.monthlyCogs)} · Expenses: ${formatINR(data.summary.monthlyExpenses)}`}
              icon={IndianRupee}
              tone={data.summary.estimatedMonthlyProfit >= 0 ? 'emerald' : 'rose'}
            />
          </div>

          {/* Graphical Analytics Sections */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <SalesAnalyticsChart
              data={data.salesAnalytics}
              granularity={salesGranularity}
              onGranularityChange={setSalesGranularity}
            />
            <FinancialAnalyticsChart data={data.financialAnalytics} />
          </div>

          <InventoryAnalyticsCharts data={data.inventoryAnalytics} />

          <ServiceAnalyticsChart data={data.serviceAnalytics} />
        </>
      ) : null}

      <ConfirmDialog
        open={confirmClearDemo}
        title="Delete All 3-Month Sample Data"
        message="This removes all sample bills, sample inventory products, sample purchases, sample expenses, and sample customers so you can start entering your real shop records. Any real records you created yourself and your shop settings will remain safe."
        confirmLabel="Yes, Delete Sample Data"
        busy={demoBusy}
        onCancel={() => setConfirmClearDemo(false)}
        onConfirm={() => void handleClearDemo()}
      />
    </div>
  );
}
