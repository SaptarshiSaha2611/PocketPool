import { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { CurrencyCode, CustomCategoryRecord, GroupRecord, TransactionRecord } from '../types';
import { ALL_TX_CATEGORIES, mergeCategories } from '../lib/validation';
import {
  exportTransactionsCsv,
  formatCurrency,
  formatDisplayDate,
  formatMonthLabel,
} from '../lib/accounting';

interface TransactionsViewProps {
  transactions: TransactionRecord[];
  groups: GroupRecord[];
  currency: CurrencyCode;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  availableMonths: string[];
  onEdit: (tx: TransactionRecord) => void;
  onDelete: (tx: TransactionRecord) => void;
  onAddNew: () => void;
  customCategories: CustomCategoryRecord[];
}

type FilterScope = 'all' | 'personal' | 'shared' | 'income' | 'settlement';

export function TransactionsView({
  transactions,
  groups,
  currency,
  selectedMonth,
  onChangeMonth,
  availableMonths,
  onEdit,
  onDelete,
  onAddNew,
  customCategories,
}: TransactionsViewProps) {
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<FilterScope>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [groupFilter, setGroupFilter] = useState('all');

  const categoryFilterOptions = useMemo(
    () =>
      mergeCategories(
        ALL_TX_CATEGORIES,
        customCategories.map((c) => c.name),
        transactions.map((t) => t.category)
      ),
    [customCategories, transactions]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (selectedMonth !== 'all' && !tx.date.startsWith(selectedMonth)) return false;
        if (scope === 'personal' && (tx.type !== 'expense' || tx.isShared)) return false;
        if (scope === 'shared' && (tx.type !== 'expense' || !tx.isShared)) return false;
        if (scope === 'income' && tx.type !== 'income') return false;
        if (scope === 'settlement' && tx.type !== 'settlement') return false;
        if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
        if (groupFilter !== 'all' && tx.groupId !== groupFilter) return false;
        if (q) {
          const hay = `${tx.title} ${tx.category} ${tx.groupName} ${tx.notes} ${tx.paidByMemberName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [transactions, selectedMonth, scope, categoryFilter, groupFilter, search]);

  const totals = useMemo(() => {
    let personalSpend = 0;
    let totalBills = 0;
    let income = 0;
    for (const tx of filtered) {
      if (tx.type === 'expense') {
        totalBills += tx.amount;
        personalSpend += tx.personalShare;
      } else if (tx.type === 'income') {
        income += tx.amount;
      }
    }
    return { personalSpend, totalBills, income };
  }, [filtered]);

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/60 rounded-lg w-fit">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'personal', label: 'Personal' },
              { id: 'shared', label: 'Shared' },
              { id: 'income', label: 'Income' },
              { id: 'settlement', label: 'Settlements' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScope(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                scope === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search ledger..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C] w-52"
            />
          </div>

          <select
            aria-label="Filter by month"
            value={selectedMonth}
            onChange={(e) => onChangeMonth(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
          >
            <option value="all">All months</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
          >
            <option value="all">All categories</option>
            {categoryFilterOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          {groups.length > 0 && (
            <select
              aria-label="Filter by group"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            >
              <option value="all">All groups</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => exportTransactionsCsv(filtered, currency)}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Summary line */}
      <div className="flex flex-wrap items-center gap-6 text-sm text-slate-600">
        <span>
          Showing <span className="font-medium text-slate-900 font-tabular">{filtered.length}</span> entries
        </span>
        <span aria-hidden="true" className="text-slate-300">·</span>
        <span>
          Personal share{' '}
          <span className="font-mono font-tabular font-medium text-slate-900">
            {formatCurrency(totals.personalSpend, currency)}
          </span>
        </span>
        <span aria-hidden="true" className="text-slate-300">·</span>
        <span>
          Total bills{' '}
          <span className="font-mono font-tabular text-slate-800">
            {formatCurrency(totals.totalBills, currency)}
          </span>
        </span>
        {totals.income > 0 && (
          <>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Income{' '}
              <span className="font-mono font-tabular font-medium text-[#0D6E5C]">
                +{formatCurrency(totals.income, currency)}
              </span>
            </span>
          </>
        )}
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
              No matching transactions
            </h3>
            <p className="text-sm text-slate-500 mb-5">
              Adjust your filters or log a personal or shared transaction to see it reconciled here.
            </p>
            <button
              type="button"
              onClick={onAddNew}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add transaction
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Entry</th>
                  <th className="py-3 px-4 hidden md:table-cell">Paid by</th>
                  <th className="py-3 px-4 whitespace-nowrap">Date</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Total amount</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Your share</th>
                  <th className="py-3 px-5 text-right w-24">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-5">
                      <p className="font-medium text-slate-900">{tx.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {tx.type === 'settlement' ? 'Settlement' : tx.category}
                        {tx.isShared && tx.type === 'expense' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>Shared</span>
                          </>
                        )}
                        {tx.groupName && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{tx.groupName}</span>
                          </>
                        )}
                        {tx.type === 'settlement' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>
                              {tx.settlementDirection === 'received_from_them'
                                ? 'Received'
                                : 'Paid out'}
                            </span>
                          </>
                        )}
                      </p>
                    </td>
                    <td className="py-3 px-4 hidden md:table-cell text-slate-600 whitespace-nowrap">
                      {tx.paidByMemberId === 'self' ? 'You' : tx.paidByMemberName}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-500 whitespace-nowrap">
                      {formatDisplayDate(tx.date)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-tabular whitespace-nowrap ${
                        tx.type === 'income'
                          ? 'text-[#0D6E5C] font-medium'
                          : tx.type === 'settlement' && tx.settlementDirection === 'received_from_them'
                            ? 'text-[#0D6E5C]'
                            : 'text-slate-700'
                      }`}
                    >
                      {tx.type === 'income' ||
                      (tx.type === 'settlement' && tx.settlementDirection === 'received_from_them')
                        ? `+${formatCurrency(tx.amount, currency)}`
                        : formatCurrency(tx.amount, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-tabular font-medium whitespace-nowrap text-slate-900">
                      {tx.type === 'expense' ? formatCurrency(tx.personalShare, currency) : '—'}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {tx.type !== 'settlement' && (
                          <button
                            type="button"
                            onClick={() => onEdit(tx)}
                            aria-label={`Edit ${tx.title}`}
                            className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDelete(tx)}
                          aria-label={`Delete ${tx.title}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
