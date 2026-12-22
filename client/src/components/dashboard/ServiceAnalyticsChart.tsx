import { useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Wrench } from 'lucide-react';
import { EmptyState } from '../common/EmptyState';
import { formatINR, formatNumber } from '../../lib/format';
import type { DashboardOverviewResponse } from '../../types';

interface ServiceAnalyticsChartProps {
  data: DashboardOverviewResponse['serviceAnalytics'];
}

const COLORS = ['#0f172a', '#d97706', '#059669', '#64748b'];

export function ServiceAnalyticsChart({ data }: ServiceAnalyticsChartProps) {
  const [metric, setMetric] = useState<'revenue' | 'count'>('revenue');

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Service Analytics</h3>
          <p className="text-xs text-slate-500">
            Tyres sold, total repair jobs, puncture repair jobs, tyre resole jobs &amp; other services
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setMetric('revenue')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              metric === 'revenue'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            By Amount
          </button>
          <button
            type="button"
            onClick={() => setMetric('count')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              metric === 'count'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            By Job Count
          </button>
        </div>
      </div>

      {!data.hasData ? (
        <EmptyState
          icon={Wrench}
          title="No service or tyre-sale line items yet"
          description="Breakdown across Tyres Sold, Repair Jobs, Puncture Repairs, Resole Jobs, and Other Services will appear once bills are created."
          compact
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.breakdown}
                  dataKey={metric}
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={84}
                  paddingAngle={3}
                >
                  {data.breakdown.map((entry, index) => (
                    <Cell
                      key={entry.category}
                      fill={COLORS[index % COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: number) =>
                    metric === 'revenue'
                      ? [formatINR(value), 'Amount']
                      : [formatNumber(value), 'Jobs / Items']
                  }
                  contentStyle={{
                    borderRadius: '0.5rem',
                    borderColor: '#e2e8f0',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-2.5">
            {data.breakdown.map((row, index) => (
              <div
                key={row.category}
                className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-3 w-3 rounded-full shrink-0"
                    style={{ backgroundColor: COLORS[index % COLORS.length] }}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 truncate">
                      {row.label}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {formatNumber(row.count)} entries · {formatNumber(row.quantity)} qty
                    </p>
                  </div>
                </div>
                <p className="text-xs font-bold text-slate-900 shrink-0">
                  {formatINR(row.revenue)}
                </p>
              </div>
            ))}

            {/* Dedicated Puncture Repair Jobs Metric */}
            <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-amber-900">
                  Puncture Repair Jobs (Subset of Repair)
                </p>
                <p className="text-[11px] text-amber-800">
                  {formatNumber(data.punctureJobs.count)} entries ·{' '}
                  {formatNumber(data.punctureJobs.quantity)} qty
                </p>
              </div>
              <p className="text-xs font-bold text-amber-900 shrink-0">
                {formatINR(data.punctureJobs.revenue)}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
