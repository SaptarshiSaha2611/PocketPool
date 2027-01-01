import { useMemo, useState } from 'react';
import { Calendar, Pencil, Plus, RefreshCw, Trash2, TrendingUp } from 'lucide-react';
import type {
  CurrencyCode,
  CustomCategoryRecord,
  DepositType,
  RecurringDepositRecord,
  TransactionRecord,
} from '../types';
import type { RecurringDepositInput } from '../lib/firestoreService';
import { formatCurrency, formatDisplayDate } from '../lib/accounting';
import { roundMoney } from '../lib/validation';
import { fetchLiveQuote } from '../lib/marketClient';
import {
  DEPOSIT_TYPE_META,
  calculateDepositMaturity,
  calculateLiveHoldingValue,
  collectRdCategoryStats,
  compoundingLabel,
  getDepositType,
  getUnconfiguredRdCategories,
} from '../lib/recurringDeposits';
import { getActiveCustomCategories } from './categories/categoryTree';
import { RecurringDepositModal, type RdModalPrefill } from './RecurringDepositModal';

interface RecurringDepositsViewProps {
  deposits: RecurringDepositRecord[];
  customCategories: CustomCategoryRecord[];
  transactions: TransactionRecord[];
  currency: CurrencyCode;
  onSaveDeposit: (
    input: RecurringDepositInput,
    editId?: string,
    options?: { silent?: boolean }
  ) => Promise<void>;
  onDeleteDeposit: (rd: RecurringDepositRecord) => Promise<void>;
  onNotify?: (msg: string, tone?: 'default' | 'error') => void;
}

type FilterMode = 'all' | DepositType;

const TYPE_BADGE_STYLES: Record<DepositType, string> = {
  rd: 'bg-[#ECF5F3] text-[#0D6E5C] border-[#0D6E5C]/25',
  fd: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  sip: 'bg-amber-50 text-amber-800 border-amber-200',
  stock: 'bg-sky-50 text-sky-700 border-sky-200',
};

const PROGRESS_BAR_STYLES: Record<DepositType, string> = {
  rd: 'bg-[#0D6E5C]',
  fd: 'bg-indigo-600',
  sip: 'bg-amber-600',
  stock: 'bg-sky-600',
};

export function RecurringDepositsView({
  deposits,
  customCategories,
  transactions,
  currency,
  onSaveDeposit,
  onDeleteDeposit,
  onNotify,
}: RecurringDepositsViewProps) {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRd, setEditingRd] = useState<RecurringDepositRecord | null>(null);
  const [prefill, setPrefill] = useState<RdModalPrefill | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);

  const rdCategoryStats = useMemo(
    () => collectRdCategoryStats(customCategories, transactions),
    [customCategories, transactions]
  );

  const allUnconfiguredCategories = useMemo(
    () => getUnconfiguredRdCategories(rdCategoryStats, deposits),
    [rdCategoryStats, deposits]
  );

  const categoryOptions = useMemo(() => {
    const names = new Set<string>();
    for (const c of getActiveCustomCategories(customCategories)) {
      if (c.kind === 'expense') names.add(c.name);
    }
    for (const stat of rdCategoryStats.values()) {
      names.add(stat.categoryPath);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [customCategories, rdCategoryStats]);

  const enrichedDeposits = useMemo(
    () =>
      deposits.map((rd) => {
        const depositType = getDepositType(rd);
        const calc = calculateDepositMaturity({
          depositType,
          monthlyAmount: rd.monthlyAmount,
          interestRate: rd.interestRate,
          startDate: rd.startDate,
          endDate: rd.endDate,
          compounding: rd.compounding,
          currentValue: rd.currentValue,
        });
        const matchedStats = rd.category
          ? rdCategoryStats.get(rd.category.trim().toLowerCase())
          : undefined;
        return { rd, depositType, calc, matchedStats };
      }),
    [deposits, rdCategoryStats]
  );

  const visibleDeposits = useMemo(
    () =>
      filter === 'all'
        ? enrichedDeposits
        : enrichedDeposits.filter((item) => item.depositType === filter),
    [enrichedDeposits, filter]
  );

  const unconfiguredCategories = useMemo(
    () =>
      filter === 'all'
        ? allUnconfiguredCategories
        : allUnconfiguredCategories.filter((item) => item.depositType === filter),
    [allUnconfiguredCategories, filter]
  );

  const counts = useMemo(() => {
    const c = { all: enrichedDeposits.length, rd: 0, fd: 0, sip: 0, stock: 0 };
    for (const item of enrichedDeposits) {
      c[item.depositType] += 1;
    }
    return c;
  }, [enrichedDeposits]);

  const summary = useMemo(() => {
    let totalProjected = 0;
    let totalInvested = 0;
    let totalGain = 0;
    let activeCount = 0;
    let maturedCount = 0;

    for (const { calc } of visibleDeposits) {
      totalProjected += calc.maturityAmount;
      totalInvested += calc.totalInvested;
      totalGain += calc.hasActualCurrentValue ? calc.actualGainLoss : calc.interestEarned;
      if (calc.isMatured) maturedCount += 1;
      else activeCount += 1;
    }

    return {
      totalProjected: roundMoney(totalProjected),
      totalInvested: roundMoney(totalInvested),
      totalGain: roundMoney(totalGain),
      activeCount,
      maturedCount,
    };
  }, [visibleDeposits]);

  const openNewModal = (nextPrefill: RdModalPrefill | null = null) => {
    setEditingRd(null);
    setPrefill(nextPrefill);
    setModalOpen(true);
  };

  const openEditModal = (rd: RecurringDepositRecord) => {
    setPrefill(null);
    setEditingRd(rd);
    setModalOpen(true);
  };

  const handleDelete = async (rd: RecurringDepositRecord) => {
    setDeletingId(rd.id);
    try {
      await onDeleteDeposit(rd);
    } finally {
      setDeletingId(null);
    }
  };

  const trackedDeposits = useMemo(
    () =>
      visibleDeposits.filter(
        ({ rd, depositType }) =>
          (depositType === 'sip' || depositType === 'stock') && Boolean(rd.marketSymbol?.trim())
      ),
    [visibleDeposits]
  );

  const refreshSingleDeposit = async (
    rd: RecurringDepositRecord,
    depositType: DepositType
  ): Promise<boolean> => {
    if ((depositType !== 'sip' && depositType !== 'stock') || !rd.marketSymbol?.trim()) {
      return false;
    }
    const quote = await fetchLiveQuote(depositType, rd.marketSymbol);
    const liveVal = calculateLiveHoldingValue(rd.units, quote.price);
    await onSaveDeposit(
      {
        depositType,
        name: rd.name,
        category: rd.category || '',
        monthlyAmount: rd.monthlyAmount,
        interestRate: rd.interestRate,
        compounding: rd.compounding,
        startDate: rd.startDate,
        endDate: rd.endDate,
        currentValue: liveVal !== undefined ? liveVal : rd.currentValue,
        marketSymbol: quote.symbol,
        units: rd.units,
        lastMarketPrice: quote.price,
        lastPriceUpdatedAt: quote.asOf,
        priceCurrency: quote.currency,
        notes: rd.notes || '',
      },
      rd.id,
      { silent: true }
    );
    return true;
  };

  const handleRefreshOne = async (rd: RecurringDepositRecord, depositType: DepositType) => {
    setRefreshingId(rd.id);
    try {
      await refreshSingleDeposit(rd, depositType);
      onNotify?.(`Updated live price for "${rd.name}"`);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : `Could not refresh price for "${rd.name}".`,
        'error'
      );
    } finally {
      setRefreshingId(null);
    }
  };

  const handleRefreshAll = async () => {
    if (trackedDeposits.length === 0) return;
    setRefreshingAll(true);
    let updated = 0;
    let failed = 0;
    try {
      const results = await Promise.allSettled(
        trackedDeposits.map(({ rd, depositType }) => refreshSingleDeposit(rd, depositType))
      );
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) updated += 1;
        else failed += 1;
      }
      if (updated > 0 && failed === 0) {
        onNotify?.(
          updated === 1 ? 'Updated 1 live market price' : `Updated ${updated} live market prices`
        );
      } else if (updated > 0 && failed > 0) {
        onNotify?.(`Updated ${updated} prices (${failed} failed to refresh)`, 'error');
      } else {
        onNotify?.('Could not refresh live prices right now.', 'error');
      }
    } finally {
      setRefreshingAll(false);
    }
  };

  const hasAnyItem = visibleDeposits.length > 0 || unconfiguredCategories.length > 0;
  const activeNoun =
    filter === 'all' ? 'investments' : DEPOSIT_TYPE_META[filter].pluralLabel.toLowerCase();

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Investments &amp; Deposits
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Track maturity, returns, and P&amp;L across RDs, FDs, SIPs, and share market holdings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {trackedDeposits.length > 0 && (
            <button
              type="button"
              disabled={refreshingAll}
              onClick={() => void handleRefreshAll()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingAll ? 'animate-spin' : ''}`} />
              <span>{refreshingAll ? 'Refreshing...' : 'Refresh prices'}</span>
            </button>
          )}
          {(['rd', 'fd', 'sip', 'stock'] as const).map((t) => {
            const isPrimary = (filter === 'all' && t === 'rd') || filter === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => openNewModal({ depositType: t, name: '', category: '' })}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  isPrimary
                    ? 'text-white bg-[#0D6E5C] hover:bg-[#0A5748]'
                    : 'text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#DCEEE9] border border-[#0D6E5C]/20'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add {DEPOSIT_TYPE_META[t].shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter tabs */}
      <div
        role="tablist"
        aria-label="Filter investments by type"
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200/80"
      >
        {(
          [
            { id: 'all', label: `All (${counts.all})` },
            { id: 'rd', label: `RD (${counts.rd})` },
            { id: 'fd', label: `FD (${counts.fd})` },
            { id: 'sip', label: `SIP (${counts.sip})` },
            { id: 'stock', label: `Shares (${counts.stock})` },
          ] as const
        ).map((tab) => {
          const isActive = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Total projected value</p>
          <p className="font-mono font-tabular text-lg sm:text-xl font-bold text-slate-900 mt-1.5">
            {formatCurrency(summary.totalProjected, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Total invested</p>
          <p className="font-mono font-tabular text-lg sm:text-xl font-semibold text-slate-800 mt-1.5">
            {formatCurrency(summary.totalInvested, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Est. returns / P&amp;L</p>
          <p
            className={`font-mono font-tabular text-lg sm:text-xl font-semibold mt-1.5 ${
              summary.totalGain >= 0 ? 'text-[#0D6E5C]' : 'text-red-600'
            }`}
          >
            {summary.totalGain >= 0 ? '+' : ''}
            {formatCurrency(summary.totalGain, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">
            {filter === 'all' ? 'Tracked plans' : `Tracked ${DEPOSIT_TYPE_META[filter].pluralLabel}`}
          </p>
          <p className="font-mono font-tabular text-lg sm:text-xl font-semibold text-slate-900 mt-1.5">
            {visibleDeposits.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {summary.maturedCount > 0
              ? `${summary.activeCount} active · ${summary.maturedCount} matured`
              : unconfiguredCategories.length > 0
                ? `${unconfiguredCategories.length} waiting for setup`
                : `${summary.activeCount} active`}
          </p>
        </div>
      </div>

      {!hasAnyItem && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <div className="w-11 h-11 rounded-full bg-[#ECF5F3] text-[#0D6E5C] flex items-center justify-center mx-auto mb-3">
            <TrendingUp className="w-5 h-5" />
          </div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            No {activeNoun} yet
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Add an RD, FD, SIP, or share market holding to calculate maturity amounts, expected
            returns, and portfolio P&amp;L. Savings subcategories starting with &quot;RD&quot;,
            &quot;FD&quot;, &quot;SIP&quot;, &quot;Stocks&quot;, or &quot;Share&quot; are detected
            automatically.
          </p>
        </div>
      )}

      {/* Configured investments */}
      {visibleDeposits.length > 0 && (
        <section className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-800">
            {filter === 'all'
              ? 'Active & scheduled investments'
              : `Active & scheduled ${DEPOSIT_TYPE_META[filter].pluralLabel}`}
          </h3>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {visibleDeposits.map(({ rd, depositType, calc, matchedStats }) => {
              const isRd = depositType === 'rd';
              const isFd = depositType === 'fd';
              const isSip = depositType === 'sip';
              const isStock = depositType === 'stock';
              const typeMeta = DEPOSIT_TYPE_META[depositType];

              const statusLabel = calc.isMatured
                ? isSip || isStock
                  ? 'Target reached'
                  : 'Matured'
                : calc.isUpcoming
                  ? 'Upcoming'
                  : 'Active';
              const statusClass = calc.isMatured
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : calc.isUpcoming
                  ? 'bg-sky-50 text-sky-800 border-sky-200'
                  : 'bg-slate-100 text-slate-700 border-slate-200';

              return (
                <article
                  key={rd.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded border ${TYPE_BADGE_STYLES[depositType]}`}
                        >
                          {typeMeta.shortLabel}
                        </span>
                        <h4 className="font-display text-base font-semibold text-slate-900 truncate">
                          {rd.name}
                        </h4>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${statusClass}`}
                        >
                          {statusLabel}
                        </span>
                      </div>
                      {rd.category && (
                        <p className="text-xs text-slate-500 mt-0.5 truncate">{rd.category}</p>
                      )}
                      {(isSip || isStock) && rd.marketSymbol && (
                        <p className="text-[11px] font-mono text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="font-semibold text-slate-700">{rd.marketSymbol}</span>
                          {typeof rd.units === 'number' && rd.units > 0 && (
                            <span>· {rd.units.toLocaleString(undefined, { maximumFractionDigits: 4 })} {isSip ? 'units' : 'sh'}</span>
                          )}
                          {typeof rd.lastMarketPrice === 'number' && rd.lastMarketPrice > 0 && (
                            <span>
                              · {rd.priceCurrency && rd.priceCurrency !== currency ? `${rd.priceCurrency} ` : ''}
                              {rd.priceCurrency && rd.priceCurrency !== currency
                                ? rd.lastMarketPrice.toLocaleString(undefined, { maximumFractionDigits: 4 })
                                : formatCurrency(rd.lastMarketPrice, currency)}
                              {isSip ? ' NAV' : ''}
                            </span>
                          )}
                          {rd.lastPriceUpdatedAt && (
                            <span className="text-slate-400">
                              ({formatDisplayDate(rd.lastPriceUpdatedAt.slice(0, 10))})
                            </span>
                          )}
                        </p>
                      )}
                      {rd.notes && (
                        <p className="text-xs text-slate-400 mt-0.5 truncate">{rd.notes}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {(isSip || isStock) && rd.marketSymbol && (
                        <button
                          type="button"
                          disabled={refreshingId === rd.id || refreshingAll}
                          onClick={() => void handleRefreshOne(rd, depositType)}
                          aria-label={`Refresh live price for ${rd.name}`}
                          title="Refresh live price"
                          className="p-1.5 text-slate-400 hover:text-[#0D6E5C] hover:bg-[#ECF5F3] rounded-lg disabled:opacity-50 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-4 h-4 ${refreshingId === rd.id ? 'animate-spin' : ''}`}
                          />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(rd)}
                        aria-label={`Edit ${rd.name}`}
                        className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === rd.id}
                        onClick={() => void handleDelete(rd)}
                        aria-label={`Delete ${rd.name}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Key parameters */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <p className="text-slate-500">
                        {isRd ? 'Monthly' : isSip ? 'Monthly SIP' : isFd ? 'Principal' : 'Invested'}
                      </p>
                      <p className="font-mono font-tabular font-semibold text-slate-900 mt-0.5">
                        {formatCurrency(rd.monthlyAmount, currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">
                        {isSip || isStock ? 'Exp. return' : 'Interest rate'}
                      </p>
                      <p className="font-mono font-tabular font-semibold text-slate-900 mt-0.5">
                        {rd.interestRate.toFixed(2).replace(/\.00$/, '')}% p.a.
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Tenure</p>
                      <p className="font-mono font-tabular font-semibold text-slate-900 mt-0.5">
                        {calc.tenureDays > 0 && calc.tenureDays < 28
                          ? `${calc.tenureDays}d`
                          : `${calc.tenureMonths} mo`}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">{isSip ? 'Frequency' : 'Compounding'}</p>
                      <p className="font-medium text-slate-800 mt-0.5">
                        {isSip
                          ? 'Monthly'
                          : compoundingLabel(rd.compounding).replace(' (Standard)', '')}
                      </p>
                    </div>
                  </div>

                  {/* Timeline & progress */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        {formatDisplayDate(rd.startDate)} → {formatDisplayDate(rd.endDate)}
                      </span>
                      <span className="font-mono font-tabular text-[11px] text-slate-500">
                        {isFd || isStock
                          ? `${calc.progressPct.toFixed(0)}% elapsed`
                          : `${calc.elapsedInstallments} / ${calc.tenureMonths} mo`}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${PROGRESS_BAR_STYLES[depositType]}`}
                        style={{ width: `${calc.progressPct}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>
                        {calc.isMatured
                          ? isSip || isStock
                            ? 'Target date reached'
                            : 'Tenure complete'
                          : calc.isUpcoming
                            ? `Starts ${formatDisplayDate(rd.startDate)}`
                            : isFd || isStock
                              ? `${isStock ? 'Target' : 'Matures'} ${formatDisplayDate(rd.endDate)}`
                              : `${calc.remainingInstallments} ${calc.remainingInstallments === 1 ? 'month' : 'months'} remaining`}
                      </span>
                      {matchedStats && matchedStats.transactionCount > 0 && (
                        <span className="font-mono font-tabular">
                          Logged: {formatCurrency(matchedStats.actualContributed, currency)} (
                          {matchedStats.transactionCount}{' '}
                          {matchedStats.transactionCount === 1 ? 'entry' : 'entries'})
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Calculation breakdown box below */}
                  <div className="mt-auto rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                    {(isStock || isSip) && calc.hasActualCurrentValue ? (
                      <>
                        <div className="grid grid-cols-3 gap-3">
                          <div>
                            <p className="text-[11px] text-slate-500">
                              {isSip ? 'Invested so far' : 'Invested'}
                            </p>
                            <p className="font-mono font-tabular text-sm font-semibold text-slate-800 mt-0.5">
                              {formatCurrency(calc.investedToDate, currency)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">Unrealized P&amp;L</p>
                            <p
                              className={`font-mono font-tabular text-sm font-semibold mt-0.5 ${
                                calc.actualGainLoss >= 0 ? 'text-[#0D6E5C]' : 'text-red-600'
                              }`}
                            >
                              {calc.actualGainLoss >= 0 ? '+' : ''}
                              {formatCurrency(calc.actualGainLoss, currency)}
                              <span className="text-[10px] font-normal ml-1">
                                ({calc.actualGainLossPct >= 0 ? '+' : ''}
                                {calc.actualGainLossPct.toFixed(1)}%)
                              </span>
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">Current value</p>
                            <p className="font-mono font-tabular text-sm font-bold text-slate-900 mt-0.5">
                              {formatCurrency(calc.estimatedCurrentValue, currency)}
                            </p>
                          </div>
                        </div>
                        <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-xs">
                          <span className="text-slate-500">
                            Projected by {formatDisplayDate(rd.endDate)}
                          </span>
                          <span className="font-mono font-tabular font-semibold text-slate-800">
                            {formatCurrency(calc.maturityAmount, currency)}
                          </span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="grid grid-cols-3 gap-3">
                          <div>
                            <p className="text-[11px] text-slate-500">
                              {isFd || isStock ? 'Invested' : 'Total invested'}
                            </p>
                            <p className="font-mono font-tabular text-sm font-semibold text-slate-800 mt-0.5">
                              {formatCurrency(calc.totalInvested, currency)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">
                              {isSip || isStock ? 'Est. returns' : 'Interest earned'}
                            </p>
                            <p className="font-mono font-tabular text-sm font-semibold text-[#0D6E5C] mt-0.5">
                              +{formatCurrency(calc.interestEarned, currency)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">
                              {isSip || isStock ? 'Projected value' : 'Maturity amount'}
                            </p>
                            <p className="font-mono font-tabular text-sm font-bold text-slate-900 mt-0.5">
                              {formatCurrency(calc.maturityAmount, currency)}
                            </p>
                          </div>
                        </div>
                        {!calc.isMatured && !calc.isUpcoming && calc.estimatedCurrentValue > 0 && (
                          <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-xs">
                            <span className="text-slate-500">Estimated value so far</span>
                            <span className="font-mono font-tabular font-semibold text-slate-800">
                              {formatCurrency(calc.estimatedCurrentValue, currency)}
                            </span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Auto-detected categories */}
      {unconfiguredCategories.length > 0 && (
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">
              Detected from your investment categories
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Set dates, amounts, and expected return rate to track maturity or P&amp;L.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {unconfiguredCategories.map((item) => {
              const isLumpSum = item.depositType === 'fd' || item.depositType === 'stock';
              const meta = DEPOSIT_TYPE_META[item.depositType];
              return (
                <div
                  key={item.categoryPath}
                  className="bg-white border border-dashed border-slate-300 rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded border ${TYPE_BADGE_STYLES[item.depositType]}`}
                      >
                        {meta.shortLabel}
                      </span>
                      <h4 className="font-display text-sm font-semibold text-slate-900 truncate">
                        {item.displayName}
                      </h4>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 truncate">{item.categoryPath}</p>
                    {item.transactionCount > 0 ? (
                      <p className="text-xs font-mono font-tabular text-slate-600 mt-2">
                        Saved so far: {formatCurrency(item.actualContributed, currency)} (
                        {item.transactionCount}{' '}
                        {item.transactionCount === 1 ? 'entry' : 'entries'})
                      </p>
                    ) : (
                      <p className="text-xs text-slate-400 mt-2">No transactions logged yet</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openNewModal({
                        depositType: item.depositType,
                        name: item.displayName,
                        category: item.categoryPath,
                        monthlyAmount: isLumpSum
                          ? item.actualContributed > 0
                            ? item.actualContributed
                            : undefined
                          : item.latestAmount > 0
                            ? item.latestAmount
                            : undefined,
                        startDate: item.earliestDate || undefined,
                      })
                    }
                    className="w-full py-2 px-3 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#DCEEE9] rounded-lg transition-colors cursor-pointer"
                  >
                    Set details &amp; rate
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <RecurringDepositModal
        open={modalOpen}
        currency={currency}
        editingRd={editingRd}
        prefill={prefill}
        categoryOptions={categoryOptions}
        onSave={onSaveDeposit}
        onClose={() => {
          setModalOpen(false);
          setEditingRd(null);
          setPrefill(null);
        }}
      />
    </div>
  );
}
