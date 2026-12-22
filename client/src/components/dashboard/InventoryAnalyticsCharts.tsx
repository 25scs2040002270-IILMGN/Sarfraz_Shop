import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Boxes } from 'lucide-react';
import { EmptyState } from '../common/EmptyState';
import { formatNumber } from '../../lib/format';
import type { DashboardOverviewResponse } from '../../types';

interface InventoryAnalyticsChartsProps {
  data: DashboardOverviewResponse['inventoryAnalytics'];
}

export function InventoryAnalyticsCharts({ data }: InventoryAnalyticsChartsProps) {
  const [groupBy, setGroupBy] = useState<'category' | 'brand' | 'product'>('category');

  const chartData =
    groupBy === 'category'
      ? data.byCategory.map((c) => ({ name: c.name, quantity: c.totalQuantity }))
      : groupBy === 'brand'
        ? data.byBrand.map((b) => ({ name: b.name, quantity: b.totalQuantity }))
        : data.byProduct.map((p) => ({ name: p.name, quantity: p.quantity }));

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Inventory Analytics</h3>
          <p className="text-xs text-slate-500">
            Manual stock by category, brand, product quantity, and low-stock products
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setGroupBy('category')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              groupBy === 'category'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            By Category
          </button>
          <button
            type="button"
            onClick={() => setGroupBy('brand')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              groupBy === 'brand'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            By Brand
          </button>
          <button
            type="button"
            onClick={() => setGroupBy('product')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              groupBy === 'product'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            By Product Qty
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        <div className="xl:col-span-3">
          {chartData.length === 0 ? (
            <EmptyState
              icon={Boxes}
              title={`No inventory stock grouped by ${groupBy}`}
              description="Add products and manual inventory stock counts to visualize stock levels across tyre categories, brands, and products."
              compact
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: number) => [formatNumber(value), 'Units in Stock']}
                    contentStyle={{
                      borderRadius: '0.5rem',
                      borderColor: '#e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="quantity"
                    name="Units in Stock"
                    fill="#1e293b"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="xl:col-span-2 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              Low-Stock Products
            </h4>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
              {data.lowStockProducts.length}
            </span>
          </div>

          {data.lowStockProducts.length === 0 ? (
            <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center">
              <p className="text-xs text-slate-500">
                No low-stock products detected. Items at or below your configured threshold will appear here.
              </p>
            </div>
          ) : (
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
              {data.lowStockProducts.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 truncate">{item.name}</p>
                    <p className="text-slate-500 truncate">
                      {[item.brand, item.category].filter(Boolean).join(' · ') || 'General'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 font-semibold text-rose-700">
                      {formatNumber(item.quantityOnHand)} {item.unit}
                    </span>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Min: {item.threshold}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
