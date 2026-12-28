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
import { roundMoney, todayIsoDate } from '../lib/validation';
import { computeBreakdownDonutData } from './charts/breakdownData';
import {
  type ChartPeriod,
  PERIOD_OPTIONS,
  getPeriodRange,
  pad2,
} from './charts/chartPeriods';

export type { ChartPeriod };

export interface ChartEntry {
  type: 'expense' | 'income';
  amount: number;
  category: string;
  date: string; // YYYY-MM-DD
}

interface SpendingChartsPanelProps {
  entries: ChartEntry[];
  currency: CurrencyCode;
  expenseLabel?: string;
  incomeLabel?: string;
  defaultPeriod?: ChartPeriod;
  contextLabel?: string;
}

function toIso(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function shortMonthDay(iso: string): string {
  return iso.length >= 10 ? iso.slice(5, 10) : iso;
}

export function SpendingChartsPanel({
  entries,
  currency,
  expenseLabel = 'Expense',
  incomeLabel = 'Income',
  defaultPeriod = 'this_month',
  contextLabel,
}: SpendingChartsPanelProps) {
  const [mode, setMode] = useState<'expense' | 'income'>('expense');
  const [period, setPeriod] = useState<ChartPeriod>(defaultPeriod);
  const [hoverTarget, setHoverTarget] = useState<{ parentName?: string; subId?: string } | null>(
    null
  );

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

  // --- Category & Subcategory Donut chart data ---
  const donut = useMemo(() => {
    const { start, end, daysForAvg } = getPeriodRange(period, todayIso, entries);
    const filteredItems: Array<{ category: string; amount: number }> = [];

    for (const e of entries) {
      if (e.type !== mode || e.amount <= 0) continue;
      if (period !== 'all_time' && (e.date < start || e.date > end)) continue;
      filteredItems.push({ category: e.category, amount: e.amount });
    }

    const breakdown = computeBreakdownDonutData(filteredItems, 6);
    const dailyAvg = roundMoney(breakdown.total / Math.max(1, daysForAvg));

    return {
      start,
      end,
      dailyAvg,
      ...breakdown,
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
                  setHoverTarget(null);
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
                  setHoverTarget(null);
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
              {donut.start === donut.end ? donut.start : `${donut.start} – ${donut.end}`}
            </p>
          </div>

          <select
            aria-label="Breakdown timeframe"
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value as ChartPeriod);
              setHoverTarget(null);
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
            {/* Donut graphic with inner parent ring and outer subcategory ring */}
            <div className="relative w-[228px] h-[228px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donut.slices}
                    dataKey="amount"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    startAngle={90}
                    endAngle={-270}
                    innerRadius={donut.hasAnySubcategory ? 54 : 62}
                    outerRadius={donut.hasAnySubcategory ? 78 : 96}
                    paddingAngle={donut.hasAnySubcategory ? 0 : 1.5}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                    onMouseEnter={(_, idx) => {
                      const s = donut.slices[idx];
                      if (s) setHoverTarget({ parentName: s.name });
                    }}
                    onMouseLeave={() => setHoverTarget(null)}
                  >
                    {donut.slices.map((slice) => {
                      const isDimmed =
                        hoverTarget !== null && hoverTarget.parentName !== slice.name;
                      return (
                        <Cell
                          key={slice.name}
                          fill={slice.color}
                          opacity={isDimmed ? 0.35 : 1}
                        />
                      );
                    })}
                  </Pie>
                  {donut.hasAnySubcategory && (
                    <Pie
                      data={donut.subSlices}
                      dataKey="amount"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      startAngle={90}
                      endAngle={-270}
                      innerRadius={82}
                      outerRadius={106}
                      paddingAngle={0}
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                      onMouseEnter={(_, idx) => {
                        const sub = donut.subSlices[idx];
                        if (sub) {
                          setHoverTarget({ parentName: sub.parentName, subId: sub.id });
                        }
                      }}
                      onMouseLeave={() => setHoverTarget(null)}
                    >
                      {donut.subSlices.map((sub) => {
                        const isDimmed =
                          hoverTarget !== null &&
                          (hoverTarget.subId
                            ? hoverTarget.subId !== sub.id
                            : hoverTarget.parentName !== sub.parentName);
                        return (
                          <Cell
                            key={sub.id}
                            fill={sub.color}
                            opacity={isDimmed ? 0.3 : 1}
                          />
                        );
                      })}
                    </Pie>
                  )}
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => {
                      const num = Number(value);
                      const pct = donut.total > 0 ? roundMoney((num / donut.total) * 100) : 0;
                      return [
                        `${formatCurrency(num, currency)} (${pct.toFixed(1)}% of ${modeLabel.toLowerCase()})`,
                        String(name),
                      ];
                    }}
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

            {/* Clean grouped legend with subcategory percentages */}
            <ul className="flex-1 w-full space-y-1.5 min-w-0 max-h-[264px] overflow-y-auto pr-1">
              {donut.slices.map((slice) => {
                const isParentHighlighted =
                  hoverTarget?.parentName === slice.name && !hoverTarget?.subId;
                return (
                  <li key={slice.name} className="space-y-0.5">
                    <div
                      onMouseEnter={() => setHoverTarget({ parentName: slice.name })}
                      onMouseLeave={() => setHoverTarget(null)}
                      className={`flex items-center justify-between gap-2 text-xs rounded-md px-1.5 py-1 transition-colors ${
                        isParentHighlighted ? 'bg-slate-100' : 'hover:bg-slate-50'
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
                        <span className="text-slate-600 font-medium">{slice.pct.toFixed(1)}%</span>
                        <span className="text-slate-900 font-medium w-[78px] text-right">
                          {formatCurrency(slice.amount, currency)}
                        </span>
                      </div>
                    </div>

                    {slice.subcategories.length > 0 && (
                      <ul className="pl-4 space-y-0.5">
                        {slice.subcategories.map((sub) => {
                          const isSubHighlighted = hoverTarget?.subId === sub.id;
                          return (
                            <li
                              key={sub.id}
                              onMouseEnter={() =>
                                setHoverTarget({ parentName: slice.name, subId: sub.id })
                              }
                              onMouseLeave={() => setHoverTarget(null)}
                              className={`flex items-center justify-between gap-2 text-[11px] rounded-md px-1.5 py-0.5 transition-colors ${
                                isSubHighlighted ? 'bg-slate-100' : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0 border border-slate-200/80"
                                  style={{ backgroundColor: sub.color }}
                                  aria-hidden="true"
                                />
                                <span className="text-slate-600 truncate">{sub.subName}</span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0 font-mono font-tabular">
                                <span className="text-slate-500">{sub.pct.toFixed(1)}%</span>
                                <span className="text-slate-700 w-[78px] text-right">
                                  {formatCurrency(sub.amount, currency)}
                                </span>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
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
