import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Download,
  Landmark,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  CurrencyCode,
  CustomCategoryKind,
  CustomCategoryRecord,
  FriendRecord,
  JointAccountEntryRecord,
  JointAccountEntryType,
  JointAccountMemberRecord,
  JointAccountRecord,
  JointEntryCategory,
  RecurringFrequency,
} from '../types';
import {
  advanceRecurringDate,
  ALL_JOINT_CATEGORIES,
  EXPENSE_CATEGORIES,
  JOINT_DEPOSIT_CATEGORIES,
  JOINT_WITHDRAWAL_CATEGORIES,
  mergeCategories,
  RECURRING_FREQUENCIES,
  todayIsoDate,
} from '../lib/validation';
import {
  computeJointAccountSummary,
  exportJointEntriesCsv,
  formatCurrency,
  formatDisplayDate,
  formatMonthLabel,
  formatSignedCurrency,
} from '../lib/accounting';
import type { JointAccountEntryInput } from '../lib/firestoreService';
import { SpendingChartsPanel, type ChartEntry } from './SpendingChartsPanel';
import { CategorySelect } from './CategorySelect';

interface JointAccountsViewProps {
  accounts: JointAccountRecord[];
  membersByAccount: Record<string, JointAccountMemberRecord[]>;
  entriesByAccount: Record<string, JointAccountEntryRecord[]>;
  friends: FriendRecord[];
  currency: CurrencyCode;
  currentUid: string;
  userEmailLower: string;
  selfName: string;
  availableMonths: string[];
  onCreateAccount: (input: {
    name: string;
    institution: string;
    description: string;
    openingBalance: number;
    members: Array<{ name: string; email: string }>;
  }) => Promise<string>;
  onUpdateAccount: (
    accountId: string,
    input: {
      name: string;
      institution: string;
      description: string;
      openingBalance: number;
    }
  ) => Promise<void>;
  onDeleteAccount: (
    account: JointAccountRecord,
    memberIds: string[],
    entryIds: string[]
  ) => Promise<void>;
  onAddMember: (accountId: string, name: string, email: string) => Promise<void>;
  onRemoveMember: (account: JointAccountRecord, member: JointAccountMemberRecord) => Promise<void>;
  onSaveEntry: (
    input: JointAccountEntryInput,
    editId?: string,
    recurring?: { frequency: RecurringFrequency }
  ) => Promise<void>;
  onDeleteEntry: (accountId: string, entryId: string) => Promise<void>;
  customCategories: CustomCategoryRecord[];
  onAddCategory: (name: string, kind: CustomCategoryKind) => Promise<CustomCategoryRecord>;
  onRenameCategory: (category: CustomCategoryRecord, newName: string) => Promise<string>;
  onDeleteCategory: (category: CustomCategoryRecord) => Promise<void>;
}

type EntryFilter = 'all' | JointAccountEntryType;

export function JointAccountsView({
  accounts,
  membersByAccount,
  entriesByAccount,
  friends,
  currency,
  currentUid,
  userEmailLower,
  selfName,
  availableMonths,
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
  onAddMember,
  onRemoveMember,
  onSaveEntry,
  onDeleteEntry,
  customCategories,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
}: JointAccountsViewProps) {
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [periodMonth, setPeriodMonth] = useState<string>(todayIsoDate().slice(0, 7));

  // Create/Edit account modal state
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<JointAccountRecord | null>(null);
  const [aName, setAName] = useState('');
  const [aInstitution, setAInstitution] = useState('');
  const [aDesc, setADesc] = useState('');
  const [aOpening, setAOpening] = useState('0');
  const [aMembers, setAMembers] = useState<Array<{ name: string; email: string }>>([
    { name: '', email: '' },
  ]);
  const [savingAccount, setSavingAccount] = useState(false);

  // Add/Edit entry modal state
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<JointAccountEntryRecord | null>(null);
  const [eType, setEType] = useState<JointAccountEntryType>('deposit');
  const [eTitle, setETitle] = useState('');
  const [eAmount, setEAmount] = useState('');
  const [eCategory, setECategory] = useState<JointEntryCategory>('Salary');
  const [eDate, setEDate] = useState(todayIsoDate());
  const [eMemberKey, setEMemberKey] = useState('');
  const [eNotes, setENotes] = useState('');
  const [makeRecurring, setMakeRecurring] = useState(false);
  const [recurringFreq, setRecurringFreq] = useState<RecurringFrequency>('monthly');
  const [entryError, setEntryError] = useState<string | null>(null);
  const [savingEntry, setSavingEntry] = useState(false);

  // Member invite inline form
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  // Table filters
  const [entryFilter, setEntryFilter] = useState<EntryFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');

  // Inline delete confirm
  const [confirmDeleteAccountId, setConfirmDeleteAccountId] = useState<string | null>(null);

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) ?? null,
    [accounts, selectedAccountId]
  );

  const summariesByAccount = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeJointAccountSummary>>();
    for (const acc of accounts) {
      map.set(
        acc.id,
        computeJointAccountSummary(
          acc,
          membersByAccount[acc.id] || [],
          entriesByAccount[acc.id] || [],
          periodMonth,
          userEmailLower
        )
      );
    }
    return map;
  }, [accounts, membersByAccount, entriesByAccount, periodMonth, userEmailLower]);

  const monthOptions = useMemo(() => {
    const set = new Set<string>(availableMonths);
    for (const list of Object.values(entriesByAccount)) {
      for (const e of list) {
        if (e.date && e.date.length >= 7) set.add(e.date.slice(0, 7));
      }
    }
    return Array.from(set).sort((a, b) => (a < b ? 1 : -1));
  }, [availableMonths, entriesByAccount]);

  const openCreateAccountModal = () => {
    setEditingAccount(null);
    setAName('');
    setAInstitution('');
    setADesc('');
    setAOpening('0');
    setAMembers([{ name: '', email: '' }]);
    setAccountModalOpen(true);
  };

  const openEditAccountModal = (acc: JointAccountRecord) => {
    setEditingAccount(acc);
    setAName(acc.name);
    setAInstitution(acc.institution);
    setADesc(acc.description);
    setAOpening(String(acc.openingBalance || 0));
    setAccountModalOpen(true);
  };

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aName.trim()) return;
    const parsedOpening = Math.max(0, Number(aOpening) || 0);
    setSavingAccount(true);
    try {
      if (editingAccount) {
        await onUpdateAccount(editingAccount.id, {
          name: aName.trim(),
          institution: aInstitution.trim(),
          description: aDesc.trim(),
          openingBalance: parsedOpening,
        });
      } else {
        const id = await onCreateAccount({
          name: aName.trim(),
          institution: aInstitution.trim(),
          description: aDesc.trim(),
          openingBalance: parsedOpening,
          members: aMembers.filter((m) => m.name.trim() || m.email.trim()),
        });
        setSelectedAccountId(id);
      }
      setAccountModalOpen(false);
    } finally {
      setSavingAccount(false);
    }
  };

  const quickPickFriend = (friend: FriendRecord) => {
    const emptyIdx = aMembers.findIndex((m) => !m.name.trim() && !m.email.trim());
    if (emptyIdx >= 0) {
      setAMembers((prev) =>
        prev.map((m, i) => (i === emptyIdx ? { name: friend.name, email: friend.email } : m))
      );
    } else if (
      !aMembers.some(
        (m) =>
          (friend.email && m.email.toLowerCase() === friend.email.toLowerCase()) ||
          m.name.toLowerCase() === friend.name.toLowerCase()
      )
    ) {
      setAMembers((prev) => [...prev, { name: friend.name, email: friend.email }]);
    }
  };

  const defaultCategoryForType = (type: JointAccountEntryType): JointEntryCategory => {
    if (type === 'deposit') return 'Salary';
    if (type === 'withdrawal') return 'Transfer';
    return 'Groceries';
  };

  const categoriesForType = (type: JointAccountEntryType): JointEntryCategory[] => {
    if (type === 'deposit') return JOINT_DEPOSIT_CATEGORIES;
    if (type === 'withdrawal') return JOINT_WITHDRAWAL_CATEGORIES;
    return EXPENSE_CATEGORIES;
  };

  const getMemberOptions = (accountId: string) => {
    const members = membersByAccount[accountId] || [];
    const opts = members.map((m) => ({
      key: m.id,
      memberId: m.uid || m.id,
      name: m.name,
      email: m.email,
      isSelf: Boolean(m.isSelf) || (Boolean(userEmailLower) && m.email.toLowerCase() === userEmailLower),
    }));
    if (!opts.some((o) => o.isSelf)) {
      opts.unshift({
        key: 'self',
        memberId: currentUid,
        name: selfName,
        email: userEmailLower,
        isSelf: true,
      });
    }
    return opts;
  };

  const openEntryModal = (
    account: JointAccountRecord,
    type: JointAccountEntryType,
    existing?: JointAccountEntryRecord
  ) => {
    const opts = getMemberOptions(account.id);
    if (existing) {
      setEditingEntry(existing);
      setEType(existing.type);
      setETitle(existing.title);
      setEAmount(String(existing.amount));
      setECategory(existing.category);
      setEDate(existing.date);
      setENotes(existing.notes);
      const matched = opts.find(
        (o) =>
          (existing.memberEmail && o.email.toLowerCase() === existing.memberEmail.toLowerCase()) ||
          o.memberId === existing.memberId
      );
      setEMemberKey(matched ? matched.key : opts[0]?.key || 'self');
    } else {
      setEditingEntry(null);
      setEType(type);
      setETitle('');
      setEAmount('');
      setECategory(defaultCategoryForType(type));
      setEDate(todayIsoDate());
      setENotes('');
      const selfOpt = opts.find((o) => o.isSelf) ?? opts[0];
      setEMemberKey(selfOpt?.key || 'self');
    }
    setMakeRecurring(false);
    setRecurringFreq('monthly');
    setEntryError(null);
    setEntryModalOpen(true);
  };

  const handleEntryTypeChange = (next: JointAccountEntryType) => {
    setEType(next);
    const allowed = categoriesForType(next);
    if (!allowed.includes(eCategory)) {
      setECategory(defaultCategoryForType(next));
    }
  };

  const handleEntrySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    const parsedAmount = Number(eAmount);
    if (!eTitle.trim()) {
      setEntryError('Please enter a short description.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setEntryError('Please enter an amount greater than 0.');
      return;
    }
    const opts = getMemberOptions(selectedAccount.id);
    const chosen = opts.find((o) => o.key === eMemberKey) ?? opts[0];

    setSavingEntry(true);
    setEntryError(null);
    try {
      await onSaveEntry(
        {
          accountId: selectedAccount.id,
          accountName: selectedAccount.name,
          type: eType,
          title: eTitle.trim(),
          amount: parsedAmount,
          category: eCategory,
          date: eDate,
          notes: eNotes.trim(),
          memberId: chosen.memberId,
          memberName: chosen.name,
          memberEmail: chosen.email,
        },
        editingEntry?.id,
        !editingEntry && eType !== 'withdrawal' && makeRecurring
          ? { frequency: recurringFreq }
          : undefined
      );
      setEntryModalOpen(false);
    } catch (err) {
      setEntryError(err instanceof Error ? err.message : 'Unable to save entry.');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleAddMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount || !newMemberName.trim()) return;
    setAddingMember(true);
    try {
      await onAddMember(selectedAccount.id, newMemberName.trim(), newMemberEmail.trim());
      setNewMemberName('');
      setNewMemberEmail('');
    } finally {
      setAddingMember(false);
    }
  };

  // --- Shared Create/Edit Account Modal ---
  const accountModal = accountModalOpen && (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/40"
        onClick={() => setAccountModalOpen(false)}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="joint-account-modal-title"
        className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 id="joint-account-modal-title" className="font-display text-base font-semibold text-slate-900">
            {editingAccount ? 'Edit joint account' : 'Create joint account'}
          </h3>
          <button
            type="button"
            onClick={() => setAccountModalOpen(false)}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleAccountSubmit} className="p-6 space-y-4 overflow-y-auto">
          <div>
            <label htmlFor="ja-name" className="block text-xs font-medium text-slate-700 mb-1">
              Account name
            </label>
            <input
              id="ja-name"
              type="text"
              required
              maxLength={80}
              value={aName}
              onChange={(e) => setAName(e.target.value)}
              placeholder="e.g., Family Joint Account"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ja-inst" className="block text-xs font-medium text-slate-700 mb-1">
                Bank / label (optional)
              </label>
              <input
                id="ja-inst"
                type="text"
                maxLength={80}
                value={aInstitution}
                onChange={(e) => setAInstitution(e.target.value)}
                placeholder="e.g., HDFC Savings"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>

            <div>
              <label htmlFor="ja-opening" className="block text-xs font-medium text-slate-700 mb-1">
                Opening balance
              </label>
              <input
                id="ja-opening"
                type="number"
                min="0"
                step="0.01"
                value={aOpening}
                onChange={(e) => setAOpening(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ja-desc" className="block text-xs font-medium text-slate-700 mb-1">
              Purpose / notes (optional)
            </label>
            <input
              id="ja-desc"
              type="text"
              maxLength={240}
              value={aDesc}
              onChange={(e) => setADesc(e.target.value)}
              placeholder="e.g., Monthly salaries pooled for household expenses"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            />
          </div>

          {!editingAccount && (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">
                  Invite partner emails (they will share live access)
                </span>
                <button
                  type="button"
                  onClick={() => setAMembers((prev) => [...prev, { name: '', email: '' }])}
                  className="text-xs font-medium text-[#0D6E5C] hover:underline cursor-pointer"
                >
                  + Add row
                </button>
              </div>

              {friends.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {friends.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => quickPickFriend(f)}
                      className="px-2.5 py-1 text-xs text-slate-700 bg-slate-100 hover:bg-[#ECF5F3] hover:text-[#0D6E5C] rounded-md transition-colors cursor-pointer"
                    >
                      + {f.name}
                    </button>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                {aMembers.map((m, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      maxLength={80}
                      placeholder="Name (e.g., Subhalakshmi)"
                      value={m.name}
                      onChange={(e) =>
                        setAMembers((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                        )
                      }
                      className="sm:col-span-5 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                    />
                    <input
                      type="email"
                      maxLength={160}
                      placeholder="partner@gmail.com"
                      value={m.email}
                      onChange={(e) =>
                        setAMembers((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, email: e.target.value } : row))
                        )
                      }
                      className="sm:col-span-6 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                    />
                    {aMembers.length > 1 && (
                      <button
                        type="button"
                        aria-label="Remove row"
                        onClick={() => setAMembers((prev) => prev.filter((_, i) => i !== idx))}
                        className="sm:col-span-1 p-2 text-slate-400 hover:text-red-700 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-500">
                When your partner signs in with Google using the invited email, they can immediately
                send salary deposits and log spending from this joint account.
              </p>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setAccountModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingAccount}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {savingAccount
                ? 'Saving...'
                : editingAccount
                  ? 'Save changes'
                  : 'Create joint account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  // --- Detail View ---
  if (selectedAccount) {
    const members = membersByAccount[selectedAccount.id] || [];
    const entries = entriesByAccount[selectedAccount.id] || [];
    const summary = summariesByAccount.get(selectedAccount.id)!;
    const isCreator = selectedAccount.createdByUid === currentUid;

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

    const memberOptions = getMemberOptions(selectedAccount.id);

    const entryModal = entryModalOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          className="fixed inset-0 bg-slate-900/40"
          onClick={() => setEntryModalOpen(false)}
          aria-hidden="true"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="joint-entry-modal-title"
          className="relative z-10 w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[90vh] flex flex-col"
        >
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 id="joint-entry-modal-title" className="font-display text-base font-semibold text-slate-900">
              {editingEntry
                ? 'Edit joint account entry'
                : eType === 'deposit'
                  ? 'Add deposit / salary'
                  : eType === 'expense'
                    ? 'Log joint spending'
                    : 'Record withdrawal'}
            </h3>
            <button
              type="button"
              onClick={() => setEntryModalOpen(false)}
              aria-label="Close modal"
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleEntrySubmit} className="p-6 space-y-4 overflow-y-auto">
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'deposit', label: 'Deposit' },
                  { id: 'expense', label: 'Spending' },
                  { id: 'withdrawal', label: 'Withdrawal' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleEntryTypeChange(t.id)}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    eType === t.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {entryError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {entryError}
              </p>
            )}

            <div>
              <label htmlFor="je-title" className="block text-xs font-medium text-slate-700 mb-1">
                Description
              </label>
              <input
                id="je-title"
                type="text"
                required
                maxLength={120}
                value={eTitle}
                onChange={(e) => setETitle(e.target.value)}
                placeholder={
                  eType === 'deposit'
                    ? 'e.g., Monthly salary transfer'
                    : eType === 'expense'
                      ? 'e.g., Rent, groceries, utility bill'
                      : 'e.g., Transfer to personal savings'
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="je-amount" className="block text-xs font-medium text-slate-700 mb-1">
                  Amount ({currency})
                </label>
                <input
                  id="je-amount"
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={eAmount}
                  onChange={(e) => setEAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                />
              </div>

              <div>
                <label htmlFor="je-date" className="block text-xs font-medium text-slate-700 mb-1">
                  Date
                </label>
                <input
                  id="je-date"
                  type="date"
                  required
                  value={eDate}
                  onChange={(e) => setEDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <CategorySelect
                  id="je-cat"
                  label="Category"
                  value={eCategory}
                  onChange={(next) => setECategory(next as JointEntryCategory)}
                  builtInOptions={categoriesForType(eType)}
                  kind={eType === 'deposit' ? 'income' : 'expense'}
                  customCategories={customCategories}
                  onAddCategory={onAddCategory}
                  onRenameCategory={onRenameCategory}
                  onDeleteCategory={onDeleteCategory}
                  compact
                />
              </div>

              <div>
                <label htmlFor="je-member" className="block text-xs font-medium text-slate-700 mb-1">
                  {eType === 'deposit'
                    ? 'Sent by'
                    : eType === 'expense'
                      ? 'Spent by'
                      : 'Withdrawn by'}
                </label>
                <select
                  id="je-member"
                  value={eMemberKey}
                  onChange={(e) => setEMemberKey(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                >
                  {memberOptions.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.isSelf ? `${m.name} (You)` : m.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Recurring toggle (new deposit or spending entries) */}
            {!editingEntry && eType !== 'withdrawal' && (
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-900">Repeat automatically</p>
                    <p className="text-xs text-slate-500">
                      Auto-add this {eType === 'deposit' ? 'deposit' : 'spending'} to{' '}
                      {selectedAccount.name} every cycle
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={makeRecurring}
                    onClick={() => setMakeRecurring((prev) => !prev)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                      makeRecurring ? 'bg-[#0D6E5C]' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        makeRecurring ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {makeRecurring && (
                  <div className="space-y-2 bg-slate-50/80 p-3.5 rounded-lg border border-slate-200/80">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {RECURRING_FREQUENCIES.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setRecurringFreq(opt.value)}
                          className={`py-1.5 px-2 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                            recurringFreq === opt.value
                              ? 'border-[#0D6E5C] bg-[#ECF5F3] text-[#0D6E5C]'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-slate-600">
                      Saves today and automatically adds again on{' '}
                      <span className="font-mono font-medium text-slate-900">
                        {formatDisplayDate(
                          advanceRecurringDate(eDate, recurringFreq, Number(eDate.slice(8, 10)) || 1)
                        )}
                      </span>
                      .
                    </p>
                  </div>
                )}
              </div>
            )}

            <div>
              <label htmlFor="je-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Notes (optional)
              </label>
              <textarea
                id="je-notes"
                rows={2}
                maxLength={500}
                value={eNotes}
                onChange={(e) => setENotes(e.target.value)}
                placeholder="Any reference number or note"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEntryModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEntry}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {savingEntry ? 'Saving...' : editingEntry ? 'Save changes' : 'Save entry'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );

    return (
      <div className="space-y-6">
        {accountModal}
        {entryModal}

        {/* Detail Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedAccountId(null);
                setConfirmDeleteAccountId(null);
              }}
              aria-label="Back to joint accounts"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-semibold text-slate-900 truncate">
                {selectedAccount.name}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {selectedAccount.institution || 'Shared pooled account'}
                <span aria-hidden="true"> · </span>
                <span>{members.length} members</span>
                {selectedAccount.description && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>{selectedAccount.description}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openEntryModal(selectedAccount, 'deposit')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowDownLeft className="w-4 h-4" />
              Add deposit
            </button>
            <button
              type="button"
              onClick={() => openEntryModal(selectedAccount, 'expense')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowUpRight className="w-4 h-4" />
              Log spending
            </button>
            <button
              type="button"
              onClick={() => openEditAccountModal(selectedAccount)}
              aria-label="Edit joint account"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
            </button>
            {isCreator &&
              (confirmDeleteAccountId === selectedAccount.id ? (
                <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                  <span className="text-xs text-red-700 font-medium">Delete?</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteAccount(
                        selectedAccount,
                        members.map((m) => m.id),
                        entries.map((e) => e.id)
                      );
                      setConfirmDeleteAccountId(null);
                      setSelectedAccountId(null);
                    }}
                    className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAccountId(null)}
                    className="text-xs text-slate-600 hover:underline cursor-pointer"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAccountId(selectedAccount.id)}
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
              Joint spending {periodMonth === 'all' ? '(all time)' : `(${formatMonthLabel(periodMonth)})`}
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

        {/* Daily Trend & Category Donut Charts for Joint Account */}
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
          contextLabel={selectedAccount.name}
        />

        {/* Contributions & Spending Breakdown Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Contributions & Members */}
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
                const creatorEmail = (selectedAccount.memberEmails[0] || '').toLowerCase();
                const canRemove =
                  Boolean(memRecord) &&
                  !m.isSelf &&
                  m.email.toLowerCase() !== creatorEmail;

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
                            onClick={() => void onRemoveMember(selectedAccount, memRecord)}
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

            {/* Inline Invite Member Form */}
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

          {/* Spending by Category */}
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
                  onClick={() => openEntryModal(selectedAccount, 'expense')}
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
                onChange={(e) => setPeriodMonth(e.target.value)}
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
                onClick={() => openEntryModal(selectedAccount, 'withdrawal')}
                className="px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Withdrawal
              </button>

              <button
                type="button"
                onClick={() => exportJointEntriesCsv(selectedAccount.name, filteredEntries, currency)}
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
                    onClick={() => openEntryModal(selectedAccount, 'deposit')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] rounded-lg transition-colors cursor-pointer"
                  >
                    <ArrowDownLeft className="w-4 h-4" />
                    Add deposit / salary
                  </button>
                  <button
                    type="button"
                    onClick={() => openEntryModal(selectedAccount, 'expense')}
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
                                onClick={() => openEntryModal(selectedAccount, entry.type, entry)}
                                aria-label={`Edit ${entry.title}`}
                                className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onDeleteEntry(selectedAccount.id, entry.id)}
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

  // --- Accounts List View ---
  return (
    <div className="space-y-6">
      {accountModal}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-600">
            Pool salaries or transfers into a shared account and track every expense paid from it.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateAccountModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New joint account
        </button>
      </div>

      {accounts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 sm:p-14 text-center max-w-2xl mx-auto">
          <div className="w-11 h-11 rounded-lg bg-[#ECF5F3] text-[#0D6E5C] flex items-center justify-center mx-auto mb-4">
            <Landmark className="w-5 h-5" />
          </div>
          <h2 className="font-display text-xl font-semibold text-slate-900 mb-2">
            No joint accounts yet
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-7">
            Create a shared joint account and invite your partner by email. Both of you can log
            salary deposits sent to the account, see who contributed what, and track every rupee or
            dollar spent from the pool in real time.
          </p>
          <button
            type="button"
            onClick={openCreateAccountModal}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create first joint account
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {accounts.map((acc) => {
            const summary = summariesByAccount.get(acc.id)!;
            const memCount = (membersByAccount[acc.id] || []).length || acc.memberEmails.length;
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => setSelectedAccountId(acc.id)}
                className="text-left bg-white border border-slate-200 hover:border-[#0D6E5C] rounded-xl p-5 transition-colors cursor-pointer flex flex-col gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-semibold text-slate-900 truncate">
                      {acc.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {acc.institution || 'Shared pooled account'}
                      <span aria-hidden="true"> · </span>
                      <span>{memCount} members</span>
                    </p>
                  </div>
                  <Landmark className="w-4 h-4 text-[#0D6E5C] shrink-0 mt-1" />
                </div>

                <div>
                  <p className="text-xs text-slate-500">Current pool balance</p>
                  <p
                    className={`font-mono text-2xl font-semibold font-tabular mt-0.5 ${
                      summary.currentBalance >= 0 ? 'text-slate-900' : 'text-red-700'
                    }`}
                  >
                    {formatCurrency(summary.currentBalance, currency)}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-slate-500">Deposits (all-time)</p>
                    <p className="font-mono font-tabular font-medium text-[#0D6E5C] mt-0.5">
                      +{formatCurrency(summary.totalDeposits, currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Spending (all-time)</p>
                    <p className="font-mono font-tabular font-medium text-slate-900 mt-0.5">
                      {formatCurrency(summary.totalExpenses, currency)}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
