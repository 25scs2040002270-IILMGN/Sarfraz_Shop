import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info, Wallet } from 'lucide-react';
import { EmptyState } from '../common/EmptyState';
import { formatINR } from '../../lib/format';
import type { DashboardOverviewResponse } from '../../types';

interface FinancialAnalyticsChartProps {
  data: DashboardOverviewResponse['financialAnalytics'];
}

export function FinancialAnalyticsChart({ data }: FinancialAnalyticsChartProps) {
  const [showProfitBar, setShowProfitBar] = useState(true);
  const { summary, series, profitLimitationNote } = data;
  const hasAnyValues =
    series.length > 0 ||
    summary.revenue > 0 ||
    summary.purchases > 0 ||
    summary.expenses > 0;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Financial Analytics</h3>
          <p className="text-xs text-slate-500">
            Revenue ({formatINR(summary.productSales)} tyres +{' '}
            {formatINR(summary.serviceIncome)} service), COGS, purchases, expenses &amp; profit
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer self-start sm:self-auto">
          <input
            type="checkbox"
            checked={showProfitBar}
            onChange={(e) => setShowProfitBar(e.target.checked)}
            className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
          />
          Show Estimated Profit
        </label>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mb-4">
        <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
          <p className="text-[11px] font-medium text-slate-500">Total Revenue</p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {formatINR(summary.revenue)}
          </p>
        </div>
        <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
          <p className="text-[11px] font-medium text-slate-500">COGS (Linked)</p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {formatINR(summary.cogs)}
          </p>
        </div>
        <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
          <p className="text-[11px] font-medium text-slate-500">Purchases</p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {formatINR(summary.purchases)}
          </p>
        </div>
        <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
          <p className="text-[11px] font-medium text-slate-500">Shop Expenses</p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {formatINR(summary.expenses)}
          </p>
        </div>
        <div className="col-span-2 sm:col-span-1 rounded-lg bg-slate-50 p-2.5 border border-slate-100">
          <p className="text-[11px] font-medium text-slate-500">Est. Profit</p>
          <p
            className={`mt-1 text-sm font-bold ${
              summary.estimatedProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatINR(summary.estimatedProfit)}
          </p>
        </div>
      </div>

      {!hasAnyValues ? (
        <EmptyState
          icon={Wallet}
          title="No financial transactions yet"
          description="Revenue, COGS, supplier purchases, shop expenses, and estimated profit will plot here as transactions are recorded."
          compact
        />
      ) : (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={series} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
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
                formatter={(value: number, name: string) => [formatINR(value), name]}
                contentStyle={{
                  borderRadius: '0.5rem',
                  borderColor: '#e2e8f0',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="revenue" name="Revenue" fill="#0f172a" radius={[4, 4, 0, 0]} />
              <Bar dataKey="cogs" name="COGS" fill="#64748b" radius={[4, 4, 0, 0]} />
              <Bar dataKey="purchases" name="Purchases" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expenses" name="Expenses" fill="#e11d48" radius={[4, 4, 0, 0]} />
              {showProfitBar && (
                <Bar
                  dataKey="estimatedProfit"
                  name="Estimated Profit"
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                />
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="mt-3 flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 leading-relaxed">
        <Info className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
        <span>{profitLimitationNote}</span>
      </div>
    </section>
  );
}
