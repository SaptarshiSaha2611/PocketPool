import { useEffect, useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import type { CurrencyCode, CustomCategoryRecord, GroupRecord, TransactionRecord } from '../types';
import { ICICI_STATEMENT_DEC_2026, type StatementImportEntry } from '../data/iciciStatementDec2026';
import { ALL_TX_CATEGORIES, formatPaymentModeLabel, mergeCategories } from '../lib/validation';
import {
  exportTransactionsCsv,
  formatCurrency,
  formatDisplayDate,
  formatMonthLabel,
} from '../lib/accounting';
import { StatementImportModal } from './transactions/StatementImportModal';
import { getActiveCustomCategories } from './categories/categoryTree';

interface TransactionsViewProps {
  transactions: TransactionRecord[];
  groups: GroupRecord[];
  currency: CurrencyCode;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  availableMonths: string[];
  onEdit: (tx: TransactionRecord) => void;
  onDelete: (tx: TransactionRecord) => void;
  onDeleteMany: (
    txs: TransactionRecord[],
    onProgress?: (deleted: number, total: number) => void
  ) => Promise<number>;
  onAddNew: () => void;
  customCategories: CustomCategoryRecord[];
  onImportStatement: (
    entries: StatementImportEntry[],
    onProgress: (written: number, total: number) => void
  ) => Promise<{ imported: number; skipped: number }>;
  onRemoveStatementEntries: (
    txIds: string[],
    onProgress: (deleted: number, total: number) => void
  ) => Promise<number>;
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
  onDeleteMany,
  onAddNew,
  customCategories,
  onImportStatement,
  onRemoveStatementEntries,
}: TransactionsViewProps) {
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<FilterScope>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [groupFilter, setGroupFilter] = useState('all');
  const [importOpen, setImportOpen] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const importedStatementCount = useMemo(() => {
    const idSet = new Set(ICICI_STATEMENT_DEC_2026.map((e) => e.id));
    let count = 0;
    for (const tx of transactions) {
      if (idSet.has(tx.id)) count += 1;
    }
    return count;
  }, [transactions]);

  const categoryFilterOptions = useMemo(
    () =>
      mergeCategories(
        ALL_TX_CATEGORIES,
        getActiveCustomCategories(customCategories).map((c) => c.name),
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
          const paymentLabel = formatPaymentModeLabel(tx.paymentMode, tx.creditCardName);
          const hay = `${tx.title} ${tx.category} ${tx.groupName} ${tx.notes} ${tx.paidByMemberName} ${paymentLabel}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [transactions, selectedMonth, scope, categoryFilter, groupFilter, search]);

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(filtered.map((tx) => tx.id));
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
    setConfirmBulkDelete(false);
  }, [filtered]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((tx) => selectedIds.has(tx.id));

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setConfirmBulkDelete(false);
  };

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((tx) => tx.id)));
    }
    setConfirmBulkDelete(false);
  };

  const handleBulkDelete = async () => {
    const targets = filtered.filter((tx) => selectedIds.has(tx.id));
    if (targets.length === 0) return;
    setBulkDeleting(true);
    try {
      await onDeleteMany(targets);
      setSelectedIds(new Set());
      setConfirmBulkDelete(false);
    } finally {
      setBulkDeleting(false);
    }
  };

  const totals = useMemo(() => {
    let personalSpend = 0;
    let totalBills = 0;
    let income = 0;
    let jointExtra = 0;
    let jointReimbursed = 0;
    for (const tx of filtered) {
      if (tx.type === 'expense') {
        totalBills += tx.amount;
        personalSpend += tx.personalShare;
      } else if (tx.type === 'income') {
        income += tx.amount;
      } else if (tx.isJointSynced) {
        if (tx.settlementDirection === 'received_from_them') {
          jointReimbursed += tx.amount;
        } else {
          jointExtra += tx.amount;
        }
      }
    }
    return { personalSpend, totalBills, income, jointExtra, jointReimbursed };
  }, [filtered]);

  return (
    <div className="space-y-5">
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
              className="pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C] w-48 sm:w-52"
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
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] border border-[#0D6E5C]/25 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>
              {importedStatementCount > 0
                ? `Statement (${importedStatementCount})`
                : 'Import statement'}
            </span>
          </button>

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

      <StatementImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        existingTransactions={transactions}
        currency={currency}
        onImport={onImportStatement}
        onRemoveImported={onRemoveStatementEntries}
      />

      {/* Summary & Bulk Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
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
          {totals.jointExtra > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                Joint extra{' '}
                <span className="font-mono font-tabular font-medium text-amber-800">
                  {formatCurrency(totals.jointExtra, currency)}
                </span>
              </span>
            </>
          )}
          {totals.jointReimbursed > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                Joint reimbursed{' '}
                <span className="font-mono font-tabular font-medium text-[#0D6E5C]">
                  +{formatCurrency(totals.jointReimbursed, currency)}
                </span>
              </span>
            </>
          )}
        </div>

        {selectedIds.size > 0 && (
          <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 bg-red-50 border border-red-200 rounded-lg text-xs">
            <span className="font-medium text-red-900">{selectedIds.size} selected</span>
            {confirmBulkDelete ? (
              <>
                <button
                  type="button"
                  disabled={bulkDeleting}
                  onClick={() => void handleBulkDelete()}
                  className="px-2.5 py-1 font-medium text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded cursor-pointer"
                >
                  {bulkDeleting ? 'Deleting...' : 'Confirm delete'}
                </button>
                <button
                  type="button"
                  disabled={bulkDeleting}
                  onClick={() => setConfirmBulkDelete(false)}
                  className="text-slate-700 hover:underline cursor-pointer"
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmBulkDelete(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-red-700 bg-white border border-red-200 hover:bg-red-100 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete selected
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-slate-600 hover:underline cursor-pointer"
                >
                  Clear
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
              No matching transactions
            </h3>
            <p className="text-sm text-slate-500 mb-5">
              {selectedMonth !== 'all' && transactions.length > 0
                ? `No entries match ${formatMonthLabel(selectedMonth)}. You have ${transactions.length} entries across other months.`
                : 'Adjust your filters or log a personal or shared transaction to see it reconciled here.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {selectedMonth !== 'all' && transactions.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeMonth('all')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] rounded-lg transition-colors cursor-pointer"
                >
                  Show all months ({transactions.length})
                </button>
              )}
              <button
                type="button"
                onClick={onAddNew}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add transaction
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile card list with always-visible Edit/Delete actions */}
            <div className="md:hidden">
              <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-2 text-xs text-slate-600">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAllFiltered}
                    className="accent-[#0D6E5C] w-4 h-4"
                  />
                  <span>Select all ({filtered.length})</span>
                </label>
              </div>
              <ul className="divide-y divide-slate-100">
                {filtered.map((tx) => {
                  const isChecked = selectedIds.has(tx.id);
                  const isCredit =
                    tx.type === 'income' ||
                    (tx.type === 'settlement' && tx.settlementDirection === 'received_from_them');
                  return (
                    <li
                      key={tx.id}
                      className={`px-4 py-3 flex items-start gap-3 ${isChecked ? 'bg-red-50/40' : ''}`}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select ${tx.title}`}
                        checked={isChecked}
                        onChange={() => toggleRow(tx.id)}
                        className="mt-1 accent-[#0D6E5C] w-4 h-4 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium text-slate-900 break-words">
                            {tx.title}
                          </p>
                          <p
                            className={`font-mono text-sm font-tabular font-semibold whitespace-nowrap shrink-0 ${
                              isCredit ? 'text-[#0D6E5C]' : 'text-slate-900'
                            }`}
                          >
                            {isCredit ? '+' : ''}
                            {formatCurrency(
                              tx.type === 'expense' ? tx.personalShare : tx.amount,
                              currency
                            )}
                          </p>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <p className="text-xs text-slate-500 truncate">
                            {tx.isJointSynced
                              ? tx.settlementDirection === 'received_from_them'
                                ? `Joint reimbursement · ${tx.groupName}`
                                : `Joint extra · ${tx.groupName}`
                              : tx.type === 'settlement'
                                ? 'Settlement'
                                : tx.category}
                            {(() => {
                              const paymentLabel = formatPaymentModeLabel(tx.paymentMode, tx.creditCardName);
                              return paymentLabel ? ` · ${paymentLabel}` : '';
                            })()}{' '}
                            · {formatDisplayDate(tx.date)}
                          </p>
                          <div className="inline-flex items-center gap-1 shrink-0">
                            {(tx.type !== 'settlement' || tx.isJointSynced) && (
                              <button
                                type="button"
                                onClick={() => onEdit(tx)}
                                aria-label={`Edit ${tx.title}`}
                                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDelete(tx)}
                              aria-label={`Delete ${tx.title}`}
                              className="p-1.5 text-red-600 hover:text-red-800 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 pl-5 pr-2 w-10">
                      <input
                        type="checkbox"
                        aria-label="Select all visible transactions"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        className="accent-[#0D6E5C] w-4 h-4"
                      />
                    </th>
                    <th className="py-3 px-3">Entry</th>
                    <th className="py-3 px-4">Paid by</th>
                    <th className="py-3 px-4 whitespace-nowrap">Date</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Total amount</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Your share</th>
                    <th className="py-3 px-5 text-right w-24">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((tx) => {
                    const isChecked = selectedIds.has(tx.id);
                    return (
                      <tr
                        key={tx.id}
                        className={`transition-colors ${
                          isChecked ? 'bg-red-50/40' : 'hover:bg-slate-50/60'
                        }`}
                      >
                        <td className="py-3 pl-5 pr-2">
                          <input
                            type="checkbox"
                            aria-label={`Select ${tx.title}`}
                            checked={isChecked}
                            onChange={() => toggleRow(tx.id)}
                            className="accent-[#0D6E5C] w-4 h-4"
                          />
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-medium text-slate-900">{tx.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {tx.isJointSynced
                              ? tx.settlementDirection === 'received_from_them'
                                ? 'Joint reimbursement'
                                : 'Joint extra'
                              : tx.type === 'settlement'
                                ? 'Settlement'
                                : tx.category}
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
                            {(() => {
                              const paymentLabel = formatPaymentModeLabel(tx.paymentMode, tx.creditCardName);
                              if (!paymentLabel) return null;
                              return (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span>{paymentLabel}</span>
                                </>
                              );
                            })()}
                            {!tx.isJointSynced && tx.type === 'settlement' && (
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
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {tx.paidByMemberId === 'self' ? 'You' : tx.paidByMemberName}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-slate-500 whitespace-nowrap">
                          {formatDisplayDate(tx.date)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono font-tabular whitespace-nowrap ${
                            tx.type === 'income'
                              ? 'text-[#0D6E5C] font-medium'
                              : tx.type === 'settlement' &&
                                  tx.settlementDirection === 'received_from_them'
                                ? 'text-[#0D6E5C]'
                                : 'text-slate-700'
                          }`}
                        >
                          {tx.type === 'income' ||
                          (tx.type === 'settlement' &&
                            tx.settlementDirection === 'received_from_them')
                            ? `+${formatCurrency(tx.amount, currency)}`
                            : formatCurrency(tx.amount, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-tabular font-medium whitespace-nowrap text-slate-900">
                          {tx.type === 'expense' ? formatCurrency(tx.personalShare, currency) : '—'}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {(tx.type !== 'settlement' || tx.isJointSynced) && (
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
