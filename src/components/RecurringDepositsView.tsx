import { useMemo, useState } from 'react';
import { Calendar, Pencil, PiggyBank, Plus, Trash2 } from 'lucide-react';
import type {
  CurrencyCode,
  CustomCategoryRecord,
  RecurringDepositRecord,
  TransactionRecord,
} from '../types';
import type { RecurringDepositInput } from '../lib/firestoreService';
import { formatCurrency, formatDisplayDate } from '../lib/accounting';
import { roundMoney } from '../lib/validation';
import {
  calculateRdMaturity,
  collectRdCategoryStats,
  compoundingLabel,
  getUnconfiguredRdCategories,
} from '../lib/recurringDeposits';
import { getActiveCustomCategories } from './categories/categoryTree';
import { RecurringDepositModal, type RdModalPrefill } from './RecurringDepositModal';

interface RecurringDepositsViewProps {
  deposits: RecurringDepositRecord[];
  customCategories: CustomCategoryRecord[];
  transactions: TransactionRecord[];
  currency: CurrencyCode;
  onSaveDeposit: (input: RecurringDepositInput, editId?: string) => Promise<void>;
  onDeleteDeposit: (rd: RecurringDepositRecord) => Promise<void>;
}

export function RecurringDepositsView({
  deposits,
  customCategories,
  transactions,
  currency,
  onSaveDeposit,
  onDeleteDeposit,
}: RecurringDepositsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRd, setEditingRd] = useState<RecurringDepositRecord | null>(null);
  const [prefill, setPrefill] = useState<RdModalPrefill | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const rdCategoryStats = useMemo(
    () => collectRdCategoryStats(customCategories, transactions),
    [customCategories, transactions]
  );

  const unconfiguredCategories = useMemo(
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
        const calc = calculateRdMaturity({
          monthlyAmount: rd.monthlyAmount,
          interestRate: rd.interestRate,
          startDate: rd.startDate,
          endDate: rd.endDate,
          compounding: rd.compounding,
        });
        const matchedStats = rd.category
          ? rdCategoryStats.get(rd.category.trim().toLowerCase())
          : undefined;
        return { rd, calc, matchedStats };
      }),
    [deposits, rdCategoryStats]
  );

  const summary = useMemo(() => {
    let totalMaturity = 0;
    let totalInvested = 0;
    let totalInterest = 0;
    let activeCount = 0;
    let maturedCount = 0;

    for (const { calc } of enrichedDeposits) {
      totalMaturity += calc.maturityAmount;
      totalInvested += calc.totalInvested;
      totalInterest += calc.interestEarned;
      if (calc.isMatured) maturedCount += 1;
      else activeCount += 1;
    }

    return {
      totalMaturity: roundMoney(totalMaturity),
      totalInvested: roundMoney(totalInvested),
      totalInterest: roundMoney(totalInterest),
      activeCount,
      maturedCount,
    };
  }, [enrichedDeposits]);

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

  const hasAnyItem = enrichedDeposits.length > 0 || unconfiguredCategories.length > 0;

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Recurring Deposits (RD)
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Track tenure, interest rates, and maturity amounts for your RD savings plans.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openNewModal(null)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add RD</span>
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Total maturity value</p>
          <p className="font-mono font-tabular text-lg sm:text-xl font-bold text-slate-900 mt-1.5">
            {formatCurrency(summary.totalMaturity, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Total invested</p>
          <p className="font-mono font-tabular text-lg sm:text-xl font-semibold text-slate-800 mt-1.5">
            {formatCurrency(summary.totalInvested, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Est. interest earned</p>
          <p className="font-mono font-tabular text-lg sm:text-xl font-semibold text-[#0D6E5C] mt-1.5">
            +{formatCurrency(summary.totalInterest, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Configured RDs</p>
          <p className="font-mono font-tabular text-lg sm:text-xl font-semibold text-slate-900 mt-1.5">
            {enrichedDeposits.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {summary.maturedCount > 0
              ? `${summary.activeCount} active · ${summary.maturedCount} matured`
              : unconfiguredCategories.length > 0
                ? `${unconfiguredCategories.length} waiting for rate & dates`
                : `${summary.activeCount} active`}
          </p>
        </div>
      </div>

      {!hasAnyItem && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <div className="w-11 h-11 rounded-full bg-[#ECF5F3] text-[#0D6E5C] flex items-center justify-center mx-auto mb-3">
            <PiggyBank className="w-5 h-5" />
          </div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            No recurring deposits yet
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Add your RD start date, end date, monthly deposit, and interest rate to calculate what
            you will get at maturity. Any Savings subcategory starting with &quot;RD&quot; is also
            detected automatically.
          </p>
          <button
            type="button"
            onClick={() => openNewModal(null)}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add your first RD</span>
          </button>
        </div>
      )}

      {/* Configured RDs */}
      {enrichedDeposits.length > 0 && (
        <section className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-800">Active &amp; scheduled RDs</h3>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {enrichedDeposits.map(({ rd, calc, matchedStats }) => {
              const statusLabel = calc.isMatured
                ? 'Matured'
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
                      {rd.notes && (
                        <p className="text-xs text-slate-400 mt-0.5 truncate">{rd.notes}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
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

                  {/* Tenure & rate details */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <p className="text-slate-500">Monthly</p>
                      <p className="font-mono font-tabular font-semibold text-slate-900 mt-0.5">
                        {formatCurrency(rd.monthlyAmount, currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Interest rate</p>
                      <p className="font-mono font-tabular font-semibold text-slate-900 mt-0.5">
                        {rd.interestRate.toFixed(2).replace(/\.00$/, '')}% p.a.
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Tenure</p>
                      <p className="font-mono font-tabular font-semibold text-slate-900 mt-0.5">
                        {calc.tenureMonths} mo
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Compounding</p>
                      <p className="font-medium text-slate-800 mt-0.5">
                        {compoundingLabel(rd.compounding).replace(' (Standard)', '')}
                      </p>
                    </div>
                  </div>

                  {/* Dates & progress */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        {formatDisplayDate(rd.startDate)} → {formatDisplayDate(rd.endDate)}
                      </span>
                      <span className="font-mono font-tabular text-[11px] text-slate-500">
                        {calc.elapsedInstallments} / {calc.tenureMonths} mo
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0D6E5C] rounded-full transition-all"
                        style={{ width: `${calc.progressPct}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>
                        {calc.isMatured
                          ? 'Tenure complete'
                          : calc.isUpcoming
                            ? `Starts ${formatDisplayDate(rd.startDate)}`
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
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <p className="text-[11px] text-slate-500">Total invested</p>
                        <p className="font-mono font-tabular text-sm font-semibold text-slate-800 mt-0.5">
                          {formatCurrency(calc.totalInvested, currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">Interest earned</p>
                        <p className="font-mono font-tabular text-sm font-semibold text-[#0D6E5C] mt-0.5">
                          +{formatCurrency(calc.interestEarned, currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">Maturity amount</p>
                        <p className="font-mono font-tabular text-sm font-bold text-slate-900 mt-0.5">
                          {formatCurrency(calc.maturityAmount, currency)}
                        </p>
                      </div>
                    </div>
                    {!calc.isMatured && !calc.isUpcoming && calc.elapsedInstallments > 0 && (
                      <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-xs">
                        <span className="text-slate-500">Estimated value so far</span>
                        <span className="font-mono font-tabular font-semibold text-slate-800">
                          {formatCurrency(calc.estimatedCurrentValue, currency)}
                        </span>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Auto-detected RD categories from Savings subcategories */}
      {unconfiguredCategories.length > 0 && (
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">
              Detected from your RD categories
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Set the start date, end date, and interest rate to calculate maturity value.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {unconfiguredCategories.map((item) => (
              <div
                key={item.categoryPath}
                className="bg-white border border-dashed border-slate-300 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <h4 className="font-display text-sm font-semibold text-slate-900">
                    {item.displayName}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">{item.categoryPath}</p>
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
                      name: item.displayName,
                      category: item.categoryPath,
                      monthlyAmount: item.latestAmount > 0 ? item.latestAmount : undefined,
                      startDate: item.earliestDate || undefined,
                    })
                  }
                  className="w-full py-2 px-3 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#DCEEE9] rounded-lg transition-colors cursor-pointer"
                >
                  Set tenure &amp; rate
                </button>
              </div>
            ))}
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
