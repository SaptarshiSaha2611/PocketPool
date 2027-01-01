import { useMemo } from 'react';
import { AlertTriangle, ArrowUpRight, Plus } from 'lucide-react';
import type {
  AppView,
  BudgetRecord,
  CurrencyCode,
  CustomCategoryKind,
  CustomCategoryRecord,
  FriendBalanceSummary,
  JointAccountEntryRecord,
  JointAccountRecord,
  QuickPresetRecord,
  SettlementDirection,
  TransactionRecord,
} from '../types';
import type { QuickPresetInput } from '../lib/firestoreService';
import {
  computeBudgetStatuses,
  computeCashFlow,
  computeCategoryBreakdown,
  computeJointAccountSummary,
  formatCurrency,
  formatDisplayDate,
  formatMonthLabel,
} from '../lib/accounting';
import { SpendingChartsPanel, type ChartEntry } from './SpendingChartsPanel';
import { QuickAddBar } from './quickAdd/QuickAddBar';

interface OverviewViewProps {
  transactions: TransactionRecord[];
  budgets: BudgetRecord[];
  friendBalances: FriendBalanceSummary[];
  jointAccounts: JointAccountRecord[];
  jointEntriesByAccount: Record<string, JointAccountEntryRecord[]>;
  currency: CurrencyCode;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  availableMonths: string[];
  onNavigate: (view: AppView) => void;
  onAddNew: () => void;
  onLoadSample: () => Promise<void>;
  loadingSample: boolean;
  onSettleUp: (prefill: {
    counterpartyId: string;
    counterpartyName: string;
    counterpartyEmail?: string;
    amount: number;
    direction: SettlementDirection;
    groupId?: string;
    groupName?: string;
  }) => void;
  quickPresets: QuickPresetRecord[];
  busyPresetId: string | null;
  customCategories: CustomCategoryRecord[];
  onRunQuickPreset: (preset: QuickPresetRecord) => Promise<void>;
  onCreateQuickPreset: (input: QuickPresetInput) => Promise<void>;
  onUpdateQuickPreset: (presetId: string, input: QuickPresetInput) => Promise<void>;
  onDeleteQuickPreset: (preset: QuickPresetRecord) => Promise<void>;
  onAddCategory: (name: string, kind: CustomCategoryKind) => Promise<CustomCategoryRecord>;
  onRenameCategory: (category: CustomCategoryRecord, newName: string) => Promise<string>;
  onDeleteCategory: (category: CustomCategoryRecord) => Promise<void>;
}

export function OverviewView({
  transactions,
  budgets,
  friendBalances,
  jointAccounts,
  jointEntriesByAccount,
  currency,
  selectedMonth,
  onChangeMonth,
  availableMonths,
  onNavigate,
  onAddNew,
  onLoadSample,
  loadingSample,
  onSettleUp,
  quickPresets,
  busyPresetId,
  customCategories,
  onRunQuickPreset,
  onCreateQuickPreset,
  onUpdateQuickPreset,
  onDeleteQuickPreset,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
}: OverviewViewProps) {
  const cashFlow = useMemo(
    () => computeCashFlow(transactions, selectedMonth),
    [transactions, selectedMonth]
  );

  const categoryBreakdown = useMemo(
    () => computeCategoryBreakdown(transactions, selectedMonth),
    [transactions, selectedMonth]
  );

  const budgetStatuses = useMemo(
    () => computeBudgetStatuses(budgets, transactions, selectedMonth).slice(0, 4),
    [budgets, transactions, selectedMonth]
  );

  const recentTx = useMemo(
    () =>
      [...transactions]
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
        .slice(0, 6),
    [transactions]
  );

  const pendingFriends = useMemo(
    () => friendBalances.filter((f) => Math.abs(f.netBalance) > 0.005).slice(0, 5),
    [friendBalances]
  );

  const chartEntries = useMemo<ChartEntry[]>(() => {
    const list: ChartEntry[] = [];
    for (const tx of transactions) {
      if (tx.type === 'expense') {
        list.push({
          type: 'expense',
          amount: tx.personalShare,
          category: tx.category,
          date: tx.date,
        });
      } else if (tx.type === 'income') {
        list.push({
          type: 'income',
          amount: tx.amount,
          category: tx.category,
          date: tx.date,
        });
      }
    }
    return list;
  }, [transactions]);

  const jointTotals = useMemo(() => {
    let balance = 0;
    let monthDeposits = 0;
    let monthExpenses = 0;
    let monthWithdrawals = 0;
    for (const acc of jointAccounts) {
      const s = computeJointAccountSummary(
        acc,
        [],
        jointEntriesByAccount[acc.id] || [],
        selectedMonth,
        ''
      );
      balance += s.currentBalance;
      monthDeposits += s.monthDeposits;
      monthExpenses += s.monthExpenses;
      monthWithdrawals += s.monthWithdrawals;
    }
    return { balance, monthDeposits, monthExpenses, monthWithdrawals };
  }, [jointAccounts, jointEntriesByAccount, selectedMonth]);

  const quickAddBar = (
    <QuickAddBar
      presets={quickPresets}
      currency={currency}
      busyPresetId={busyPresetId}
      jointAccounts={jointAccounts}
      customCategories={customCategories}
      onRunPreset={onRunQuickPreset}
      onCreatePreset={onCreateQuickPreset}
      onUpdatePreset={onUpdateQuickPreset}
      onDeletePreset={onDeleteQuickPreset}
      onAddCategory={onAddCategory}
      onRenameCategory={onRenameCategory}
      onDeleteCategory={onDeleteCategory}
    />
  );

  if (transactions.length === 0 && jointAccounts.length === 0) {
    return (
      <div className="space-y-6 max-w-2xl mx-auto mt-4">
        {quickAddBar}
        <div className="bg-white border border-slate-200 rounded-xl p-10 sm:p-14 text-center">
          <p className="text-xs font-medium text-[#0D6E5C] mb-2">Welcome to PocketPool</p>
          <h2 className="font-display text-2xl font-semibold text-slate-900 mb-3 [text-wrap:balance]">
            Your unified personal and shared ledger is ready.
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-8">
            Start by logging your first personal expense, income deposit, or shared bill—or load a
            sample ledger with roommate rent, a weekend trip, and monthly budgets to see how
            everything reconciles.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={onAddNew}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add first transaction
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              disabled={loadingSample}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {loadingSample ? 'Loading sample ledger...' : 'Load sample ledger'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Month selector bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <select
            aria-label="Overview month"
            value={selectedMonth}
            onChange={(e) => onChangeMonth(e.target.value)}
            className="px-3 py-2 text-sm font-medium bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-500 hidden sm:inline">
            Personal ledger only · Joint accounts are tracked separately
          </span>
        </div>
      </div>

      {/* Quick Add Buttons */}
      {quickAddBar}

      {/* 2-column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1.5">True personal spending</p>
          <p className="font-mono text-2xl font-semibold font-tabular text-slate-900">
            {formatCurrency(cashFlow.personalSpending, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            Cash outflow {formatCurrency(cashFlow.cashOut, currency)}
            {cashFlow.jointExtraPaid > 0 &&
              ` · incl. ${formatCurrency(cashFlow.jointExtraPaid, currency)} joint extra`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1.5">Net cash flow</p>
          <p
            className={`font-mono text-2xl font-semibold font-tabular ${
              cashFlow.netCashFlow >= 0 ? 'text-[#0D6E5C]' : 'text-red-700'
            }`}
          >
            {cashFlow.netCashFlow >= 0 ? '+' : '-'}
            {formatCurrency(Math.abs(cashFlow.netCashFlow), currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            Income {formatCurrency(cashFlow.incomeTotal, currency)}
            {cashFlow.reimbursementsReceived > cashFlow.jointReimbursed &&
              ` · +${formatCurrency(cashFlow.reimbursementsReceived - cashFlow.jointReimbursed, currency)} settled`}
            {cashFlow.jointReimbursed > 0 &&
              ` · +${formatCurrency(cashFlow.jointReimbursed, currency)} joint reimbursed`}
          </p>
        </div>
      </div>

      {/* Joint Accounts Snapshot (separate pooled ledger) */}
      {jointAccounts.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-slate-500">
              Separate pooled ledger · Not included in personal spending or net cash flow
            </p>
            <button
              type="button"
              onClick={() => onNavigate('joint')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0D6E5C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Open joint accounts</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-6 sm:gap-10">
            <div>
              <p className="text-xs text-slate-500 mb-0.5">
                {jointAccounts.length === 1
                  ? jointAccounts[0].name
                  : `${jointAccounts.length} joint accounts`}
              </p>
              <p
                className={`font-mono text-xl font-semibold font-tabular ${
                  jointTotals.balance >= 0 ? 'text-slate-900' : 'text-red-700'
                }`}
              >
                {formatCurrency(jointTotals.balance, currency)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 mb-0.5">Pooled deposits ({formatMonthLabel(selectedMonth)})</p>
              <p className="font-mono text-base font-semibold font-tabular text-[#0D6E5C]">
                +{formatCurrency(jointTotals.monthDeposits, currency)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 mb-0.5">Joint spending ({formatMonthLabel(selectedMonth)})</p>
              <p className="font-mono text-base font-semibold font-tabular text-slate-900">
                {formatCurrency(jointTotals.monthExpenses, currency)}
              </p>
            </div>
            {jointTotals.monthWithdrawals > 0 && (
              <div>
                <p className="text-xs text-slate-500 mb-0.5">Withdrawals ({formatMonthLabel(selectedMonth)})</p>
                <p className="font-mono text-base font-semibold font-tabular text-slate-700">
                  {formatCurrency(jointTotals.monthWithdrawals, currency)}
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Daily Trend & Category Donut Charts */}
      <SpendingChartsPanel
        entries={chartEntries}
        currency={currency}
        expenseLabel="Expense"
        incomeLabel="Income"
        defaultPeriod="this_month"
        contextLabel="Personal share"
      />

      {/* Category Breakdown */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
        <div className="mb-5">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Spending by category
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Personal share in {formatMonthLabel(selectedMonth)}
          </p>
        </div>

        {categoryBreakdown.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">
            No personal expenses logged for this month yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
            {categoryBreakdown.slice(0, 6).map((item) => (
              <div key={item.category}>
                <div className="flex items-baseline justify-between text-sm mb-1.5">
                  <span className="font-medium text-slate-800">{item.category}</span>
                  <span className="font-mono text-xs font-tabular text-slate-600">
                    {formatCurrency(item.amount, currency)} · {item.sharePct.toFixed(0)}%
                  </span>
                </div>
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0D6E5C] rounded-full"
                    style={{ width: `${Math.min(100, item.sharePct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Balances + Budgets Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Pending IOU Balances */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Open friend balances
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('friends')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0D6E5C] hover:underline cursor-pointer"
            >
              <span>View all</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {pendingFriends.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              All shared balances are completely settled up.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {pendingFriends.map((fb) => (
                <li key={fb.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{fb.name}</p>
                    <p className="text-xs text-slate-500">
                      {fb.netBalance > 0 ? 'Owes you' : 'You owe'}{' '}
                      <span
                        className={`font-mono font-tabular font-medium ${
                          fb.netBalance > 0 ? 'text-[#0D6E5C]' : 'text-red-700'
                        }`}
                      >
                        {formatCurrency(Math.abs(fb.netBalance), currency)}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const singleGroup =
                        fb.byGroup.length === 1 && fb.byGroup[0].groupId
                          ? fb.byGroup[0]
                          : null;
                      onSettleUp({
                        counterpartyId: fb.id,
                        counterpartyName: fb.name,
                        counterpartyEmail: fb.email || '',
                        amount: Math.abs(fb.netBalance),
                        direction:
                          fb.netBalance > 0 ? 'received_from_them' : 'paid_to_them',
                        groupId: singleGroup?.groupId,
                        groupName: singleGroup?.groupName,
                      });
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Settle
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Budget Pulse */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Budget pulse
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('budgets')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0D6E5C] hover:underline cursor-pointer"
            >
              <span>Manage budgets</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {budgetStatuses.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              No monthly budgets configured yet. Add caps to track personal share spend.
            </p>
          ) : (
            <div className="space-y-3">
              {budgetStatuses.map(({ budget, spent, remaining, percentUsed, state }) => {
                const isOver = state === 'over_budget';
                const isNear = state === 'near_limit';
                return (
                  <div
                    key={budget.id}
                    className={`rounded-lg px-3 py-2.5 border ${
                      isOver
                        ? 'bg-rose-50/70 border-rose-200/85'
                        : isNear
                          ? 'bg-amber-50/45 border-amber-200/70'
                          : 'bg-transparent border-transparent px-0 py-1'
                    }`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm mb-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isOver && (
                          <AlertTriangle
                            className="w-3.5 h-3.5 text-rose-600 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="font-medium text-slate-900 truncate">
                          {budget.category}
                        </span>
                        <span
                          className={`text-xs font-medium whitespace-nowrap ${
                            isOver
                              ? 'text-rose-700'
                              : isNear
                                ? 'text-amber-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {isOver
                            ? `Over by ${formatCurrency(Math.abs(remaining), currency)}`
                            : isNear
                              ? `Near limit (${Math.round(percentUsed)}%)`
                              : 'On track'}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-xs font-tabular whitespace-nowrap ${
                          isOver ? 'font-semibold text-rose-800' : 'text-slate-700'
                        }`}
                      >
                        {formatCurrency(spent, currency)} /{' '}
                        {formatCurrency(budget.monthlyLimit, currency)}
                      </span>
                    </div>
                    <div
                      className={`h-2 w-full rounded-full overflow-hidden ${
                        isOver ? 'bg-rose-100' : isNear ? 'bg-amber-100/80' : 'bg-slate-100'
                      }`}
                    >
                      <div
                        className={`h-full rounded-full ${
                          isOver
                            ? 'bg-rose-600'
                            : isNear
                              ? 'bg-amber-500'
                              : 'bg-[#0D6E5C]'
                        }`}
                        style={{ width: `${Math.min(100, percentUsed)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Recent Unified Activity */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Recent activity
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0D6E5C] hover:underline cursor-pointer"
          >
            <span>Open full ledger</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6">Entry</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Date</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Total bill</th>
                <th className="py-2.5 px-6 text-right whitespace-nowrap">Your share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {recentTx.map((tx) => (
                <tr key={tx.id} className="hover:bg-slate-50/60">
                  <td className="py-3 px-6">
                    <p className="font-medium text-slate-900">{tx.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {tx.isJointSynced
                        ? tx.settlementDirection === 'received_from_them'
                          ? `Joint reimbursement · ${tx.groupName || 'Joint Account'}`
                          : `Joint extra · ${tx.groupName || 'Joint Account'}`
                        : tx.type === 'settlement'
                          ? 'Settlement'
                          : tx.category}
                      {!tx.isJointSynced && tx.isShared && tx.type === 'expense' && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{tx.groupName || 'Shared'}</span>
                        </>
                      )}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-xs font-mono text-slate-500 whitespace-nowrap">
                    {formatDisplayDate(tx.date)}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-mono font-tabular whitespace-nowrap ${
                      tx.type === 'income' ||
                      (tx.isJointSynced && tx.settlementDirection === 'received_from_them')
                        ? 'text-[#0D6E5C] font-medium'
                        : 'text-slate-700'
                    }`}
                  >
                    {tx.type === 'income' ||
                    (tx.isJointSynced && tx.settlementDirection === 'received_from_them')
                      ? `+${formatCurrency(tx.amount, currency)}`
                      : formatCurrency(tx.amount, currency)}
                  </td>
                  <td className="py-3 px-6 text-right font-mono font-tabular font-medium text-slate-900 whitespace-nowrap">
                    {tx.type === 'expense' ? formatCurrency(tx.personalShare, currency) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
