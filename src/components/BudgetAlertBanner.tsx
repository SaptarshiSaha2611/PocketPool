import { AlertTriangle, X } from 'lucide-react';
import type { BudgetStatus, CurrencyCode } from '../types';
import { formatCurrency, formatMonthLabel } from '../lib/accounting';
import { roundMoney } from '../lib/validation';

interface BudgetAlertBannerProps {
  overBudgetItems: BudgetStatus[];
  currency: CurrencyCode;
  monthKey: string;
  onOpenBudgets: () => void;
  onDismiss: () => void;
}

export function BudgetAlertBanner({
  overBudgetItems,
  currency,
  monthKey,
  onOpenBudgets,
  onDismiss,
}: BudgetAlertBannerProps) {
  if (overBudgetItems.length === 0) return null;

  const single = overBudgetItems.length === 1 ? overBudgetItems[0] : null;
  const totalOver = roundMoney(
    overBudgetItems.reduce((sum, item) => sum + Math.max(0, Math.abs(item.remaining)), 0)
  );
  const categoryList = overBudgetItems
    .slice(0, 3)
    .map((item) => item.budget.category)
    .join(', ');
  const extraCount = Math.max(0, overBudgetItems.length - 3);

  return (
    <div
      role="alert"
      className="mb-6 bg-rose-50/85 border border-rose-200/90 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-3 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-white border border-rose-200 text-rose-700 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
          <AlertTriangle className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          {single ? (
            <>
              <p className="text-sm font-medium text-slate-900">
                <span className="font-semibold text-rose-900">{single.budget.category}</span> is
                over budget in {formatMonthLabel(monthKey)} by{' '}
                <span className="font-mono font-tabular font-semibold text-rose-700">
                  {formatCurrency(Math.abs(single.remaining), currency)}
                </span>
              </p>
              <p className="text-xs text-rose-800/85 mt-0.5 font-mono font-tabular">
                {formatCurrency(single.spent, currency)} spent of{' '}
                {formatCurrency(single.budget.monthlyLimit, currency)} limit (
                {Math.round(single.percentUsed)}% used)
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-slate-900">
                <span className="font-semibold text-rose-900">
                  {overBudgetItems.length} categories
                </span>{' '}
                are over budget in {formatMonthLabel(monthKey)} by{' '}
                <span className="font-mono font-tabular font-semibold text-rose-700">
                  {formatCurrency(totalOver, currency)}
                </span>{' '}
                total
              </p>
              <p className="text-xs text-rose-800/85 mt-0.5 truncate">
                {categoryList}
                {extraCount > 0 ? ` and ${extraCount} more` : ''} exceeded their monthly limits.
              </p>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 justify-end">
        <button
          type="button"
          onClick={onOpenBudgets}
          className="px-3 py-1.5 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          Review budgets
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss budget alert"
          className="p-1.5 text-rose-700/70 hover:text-rose-900 hover:bg-rose-100/70 rounded-md transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
