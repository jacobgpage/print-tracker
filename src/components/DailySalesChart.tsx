import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { formatCurrency } from '../lib/format';
import type { Sale } from '../types';

interface DailySalesChartProps {
  sales: Sale[];
}

type RangeDays = 7 | 14 | 30;

interface DayBucket {
  key: string;
  date: Date;
  shortLabel: string;
  fullLabel: string;
  isToday: boolean;
  unitsSold: number;
  revenue: number;
  txCount: number;
}

function getLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function DailySalesChart({ sales }: DailySalesChartProps) {
  const [rangeDays, setRangeDays] = useState<RangeDays>(14);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const buckets = useMemo<DayBucket[]>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayKey = getLocalDateKey(today);

    const map = new Map<string, DayBucket>();
    for (let i = rangeDays - 1; i >= 0; i -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = getLocalDateKey(d);
      map.set(key, {
        key,
        date: d,
        shortLabel:
          rangeDays === 7
            ? d.toLocaleDateString([], { weekday: 'short' })
            : `${d.getMonth() + 1}/${d.getDate()}`,
        fullLabel: d.toLocaleDateString([], {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        }),
        isToday: key === todayKey,
        unitsSold: 0,
        revenue: 0,
        txCount: 0,
      });
    }

    for (const sale of sales) {
      if (!sale.timestamp) continue;
      const saleDate = sale.timestamp.toDate();
      const key = getLocalDateKey(saleDate);
      const bucket = map.get(key);
      if (!bucket) continue;

      const units = sale.items.reduce((sum, item) => sum + item.qty, 0);
      bucket.unitsSold += units;
      bucket.revenue += sale.totalRevenue;
      bucket.txCount += 1;
    }

    return Array.from(map.values());
  }, [sales, rangeDays]);

  const todayBucket = buckets[buckets.length - 1];
  const activeBucket =
    (selectedKey ? buckets.find((b) => b.key === selectedKey) : null) ?? todayBucket;

  const maxUnits = useMemo(
    () => Math.max(1, ...buckets.map((b) => b.unitsSold)),
    [buckets],
  );

  const rangeTotalUnits = useMemo(
    () => buckets.reduce((sum, b) => sum + b.unitsSold, 0),
    [buckets],
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
            <BarChart3 className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Models Sold Per Day
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Today:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {todayBucket?.unitsSold ?? 0}{' '}
                {(todayBucket?.unitsSold ?? 0) === 1 ? 'model' : 'models'}
              </strong>{' '}
              ({formatCurrency(todayBucket?.revenue ?? 0)}) • Last {rangeDays}d:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {rangeTotalUnits}
              </strong>
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950">
          {([7, 14, 30] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => {
                setRangeDays(days);
                setSelectedKey(null);
              }}
              className={`h-8 rounded-lg px-2.5 text-xs font-semibold transition ${
                rangeDays === days
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {days}D
            </button>
          ))}
        </div>
      </div>

      {/* Selected Day Detail Bar */}
      {activeBucket && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2 text-xs dark:bg-slate-950/70">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            {activeBucket.fullLabel}
            {activeBucket.isToday ? ' (Today)' : ''}
          </span>
          <div className="flex items-center gap-3 tabular-nums">
            <span className="font-bold text-indigo-600 dark:text-indigo-400">
              {activeBucket.unitsSold} {activeBucket.unitsSold === 1 ? 'model' : 'models'}
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              {activeBucket.txCount} {activeBucket.txCount === 1 ? 'sale' : 'sales'}
            </span>
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              {formatCurrency(activeBucket.revenue)}
            </span>
          </div>
        </div>
      )}

      {/* Bar Chart */}
      <div className="mt-4 overflow-x-auto pb-1">
        <div
          className="flex h-44 items-end gap-1 sm:gap-1.5"
          style={{ minWidth: rangeDays === 30 ? '540px' : undefined }}
        >
          {buckets.map((bucket) => {
            const pct =
              bucket.unitsSold > 0
                ? Math.max(8, Math.round((bucket.unitsSold / maxUnits) * 100))
                : 0;
            const isSelected = activeBucket?.key === bucket.key;
            const showLabel =
              rangeDays === 7 ||
              (rangeDays === 14 && (bucket.isToday || buckets.indexOf(bucket) % 2 === 0)) ||
              (rangeDays === 30 && (bucket.isToday || buckets.indexOf(bucket) % 5 === 0));

            return (
              <button
                key={bucket.key}
                type="button"
                onClick={() => setSelectedKey(bucket.key)}
                onMouseEnter={() => setSelectedKey(bucket.key)}
                aria-label={`${bucket.fullLabel}: ${bucket.unitsSold} models sold`}
                className="group flex h-full flex-1 flex-col items-center justify-end gap-1 focus:outline-none"
              >
                <span
                  className={`text-[10px] font-bold tabular-nums leading-none transition ${
                    bucket.unitsSold > 0
                      ? isSelected
                        ? 'text-indigo-600 dark:text-indigo-300'
                        : 'text-slate-500 dark:text-slate-400'
                      : 'text-transparent'
                  }`}
                >
                  {bucket.unitsSold}
                </span>

                <div className="flex h-32 w-full items-end justify-center px-0.5">
                  <div
                    className={`w-full max-w-[34px] rounded-t-lg transition-all ${
                      bucket.unitsSold === 0
                        ? 'h-[3px] bg-slate-200 dark:bg-slate-800'
                        : isSelected
                          ? 'bg-indigo-600 ring-2 ring-indigo-400/50 dark:bg-indigo-400'
                          : bucket.isToday
                            ? 'bg-emerald-500 group-hover:bg-emerald-400'
                            : 'bg-indigo-500/75 group-hover:bg-indigo-500 dark:bg-indigo-500/65 dark:group-hover:bg-indigo-400'
                    }`}
                    style={bucket.unitsSold > 0 ? { height: `${pct}%` } : undefined}
                  />
                </div>

                <span
                  className={`h-4 text-[10px] tabular-nums leading-4 ${
                    bucket.isToday
                      ? 'font-bold text-indigo-600 dark:text-indigo-400'
                      : isSelected
                        ? 'font-semibold text-slate-800 dark:text-slate-200'
                        : showLabel
                          ? 'text-slate-400 dark:text-slate-500'
                          : 'text-transparent'
                  }`}
                >
                  {bucket.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
