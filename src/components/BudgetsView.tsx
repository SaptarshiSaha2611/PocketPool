import { useMemo, useState } from 'react';
import { AlertTriangle, Pencil, Plus, Trash2 } from 'lucide-react';
import type {
  BudgetRecord,
  CurrencyCode,
  CustomCategoryKind,
  CustomCategoryRecord,
  ExpenseCategory,
  TransactionRecord,
  UserSettings,
} from '../types';
import { EXPENSE_CATEGORIES, mergeCategories, splitCategoryPath } from '../lib/validation';
import {
  computeBudgetStatuses,
  computeCashFlow,
  computeCategoryBreakdown,
  formatCurrency,
  formatMonthLabel,
} from '../lib/accounting';
import { CategorySelect } from './CategorySelect';
import {
  getActiveCustomCategories,
  getVisibleBuiltInOptions,
} from './categories/categoryTree';

interface BudgetsViewProps {
  budgets: BudgetRecord[];
  transactions: TransactionRecord[];
  settings: UserSettings;
  currency: CurrencyCode;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  availableMonths: string[];
  onSaveBudget: (
    category: ExpenseCategory,
    monthlyLimit: number,
    existing?: BudgetRecord
  ) => Promise<void>;
  onDeleteBudget: (budget: BudgetRecord) => Promise<void>;
  onUpdateIncomeGoal: (goal: number) => Promise<void>;
  customCategories: CustomCategoryRecord[];
  onAddCategory: (name: string, kind: CustomCategoryKind) => Promise<CustomCategoryRecord>;
  onRenameCategory: (category: CustomCategoryRecord, newName: string) => Promise<string>;
  onDeleteCategory: (category: CustomCategoryRecord) => Promise<void>;
}

export function BudgetsView({
  budgets,
  transactions,
  settings,
  currency,
  selectedMonth,
  onChangeMonth,
  availableMonths,
  onSaveBudget,
  onDeleteBudget,
  onUpdateIncomeGoal,
  customCategories,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
}: BudgetsViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BudgetRecord | null>(null);
  const [category, setCategory] = useState<ExpenseCategory>('Groceries');
  const [limitStr, setLimitStr] = useState('');
  const [saving, setSaving] = useState(false);

  const [editingGoal, setEditingGoal] = useState(false);
  const [goalStr, setGoalStr] = useState(String(settings.monthlyIncomeGoal || 0));

  const statuses = useMemo(
    () => computeBudgetStatuses(budgets, transactions, selectedMonth),
    [budgets, transactions, selectedMonth]
  );

  const cashFlow = useMemo(
    () => computeCashFlow(transactions, selectedMonth),
    [transactions, selectedMonth]
  );

  const totalBudgeted = useMemo(
    () => budgets.reduce((sum, b) => sum + b.monthlyLimit, 0),
    [budgets]
  );
  const totalBudgetedSpend = useMemo(
    () => statuses.reduce((sum, s) => sum + s.spent, 0),
    [statuses]
  );
  const overBudgetCount = useMemo(
    () => statuses.filter((s) => s.state === 'over_budget').length,
    [statuses]
  );
  const isTotalOverBudget = totalBudgeted > 0 && totalBudgetedSpend > totalBudgeted;

  const allExpenseCategories = useMemo(
    () =>
      mergeCategories(
        getVisibleBuiltInOptions(EXPENSE_CATEGORIES, customCategories, 'expense'),
        getActiveCustomCategories(customCategories)
          .filter((c) => c.kind === 'expense')
          .map((c) => c.name)
      ),
    [customCategories]
  );

  const usedCategories = useMemo(
    () => budgets.filter((b) => b.id !== editing?.id).map((b) => b.category),
    [budgets, editing]
  );

  const availableCategories = useMemo(() => {
    const used = new Set(usedCategories.map((u) => u.toLowerCase()));
    return allExpenseCategories.filter((c) => !used.has(c.toLowerCase()));
  }, [allExpenseCategories, usedCategories]);

  const unbudgetedCategories = useMemo(() => {
    const budgetedParents = new Set(
      budgets.map((b) => splitCategoryPath(b.category).parent.toLowerCase())
    );
    return computeCategoryBreakdown(transactions, selectedMonth).filter(
      (item) => item.amount > 0 && !budgetedParents.has(item.category.toLowerCase())
    );
  }, [budgets, transactions, selectedMonth]);

  const openAdd = (presetCategory?: ExpenseCategory) => {
    const firstOpen = presetCategory || availableCategories[0] || 'Other';
    setEditing(null);
    setCategory(firstOpen);
    setLimitStr('');
    setFormOpen(true);
    if (presetCategory) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const openEdit = (b: BudgetRecord) => {
    setEditing(b);
    setCategory(b.category);
    setLimitStr(String(b.monthlyLimit));
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(limitStr);
    if (!Number.isFinite(num) || num <= 0) return;
    setSaving(true);
    try {
      await onSaveBudget(category, num, editing ?? undefined);
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleGoalSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(goalStr);
    if (!Number.isFinite(num) || num < 0) return;
    await onUpdateIncomeGoal(num);
    setEditingGoal(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <select
            aria-label="Budget month"
            value={selectedMonth}
            onChange={(e) => onChangeMonth(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-500">
            Measured on your personal share of expenses
          </span>
        </div>

        <button
          type="button"
          onClick={() => openAdd()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Set category budget
        </button>
      </div>

      {/* Top 3-column summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div
          className={`rounded-xl p-5 border ${
            isTotalOverBudget || overBudgetCount > 0
              ? 'bg-rose-50/50 border-rose-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <p className="text-xs text-slate-600">Budgeted spend</p>
            {overBudgetCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700">
                <AlertTriangle className="w-3.5 h-3.5" />
                {overBudgetCount} over limit
              </span>
            )}
          </div>
          <p
            className={`font-mono text-2xl font-semibold font-tabular ${
              isTotalOverBudget ? 'text-rose-800' : 'text-slate-900'
            }`}
          >
            {formatCurrency(totalBudgetedSpend, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            of {formatCurrency(totalBudgeted, currency)} total monthly caps
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1.5">Real savings</p>
          <p
            className={`font-mono text-2xl font-semibold font-tabular ${
              cashFlow.realSavings >= 0 ? 'text-[#0D6E5C]' : 'text-red-700'
            }`}
          >
            {formatCurrency(cashFlow.realSavings, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            {cashFlow.incomeTotal > 0
              ? `${cashFlow.savingsRate.toFixed(1)}% savings rate`
              : 'Log income to calculate savings rate'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-xs text-slate-500">Monthly income target</p>
            {!editingGoal && (
              <button
                type="button"
                onClick={() => {
                  setGoalStr(String(settings.monthlyIncomeGoal || 0));
                  setEditingGoal(true);
                }}
                className="text-xs font-medium text-[#0D6E5C] hover:underline cursor-pointer"
              >
                Edit
              </button>
            )}
          </div>
          {editingGoal ? (
            <form onSubmit={handleGoalSave} className="flex items-center gap-2 mt-1">
              <input
                type="number"
                min="0"
                step="1"
                value={goalStr}
                onChange={(e) => setGoalStr(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm font-mono font-tabular border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-medium text-white bg-[#0D6E5C] rounded-lg cursor-pointer"
              >
                Save
              </button>
            </form>
          ) : (
            <>
              <p className="font-mono text-2xl font-semibold font-tabular text-slate-900">
                {formatCurrency(settings.monthlyIncomeGoal || 0, currency)}
              </p>
              <p className="text-xs text-slate-500 mt-1.5">
                {formatCurrency(cashFlow.incomeTotal, currency)} earned this month
              </p>
            </>
          )}
        </div>
      </div>

      {/* Inline Add/Edit Budget Form */}
      {formOpen && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-end gap-4"
        >
          <div className="flex-1">
            <CategorySelect
              id="budget-cat"
              label="Category"
              value={category}
              onChange={(next) => setCategory(next as ExpenseCategory)}
              builtInOptions={EXPENSE_CATEGORIES}
              kind="expense"
              customCategories={customCategories}
              onAddCategory={onAddCategory}
              onRenameCategory={onRenameCategory}
              onDeleteCategory={onDeleteCategory}
              disabled={Boolean(editing)}
              hiddenOptions={usedCategories}
            />
          </div>
          <div className="flex-1">
            <label htmlFor="budget-limit" className="block text-xs font-medium text-slate-700 mb-1.5">
              Monthly limit ({currency})
            </label>
            <input
              id="budget-limit"
              type="number"
              min="1"
              step="0.01"
              required
              placeholder="500.00"
              value={limitStr}
              onChange={(e) => setLimitStr(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save budget'}
            </button>
          </div>
        </form>
      )}

      {/* Budget List */}
      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {statuses.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
              No category budgets yet
            </h3>
            <p className="text-sm text-slate-500 mb-5">
              Create monthly spending limits for Dining, Groceries, or Travel. Shared expenses only
              count your own share.
            </p>
            <button
              type="button"
              onClick={() => openAdd()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create first budget
            </button>
          </div>
        ) : (
          statuses.map(({ budget, spent, remaining, percentUsed, state }) => {
            const barWidth = Math.min(100, Math.max(0, percentUsed));
            const isOver = state === 'over_budget';
            const isNear = state === 'near_limit';
            const barColor = isOver
              ? 'bg-rose-600'
              : isNear
                ? 'bg-amber-500'
                : 'bg-[#0D6E5C]';
            const statusText = isOver
              ? 'Over budget'
              : isNear
                ? 'Near limit'
                : 'On track';
            const statusColor = isOver
              ? 'text-rose-700'
              : isNear
                ? 'text-amber-700'
                : 'text-[#0D6E5C]';
            const rowStyle = isOver
              ? 'bg-rose-50/55 border-l-4 border-l-rose-600'
              : isNear
                ? 'bg-amber-50/35 border-l-4 border-l-amber-500'
                : 'bg-white border-l-4 border-l-transparent';

            return (
              <div key={budget.id} className={`p-5 space-y-3 transition-colors ${rowStyle}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        {budget.category}
                      </h3>
                      {isOver && (
                        <AlertTriangle
                          className="w-4 h-4 text-rose-600 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      <span className={`font-semibold ${statusColor}`}>
                        {statusText} · {Math.round(percentUsed)}%
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span className={isOver ? 'font-medium text-rose-800' : undefined}>
                        {remaining >= 0
                          ? `${formatCurrency(remaining, currency)} remaining`
                          : `${formatCurrency(Math.abs(remaining), currency)} over limit`}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <span
                      className={`font-mono text-sm font-tabular ${
                        isOver ? 'font-semibold text-rose-800' : 'text-slate-900'
                      }`}
                    >
                      {formatCurrency(spent, currency)}{' '}
                      <span className={isOver ? 'font-normal text-rose-600/80' : 'text-slate-400'}>
                        / {formatCurrency(budget.monthlyLimit, currency)}
                      </span>
                    </span>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(budget)}
                        aria-label={`Edit ${budget.category} budget`}
                        className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-white/80 rounded cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBudget(budget)}
                        aria-label={`Delete ${budget.category} budget`}
                        className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-100/70 rounded cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                <div
                  className={`h-2 w-full rounded-full overflow-hidden ${
                    isOver ? 'bg-rose-100' : isNear ? 'bg-amber-100/80' : 'bg-slate-100'
                  }`}
                >
                  <div
                    className={`h-full rounded-full transition-transform duration-300 origin-left ${barColor}`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </div>
            );
          })
        )}
      </div>

      {unbudgetedCategories.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Unbudgeted spending in {formatMonthLabel(selectedMonth)}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Add a monthly cap for categories you are already spending on.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {unbudgetedCategories.map((item) => (
              <div
                key={item.category}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{item.category}</p>
                  <p className="text-xs font-mono font-tabular text-slate-500">
                    {formatCurrency(item.amount, currency)} spent
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openAdd(item.category)}
                  className="px-3 py-1.5 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Set cap
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
