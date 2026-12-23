import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CurrencyCode } from '../types';
import {
  formatCompactCurrency,
  formatCurrency,
  formatDisplayDate,
} from '../lib/accounting';
import { roundMoney, splitCategoryPath, todayIsoDate } from '../lib/validation';

export interface ChartEntry {
  type: 'expense' | 'income';
  amount: number;
  category: string;
  date: string; // YYYY-MM-DD
}

export type ChartPeriod =
  | 'this_month'
  | 'last_month'
  | 'this_quarter'
  | 'this_year'
  | 'all_time';

interface SpendingChartsPanelProps {
  entries: ChartEntry[];
  currency: CurrencyCode;
  expenseLabel?: string;
  incomeLabel?: string;
  defaultPeriod?: ChartPeriod;
  contextLabel?: string;
}

const DONUT_COLORS = [
  '#0D6E5C', // Emerald
  '#0284C7', // Cerulean blue
  '#D97706', // Warm amber
  '#DC2626', // Crimson
  '#334155', // Deep slate
  '#7C3AED', // Violet
  '#94A3B8', // Muted gray (Other)
];

const PERIOD_OPTIONS: Array<{ value: ChartPeriod; label: string }> = [
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'this_quarter', label: 'This quarter' },
  { value: 'this_year', label: 'This year' },
  { value: 'all_time', label: 'All time' },
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIso(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function shortMonthDay(iso: string): string {
  return iso.length >= 10 ? iso.slice(5, 10) : iso;
}

function daysBetweenInclusive(startIso: string, endIso: string): number {
  const s = new Date(`${startIso}T00:00:00`);
  const e = new Date(`${endIso}T00:00:00`);
  const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(1, diff + 1);
}

function getPeriodRange(
  period: ChartPeriod,
  todayIso: string,
  entries: ChartEntry[]
): { start: string; end: string; daysForAvg: number } {
  const [y, m] = todayIso.split('-').map(Number);
  if (period === 'this_month') {
    const start = `${y}-${pad2(m)}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    const end = `${y}-${pad2(m)}-${pad2(lastDay)}`;
    return { start, end, daysForAvg: daysBetweenInclusive(start, todayIso < end ? todayIso : end) };
  }
  if (period === 'last_month') {
    const prev = new Date(y, m - 2, 1);
    const py = prev.getFullYear();
    const pm = prev.getMonth() + 1;
    const lastDay = new Date(py, pm, 0).getDate();
    const start = `${py}-${pad2(pm)}-01`;
    const end = `${py}-${pad2(pm)}-${pad2(lastDay)}`;
    return { start, end, daysForAvg: daysBetweenInclusive(start, end) };
  }
  if (period === 'this_quarter') {
    const qStartMonth = Math.floor((m - 1) / 3) * 3 + 1;
    const qEndMonth = qStartMonth + 2;
    const lastDay = new Date(y, qEndMonth, 0).getDate();
    const start = `${y}-${pad2(qStartMonth)}-01`;
    const end = `${y}-${pad2(qEndMonth)}-${pad2(lastDay)}`;
    return { start, end, daysForAvg: daysBetweenInclusive(start, todayIso < end ? todayIso : end) };
  }
  if (period === 'this_year') {
    const start = `${y}-01-01`;
    const end = `${y}-12-31`;
    return { start, end, daysForAvg: daysBetweenInclusive(start, todayIso < end ? todayIso : end) };
  }
  // all_time
  const dates = entries.map((e) => e.date).filter((d) => d && d.length === 10).sort();
  const start = dates[0] || todayIso;
  const end = dates[dates.length - 1] && dates[dates.length - 1] > todayIso ? dates[dates.length - 1] : todayIso;
  return { start, end, daysForAvg: daysBetweenInclusive(start, end) };
}

export function SpendingChartsPanel({
  entries,
  currency,
  expenseLabel = 'Expense',
  incomeLabel = 'Income',
  defaultPeriod = 'this_year',
  contextLabel,
}: SpendingChartsPanelProps) {
  const [mode, setMode] = useState<'expense' | 'income'>('expense');
  const [period, setPeriod] = useState<ChartPeriod>(defaultPeriod);
  const [activeSliceIdx, setActiveSliceIdx] = useState<number | null>(null);

  const todayIso = todayIsoDate();

  // --- Last 7 days daily bar chart data ---
  const last7Days = useMemo(() => {
    const base = new Date(`${todayIso}T00:00:00`);
    const days: Array<{ iso: string; label: string; amount: number }> = [];
    const totals = new Map<string, number>();

    for (const e of entries) {
      if (e.type !== mode || e.amount <= 0) continue;
      totals.set(e.date, (totals.get(e.date) ?? 0) + e.amount);
    }

    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(base);
      d.setDate(base.getDate() - i);
      const iso = toIso(d);
      days.push({
        iso,
        label: shortMonthDay(iso),
        amount: roundMoney(totals.get(iso) ?? 0),
      });
    }

    const maxVal = days.reduce((m, d) => Math.max(m, d.amount), 0);
    const total7 = roundMoney(days.reduce((s, d) => s + d.amount, 0));

    return {
      days,
      rangeLabel: `${days[0].label} – ${days[days.length - 1].label}`,
      hasData: maxVal > 0,
      yMax: maxVal > 0 ? undefined : 1,
      total7,
    };
  }, [entries, mode, todayIso]);

  // --- Category Donut chart data ---
  const donut = useMemo(() => {
    const { start, end, daysForAvg } = getPeriodRange(period, todayIso, entries);
    const byCat = new Map<string, { amount: number; count: number }>();
    let grandTotal = 0;

    for (const e of entries) {
      if (e.type !== mode || e.amount <= 0) continue;
      if (period !== 'all_time' && (e.date < start || e.date > end)) continue;
      const parentCat = splitCategoryPath(e.category).parent;
      const prev = byCat.get(parentCat) ?? { amount: 0, count: 0 };
      byCat.set(parentCat, { amount: prev.amount + e.amount, count: prev.count + 1 });
      grandTotal += e.amount;
    }

    const sorted = Array.from(byCat.entries())
      .map(([name, val]) => ({
        name,
        amount: roundMoney(val.amount),
        count: val.count,
      }))
      .sort((a, b) => b.amount - a.amount);

    const maxVisible = 6;
    let slices: Array<{ name: string; amount: number; count: number; pct: number; color: string }> = [];

    if (sorted.length <= maxVisible) {
      slices = sorted.map((s, idx) => ({
        ...s,
        pct: grandTotal > 0 ? roundMoney((s.amount / grandTotal) * 100) : 0,
        color: DONUT_COLORS[idx % (DONUT_COLORS.length - 1)],
      }));
    } else {
      const top = sorted.slice(0, maxVisible);
      const rest = sorted.slice(maxVisible);
      const restAmount = roundMoney(rest.reduce((sum, r) => sum + r.amount, 0));
      const restCount = rest.reduce((sum, r) => sum + r.count, 0);
      slices = [
        ...top.map((s, idx) => ({
          ...s,
          pct: grandTotal > 0 ? roundMoney((s.amount / grandTotal) * 100) : 0,
          color: DONUT_COLORS[idx],
        })),
        {
          name: `Other (${rest.length})`,
          amount: restAmount,
          count: restCount,
          pct: grandTotal > 0 ? roundMoney((restAmount / grandTotal) * 100) : 0,
          color: DONUT_COLORS[DONUT_COLORS.length - 1],
        },
      ];
    }

    const roundedTotal = roundMoney(grandTotal);
    const dailyAvg = roundMoney(roundedTotal / Math.max(1, daysForAvg));

    return {
      start,
      end,
      total: roundedTotal,
      dailyAvg,
      slices,
    };
  }, [entries, mode, period, todayIso]);

  const activeColor = mode === 'income' ? '#0D6E5C' : '#1E293B';
  const modeLabel = mode === 'income' ? incomeLabel : expenseLabel;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Daily 7-Day Trend Bar Chart */}
      <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <div className="flex items-baseline gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Daily {modeLabel.toLowerCase()}
              </h2>
              <span className="text-xs font-mono text-slate-500">{last7Days.rangeLabel}</span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {contextLabel ? `${contextLabel} · ` : ''}7-day total{' '}
              <span className="font-mono font-tabular text-slate-700 font-medium">
                {formatCurrency(last7Days.total7, currency)}
              </span>
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Chart mode"
            className="inline-flex items-center gap-4 text-xs font-medium text-slate-700"
          >
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name={`chart-mode-${contextLabel || 'main'}`}
                checked={mode === 'expense'}
                onChange={() => {
                  setMode('expense');
                  setActiveSliceIdx(null);
                }}
                className="w-3.5 h-3.5 accent-[#1E293B] cursor-pointer"
              />
              <span>{expenseLabel}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name={`chart-mode-${contextLabel || 'main'}`}
                checked={mode === 'income'}
                onChange={() => {
                  setMode('income');
                  setActiveSliceIdx(null);
                }}
                className="w-3.5 h-3.5 accent-[#0D6E5C] cursor-pointer"
              />
              <span>{incomeLabel}</span>
            </label>
          </div>
        </div>

        <div className="h-[250px] w-full mt-auto">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={last7Days.days}
              margin={{ top: 22, right: 8, left: 0, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis
                dataKey="label"
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
                tick={{ fill: '#64748B', fontSize: 11 }}
              />
              <YAxis
                domain={last7Days.yMax ? [0, last7Days.yMax] : ['auto', 'auto']}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => formatCompactCurrency(Number(v), currency)}
                tick={{ fill: '#64748B', fontSize: 11 }}
                width={52}
              />
              <Tooltip
                cursor={{ fill: '#F1F5F9' }}
                labelFormatter={(label) => {
                  const found = last7Days.days.find((d) => d.label === label);
                  return found ? formatDisplayDate(found.iso) : String(label);
                }}
                formatter={(value: unknown) => [formatCurrency(Number(value), currency), modeLabel]}
                contentStyle={{
                  borderRadius: 8,
                  border: '1px solid #E2E8F0',
                  boxShadow: 'none',
                  fontSize: 12,
                }}
              />
              <Bar dataKey="amount" fill={activeColor} radius={[4, 4, 0, 0]} maxBarSize={32}>
                <LabelList
                  dataKey="amount"
                  position="top"
                  formatter={(v: unknown) => {
                    const num = Number(v);
                    if (!Number.isFinite(num) || num <= 0) return '0';
                    return formatCompactCurrency(num, currency);
                  }}
                  style={{ fill: '#475569', fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' }}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Category Donut Breakdown Chart */}
      <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              {modeLabel} breakdown
            </h2>
            <p className="text-xs font-mono text-slate-500 mt-0.5">
              {donut.start} – {donut.end}
            </p>
          </div>

          <select
            aria-label="Breakdown timeframe"
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value as ChartPeriod);
              setActiveSliceIdx(null);
            }}
            className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:border-[#0D6E5C] cursor-pointer"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {donut.slices.length === 0 ? (
          <div className="my-auto py-14 text-center">
            <p className="text-sm text-slate-500">
              No {modeLabel.toLowerCase()} entries recorded for this period yet.
            </p>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center gap-6 my-auto">
            {/* Donut graphic with center total + daily average */}
            <div className="relative w-[220px] h-[220px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donut.slices}
                    dataKey="amount"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={94}
                    paddingAngle={1.5}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                    onMouseEnter={(_, idx) => setActiveSliceIdx(idx)}
                    onMouseLeave={() => setActiveSliceIdx(null)}
                  >
                    {donut.slices.map((slice, idx) => (
                      <Cell
                        key={slice.name}
                        fill={slice.color}
                        opacity={activeSliceIdx === null || activeSliceIdx === idx ? 1 : 0.45}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      formatCurrency(Number(value), currency),
                      String(name),
                    ]}
                    contentStyle={{
                      borderRadius: 8,
                      border: '1px solid #E2E8F0',
                      boxShadow: 'none',
                      fontSize: 12,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                <p className="font-mono text-sm font-semibold font-tabular text-slate-900 leading-tight">
                  {formatCompactCurrency(donut.total, currency)}
                </p>
                <p className="text-[11px] font-mono font-tabular text-slate-500 mt-0.5">
                  Avg {formatCompactCurrency(donut.dailyAvg, currency)}/d
                </p>
              </div>
            </div>

            {/* Clean grouped legend */}
            <ul className="flex-1 w-full space-y-2.5 min-w-0">
              {donut.slices.map((slice, idx) => {
                const isHighlighted = activeSliceIdx === idx;
                return (
                  <li
                    key={slice.name}
                    onMouseEnter={() => setActiveSliceIdx(idx)}
                    onMouseLeave={() => setActiveSliceIdx(null)}
                    className={`flex items-center justify-between gap-2 text-xs rounded-md px-1.5 py-1 transition-colors ${
                      isHighlighted ? 'bg-slate-50' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: slice.color }}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-slate-800 truncate">{slice.name}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono font-tabular">
                      <span className="text-slate-500">{slice.pct.toFixed(1)}%</span>
                      <span className="text-slate-900 font-medium w-[78px] text-right">
                        {formatCurrency(slice.amount, currency)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
