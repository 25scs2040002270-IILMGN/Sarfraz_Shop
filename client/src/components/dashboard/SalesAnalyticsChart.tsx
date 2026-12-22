import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, ArrowUpRight, TrendingUp } from 'lucide-react';
import { EmptyState } from '../common/EmptyState';
import { formatINR } from '../../lib/format';
import type { DashboardOverviewResponse, SalesGranularity } from '../../types';

interface SalesAnalyticsChartProps {
  data: DashboardOverviewResponse['salesAnalytics'];
  granularity: SalesGranularity;
  onGranularityChange: (g: SalesGranularity) => void;
}

const granularityOptions: Array<{ value: SalesGranularity; label: string }> = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

export function SalesAnalyticsChart({
  data,
  granularity,
  onGranularityChange,
}: SalesAnalyticsChartProps) {
  const cmp = data.comparison;
  const isUp = cmp.difference >= 0;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Sales Analytics</h3>
          <p className="text-xs text-slate-500">
            Selected period: {formatINR(data.totalSales)} ({data.totalBills} bills)
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 self-start sm:self-auto">
          {granularityOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onGranularityChange(opt.value)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                granularity === opt.value
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Period-over-period comparison strip */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
        <span className="text-slate-600">
          Previous period ({cmp.previousStartDate} to {cmp.previousEndDate}):{' '}
          <strong className="text-slate-900">{formatINR(cmp.previousSales)}</strong> (
          {cmp.previousBills} bills)
        </span>
        <span
          className={`inline-flex items-center gap-1 font-semibold ${
            cmp.difference === 0
              ? 'text-slate-600'
              : isUp
                ? 'text-emerald-700'
                : 'text-rose-700'
          }`}
        >
          {cmp.difference !== 0 &&
            (isUp ? (
              <ArrowUpRight className="h-3.5 w-3.5" />
            ) : (
              <ArrowDownRight className="h-3.5 w-3.5" />
            ))}
          {isUp ? '+' : ''}
          {formatINR(cmp.difference)} ({isUp ? '+' : ''}
          {cmp.percentChange}%)
        </span>
      </div>

      {data.series.length === 0 ? (
        <EmptyState
          icon={TrendingUp}
          title="No sales recorded for this period"
          description="Generate invoices in Billing & Invoices to view daily, weekly, monthly, and yearly sales trends and period comparisons."
          compact
        />
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.series} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#d97706" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#d97706" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 12, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `₹${v}`}
              />
              <Tooltip
                formatter={(value: number) => [formatINR(value), 'Sales']}
                contentStyle={{
                  borderRadius: '0.5rem',
                  borderColor: '#e2e8f0',
                  fontSize: '12px',
                }}
              />
              <Area
                type="monotone"
                dataKey="sales"
                stroke="#d97706"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#salesFill)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
