import { useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { CurrencyCode, TransactionRecord } from '../../types';
import {
  computeExpenseUserImpact,
  formatCurrency,
  formatMonthHeading,
  formatShortDateParts,
} from '../../lib/accounting';
import { getExpenseCategoryTile } from './groupIcons';

interface GroupExpenseListProps {
  transactions: TransactionRecord[];
  currency: CurrencyCode;
  onAddExpense: () => void;
  onEditTx: (tx: TransactionRecord) => void;
  onDeleteTx: (tx: TransactionRecord) => void;
}

export function GroupExpenseList({
  transactions,
  currency,
  onAddExpense,
  onEditTx,
  onDeleteTx,
}: GroupExpenseListProps) {
  const monthSections = useMemo(() => {
    const sorted = [...transactions].sort((a, b) => (a.date < b.date ? 1 : -1));
    const map = new Map<string, { heading: string; items: TransactionRecord[] }>();
    for (const tx of sorted) {
      const key = tx.date.slice(0, 7);
      if (!map.has(key)) {
        map.set(key, { heading: formatMonthHeading(tx.date), items: [] });
      }
      map.get(key)!.items.push(tx);
    }
    return Array.from(map.entries()).map(([key, val]) => ({ key, ...val }));
  }, [transactions]);

  if (transactions.length === 0) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl py-14 px-6 text-center">
        <p className="font-display text-base font-semibold text-slate-900 mb-1">
          No expenses in this group yet
        </p>
        <p className="text-sm text-slate-500 max-w-sm mx-auto mb-5">
          Add your first shared bill or payment to track who owes whom automatically.
        </p>
        <button
          type="button"
          onClick={onAddExpense}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add group expense
        </button>
      </section>
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {monthSections.map((section) => (
        <div key={section.key}>
          <div className="px-5 py-2.5 bg-slate-50/90 border-y first:border-t-0 border-slate-100">
            <h3 className="text-xs font-semibold text-slate-700">{section.heading}</h3>
          </div>
          <ul className="divide-y divide-slate-100">
            {section.items.map((tx) => {
              const dateParts = formatShortDateParts(tx.date);
              const tile = getExpenseCategoryTile(tx.category, tx.type === 'settlement');
              const TileIcon = tile.icon;
              const impact = computeExpenseUserImpact(tx);

              const subtitle =
                tx.type === 'settlement'
                  ? tx.settlementDirection === 'received_from_them'
                    ? `${tx.settlementCounterpartyName} paid you ${formatCurrency(tx.amount, currency)}`
                    : tx.settlementDirection === 'paid_to_them'
                      ? `You paid ${tx.settlementCounterpartyName} ${formatCurrency(tx.amount, currency)}`
                      : `${tx.paidByMemberName} paid ${tx.settlementCounterpartyName} ${formatCurrency(tx.amount, currency)}`
                  : tx.paidByMemberId === 'self'
                    ? `You paid ${formatCurrency(tx.amount, currency)}`
                    : `${tx.paidByMemberName} paid ${formatCurrency(tx.amount, currency)}`;

              return (
                <li
                  key={tx.id}
                  onClick={() => onEditTx(tx)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onEditTx(tx);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Compact MMM / DD date column */}
                    <div className="w-8 text-center shrink-0 leading-tight">
                      <span className="block text-[10px] font-medium text-slate-500">
                        {dateParts.month}
                      </span>
                      <span className="block font-mono text-sm font-semibold font-tabular text-slate-700">
                        {dateParts.day}
                      </span>
                    </div>

                    {/* Category icon tile */}
                    <div
                      className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${tile.bgClass}`}
                    >
                      <TileIcon className={`w-5 h-5 ${tile.iconClass}`} />
                    </div>

                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{tx.title}</p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{subtitle}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                    <div className="text-right">
                      <p
                        className={`text-[11px] font-medium ${
                          impact.tone === 'positive'
                            ? 'text-[#0D6E5C]'
                            : impact.tone === 'negative'
                              ? 'text-red-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {impact.label}
                      </p>
                      {impact.amount > 0 && (
                        <p
                          className={`font-mono text-sm font-tabular font-semibold ${
                            impact.tone === 'positive'
                              ? 'text-[#0D6E5C]'
                              : impact.tone === 'negative'
                                ? 'text-red-700'
                                : 'text-slate-600'
                          }`}
                        >
                          {formatCurrency(impact.amount, currency)}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteTx(tx);
                      }}
                      aria-label={`Delete ${tx.title}`}
                      className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
