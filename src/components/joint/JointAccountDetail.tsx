import { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type {
  CurrencyCode,
  CustomCategoryRecord,
  JointAccountEntryRecord,
  JointAccountEntryType,
  JointAccountMemberRecord,
  JointAccountRecord,
} from '../../types';
import { ALL_JOINT_CATEGORIES, mergeCategories } from '../../lib/validation';
import {
  computeJointAccountSummary,
  exportJointEntriesCsv,
  formatCurrency,
  formatDisplayDate,
  formatMonthLabel,
  formatSignedCurrency,
} from '../../lib/accounting';
import { SpendingChartsPanel, type ChartEntry } from '../SpendingChartsPanel';

type EntryFilter = 'all' | JointAccountEntryType;

interface JointAccountDetailProps {
  account: JointAccountRecord;
  members: JointAccountMemberRecord[];
  entries: JointAccountEntryRecord[];
  summary: ReturnType<typeof computeJointAccountSummary>;
  currency: CurrencyCode;
  currentUid: string;
  userEmailLower: string;
  periodMonth: string;
  onChangePeriodMonth: (month: string) => void;
  monthOptions: string[];
  customCategories: CustomCategoryRecord[];
  onBack: () => void;
  onEditAccount: () => void;
  onDeleteAccount: () => Promise<void>;
  onAddMember: (name: string, email: string) => Promise<void>;
  onRemoveMember: (member: JointAccountMemberRecord) => Promise<void>;
  onOpenEntry: (type: JointAccountEntryType, existing?: JointAccountEntryRecord) => void;
  onDeleteEntry: (entryId: string) => Promise<void>;
}

export function JointAccountDetail({
  account,
  members,
  entries,
  summary,
  currency,
  currentUid,
  userEmailLower,
  periodMonth,
  onChangePeriodMonth,
  monthOptions,
  customCategories,
  onBack,
  onEditAccount,
  onDeleteAccount,
  onAddMember,
  onRemoveMember,
  onOpenEntry,
  onDeleteEntry,
}: JointAccountDetailProps) {
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [entryFilter, setEntryFilter] = useState<EntryFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isCreator = account.createdByUid === currentUid;

  const filteredEntries = entries
    .filter((entry) => {
      if (periodMonth !== 'all' && !entry.date.startsWith(periodMonth)) return false;
      if (entryFilter !== 'all' && entry.type !== entryFilter) return false;
      if (categoryFilter !== 'all' && entry.category !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${entry.title} ${entry.category} ${entry.memberName} ${entry.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const handleAddMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim()) return;
    setAddingMember(true);
    try {
      await onAddMember(newMemberName.trim(), newMemberEmail.trim());
      setNewMemberName('');
      setNewMemberEmail('');
    } finally {
      setAddingMember(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to joint accounts"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold text-slate-900 truncate">
              {account.name}
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {account.institution || 'Shared pooled account'}
              <span aria-hidden="true"> · </span>
              <span>{members.length} members</span>
              {account.description && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{account.description}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenEntry('deposit')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowDownLeft className="w-4 h-4" />
            Add deposit
          </button>
          <button
            type="button"
            onClick={() => onOpenEntry('expense')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowUpRight className="w-4 h-4" />
            Log spending
          </button>
          <button
            type="button"
            onClick={onEditAccount}
            aria-label="Edit joint account"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
          </button>
          {isCreator &&
            (confirmDelete ? (
              <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                <span className="text-xs text-red-700 font-medium">Delete?</span>
                <button
                  type="button"
                  onClick={() => {
                    void onDeleteAccount().then(() => setConfirmDelete(false));
                  }}
                  className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-xs text-slate-600 hover:underline cursor-pointer"
                >
                  No
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete joint account"
                className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            ))}
        </div>
      </div>

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1.5">Current balance</p>
          <p
            className={`font-mono text-2xl font-semibold font-tabular ${
              summary.currentBalance >= 0 ? 'text-slate-900' : 'text-red-700'
            }`}
          >
            {formatCurrency(summary.currentBalance, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            {summary.openingBalance > 0
              ? `Opening ${formatCurrency(summary.openingBalance, currency)}`
              : 'Live pool balance'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1.5">
            Deposits {periodMonth === 'all' ? '(all time)' : `(${formatMonthLabel(periodMonth)})`}
          </p>
          <p className="font-mono text-2xl font-semibold font-tabular text-[#0D6E5C]">
            +{formatCurrency(summary.monthDeposits, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            All-time {formatCurrency(summary.totalDeposits, currency)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1.5">
            Joint spending{' '}
            {periodMonth === 'all' ? '(all time)' : `(${formatMonthLabel(periodMonth)})`}
          </p>
          <p className="font-mono text-2xl font-semibold font-tabular text-slate-900">
            {formatCurrency(summary.monthExpenses, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            All-time {formatCurrency(summary.totalExpenses, currency)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1.5">
            Net flow {periodMonth === 'all' ? '(all time)' : `(${formatMonthLabel(periodMonth)})`}
          </p>
          <p
            className={`font-mono text-2xl font-semibold font-tabular ${
              summary.monthNet >= 0 ? 'text-[#0D6E5C]' : 'text-red-700'
            }`}
          >
            {formatSignedCurrency(summary.monthNet, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            {summary.monthWithdrawals > 0
              ? `Withdrawals ${formatCurrency(summary.monthWithdrawals, currency)}`
              : 'Deposits minus spending'}
          </p>
        </div>
      </div>

      <SpendingChartsPanel
        entries={entries
          .filter((e) => e.type === 'expense' || e.type === 'deposit')
          .map(
            (e): ChartEntry => ({
              type: e.type === 'deposit' ? 'income' : 'expense',
              amount: e.amount,
              category: e.category,
              date: e.date,
            })
          )}
        currency={currency}
        expenseLabel="Spending"
        incomeLabel="Deposits"
        defaultPeriod="this_year"
        contextLabel={account.name}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Member contributions
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Who deposited salary funds and who logged spending
              </p>
            </div>
            <span className="text-xs text-slate-500">{members.length} / 12</span>
          </div>

          <div className="space-y-4">
            {summary.memberSummaries.map((m) => {
              const memRecord = members.find(
                (r) =>
                  (m.email && r.email.toLowerCase() === m.email.toLowerCase()) ||
                  r.name.toLowerCase() === m.name.toLowerCase()
              );
              const creatorEmail = (account.memberEmails[0] || '').toLowerCase();
              const canRemove =
                Boolean(memRecord) && !m.isSelf && m.email.toLowerCase() !== creatorEmail;

              return (
                <div key={m.key} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {m.name} {m.isSelf && <span className="text-xs text-slate-500">(You)</span>}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {m.email || 'No email'}
                        <span aria-hidden="true"> · </span>
                        <span>Spent {formatCurrency(m.spentMonth, currency)}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <p className="font-mono text-sm font-semibold font-tabular text-[#0D6E5C]">
                          +{formatCurrency(m.depositsTotal, currency)}
                        </p>
                        <p className="text-xs font-mono font-tabular text-slate-500">
                          {m.contributionSharePct.toFixed(0)}% share
                        </p>
                      </div>
                      {canRemove && memRecord && (
                        <button
                          type="button"
                          onClick={() => void onRemoveMember(memRecord)}
                          aria-label={`Remove ${m.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0D6E5C] rounded-full"
                      style={{ width: `${Math.min(100, m.contributionSharePct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleAddMemberSubmit}
            className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-2"
          >
            <input
              type="text"
              maxLength={80}
              placeholder="Member name"
              value={newMemberName}
              onChange={(e) => setNewMemberName(e.target.value)}
              className="sm:col-span-4 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            />
            <input
              type="email"
              maxLength={160}
              placeholder="partner@gmail.com"
              value={newMemberEmail}
              onChange={(e) => setNewMemberEmail(e.target.value)}
              className="sm:col-span-5 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            />
            <button
              type="submit"
              disabled={addingMember || !newMemberName.trim()}
              className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Invite</span>
            </button>
          </form>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="mb-5">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Spending by category
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Expenses paid from this joint account{' '}
              {periodMonth === 'all' ? '(all time)' : `in ${formatMonthLabel(periodMonth)}`}
            </p>
          </div>

          {summary.categoryBreakdown.length === 0 ? (
            <div className="my-auto py-8 text-center">
              <p className="text-sm text-slate-500 mb-3">
                No spending logged from this joint account for the selected period yet.
              </p>
              <button
                type="button"
                onClick={() => onOpenEntry('expense')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Log first joint expense
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {summary.categoryBreakdown.slice(0, 7).map((item) => (
                <div key={item.category}>
                  <div className="flex items-baseline justify-between text-sm mb-1.5">
                    <span className="font-medium text-slate-800">{item.category}</span>
                    <span className="font-mono text-xs font-tabular text-slate-600">
                      {formatCurrency(item.amount, currency)} · {item.sharePct.toFixed(0)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-slate-800 rounded-full"
                      style={{ width: `${Math.min(100, item.sharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Filter Toolbar + Activity Ledger */}
      <div className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/60 rounded-lg w-fit">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'deposit', label: 'Deposits' },
                { id: 'expense', label: 'Spending' },
                { id: 'withdrawal', label: 'Withdrawals' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setEntryFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  entryFilter === tab.id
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
                placeholder="Search account..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C] w-48"
              />
            </div>

            <select
              aria-label="Filter by month"
              value={periodMonth}
              onChange={(e) => onChangePeriodMonth(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            >
              <option value="all">All months</option>
              {monthOptions.map((m) => (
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
              {mergeCategories(
                ALL_JOINT_CATEGORIES,
                customCategories.map((c) => c.name),
                entries.map((e) => e.category)
              ).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => onOpenEntry('withdrawal')}
              className="px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Withdrawal
            </button>

            <button
              type="button"
              onClick={() => exportJointEntriesCsv(account.name, filteredEntries, currency)}
              disabled={filteredEntries.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredEntries.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <h4 className="font-display text-base font-semibold text-slate-900 mb-1">
                No joint account entries yet
              </h4>
              <p className="text-sm text-slate-500 mb-5">
                Record salary transfers in and log household expenses spent from this account.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenEntry('deposit')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] rounded-lg transition-colors cursor-pointer"
                >
                  <ArrowDownLeft className="w-4 h-4" />
                  Add deposit / salary
                </button>
                <button
                  type="button"
                  onClick={() => onOpenEntry('expense')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors cursor-pointer"
                >
                  <ArrowUpRight className="w-4 h-4" />
                  Log joint spending
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-5">Entry</th>
                    <th className="py-3 px-4 hidden md:table-cell">Member</th>
                    <th className="py-3 px-4 whitespace-nowrap">Date</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Amount</th>
                    <th className="py-3 px-5 text-right w-24">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredEntries.map((entry) => {
                    const isDeposit = entry.type === 'deposit';
                    const isSelf =
                      Boolean(userEmailLower) &&
                      entry.memberEmail.toLowerCase() === userEmailLower;
                    return (
                      <tr key={entry.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 px-5">
                          <p className="font-medium text-slate-900">{entry.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {isDeposit
                              ? 'Deposit'
                              : entry.type === 'withdrawal'
                                ? 'Withdrawal'
                                : 'Spending'}
                            <span aria-hidden="true"> · </span>
                            <span>{entry.category}</span>
                            {entry.notes && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{entry.notes}</span>
                              </>
                            )}
                          </p>
                        </td>
                        <td className="py-3 px-4 hidden md:table-cell text-slate-600 whitespace-nowrap">
                          {isSelf ? `${entry.memberName} (You)` : entry.memberName}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-slate-500 whitespace-nowrap">
                          {formatDisplayDate(entry.date)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono font-tabular font-medium whitespace-nowrap ${
                            isDeposit ? 'text-[#0D6E5C]' : 'text-slate-900'
                          }`}
                        >
                          {isDeposit
                            ? `+${formatCurrency(entry.amount, currency)}`
                            : `-${formatCurrency(entry.amount, currency)}`}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenEntry(entry.type, entry)}
                              aria-label={`Edit ${entry.title}`}
                              className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteEntry(entry.id)}
                              aria-label={`Delete ${entry.title}`}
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
          )}
        </section>
      </div>
    </div>
  );
}
