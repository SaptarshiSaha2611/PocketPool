import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, Trash2, UserPlus, X } from 'lucide-react';
import type {
  CurrencyCode,
  FriendRecord,
  GroupCategory,
  GroupMemberRecord,
  GroupRecord,
  SettlementDirection,
  TransactionRecord,
} from '../types';
import { GROUP_CATEGORIES } from '../lib/validation';
import {
  computeGroupSummary,
  formatCurrency,
  formatDisplayDate,
  formatSignedCurrency,
} from '../lib/accounting';

interface GroupsViewProps {
  groups: GroupRecord[];
  groupMembers: Record<string, GroupMemberRecord[]>;
  friends: FriendRecord[];
  transactions: TransactionRecord[];
  currency: CurrencyCode;
  onCreateGroup: (input: {
    name: string;
    category: GroupCategory;
    description: string;
    defaultSplit: 'equal' | 'exact' | 'percentage';
    simplifyDebts: boolean;
    members: Array<{ name: string; email: string }>;
  }) => Promise<string>;
  onDeleteGroup: (group: GroupRecord, memberIds: string[]) => Promise<void>;
  onAddMember: (groupId: string, name: string, email: string) => Promise<void>;
  onRemoveMember: (group: GroupRecord, member: GroupMemberRecord) => Promise<void>;
  onMigrateGroup: (group: GroupRecord) => Promise<string>;
  onAddGroupExpense: (groupId: string) => void;
  onSettleUp: (prefill: {
    counterpartyId: string;
    counterpartyName: string;
    counterpartyEmail?: string;
    amount: number;
    direction: SettlementDirection;
    groupId: string;
    groupName: string;
  }) => void;
  onDeleteTx: (tx: TransactionRecord) => void;
}

export function GroupsView({
  groups,
  groupMembers,
  friends,
  transactions,
  currency,
  onCreateGroup,
  onDeleteGroup,
  onAddMember,
  onRemoveMember,
  onMigrateGroup,
  onAddGroupExpense,
  onSettleUp,
  onDeleteTx,
}: GroupsViewProps) {
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Create group form state
  const [gName, setGName] = useState('');
  const [gCat, setGCat] = useState<GroupCategory>('Trip');
  const [gDesc, setGDesc] = useState('');
  const [gMembers, setGMembers] = useState<Array<{ name: string; email: string }>>([
    { name: '', email: '' },
  ]);
  const [creating, setCreating] = useState(false);

  // Add member inline state
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId]
  );

  const summaries = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeGroupSummary>>();
    for (const g of groups) {
      map.set(g.id, computeGroupSummary(g, groupMembers[g.id] || [], transactions));
    }
    return map;
  }, [groups, groupMembers, transactions]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gName.trim()) return;
    setCreating(true);
    try {
      const id = await onCreateGroup({
        name: gName.trim(),
        category: gCat,
        description: gDesc.trim(),
        defaultSplit: 'equal',
        simplifyDebts: true,
        members: gMembers.filter((m) => m.name.trim() || m.email.trim()),
      });
      setCreateOpen(false);
      setGName('');
      setGDesc('');
      setGMembers([{ name: '', email: '' }]);
      setSelectedGroupId(id);
    } finally {
      setCreating(false);
    }
  };

  const handleAddMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || !newMemberName.trim()) return;
    setAddingMember(true);
    try {
      await onAddMember(selectedGroup.id, newMemberName.trim(), newMemberEmail.trim());
      setNewMemberName('');
      setNewMemberEmail('');
    } finally {
      setAddingMember(false);
    }
  };

  const quickPickFriend = (friend: FriendRecord) => {
    const emptyIdx = gMembers.findIndex((m) => !m.name.trim());
    if (emptyIdx >= 0) {
      setGMembers((prev) =>
        prev.map((m, i) => (i === emptyIdx ? { name: friend.name, email: friend.email } : m))
      );
    } else if (!gMembers.some((m) => m.name.toLowerCase() === friend.name.toLowerCase())) {
      setGMembers((prev) => [...prev, { name: friend.name, email: friend.email }]);
    }
  };

  // --- Detail View ---
  if (selectedGroup) {
    const members = groupMembers[selectedGroup.id] || [];
    const summary = summaries.get(selectedGroup.id)!;

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedGroupId(null)}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer"
              aria-label="Back to groups"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900">
                {selectedGroup.name}
              </h2>
              <p className="text-xs text-slate-500">
                {selectedGroup.category}
                <span aria-hidden="true"> · </span>
                <span>{members.length} members</span>
                <span aria-hidden="true"> · </span>
                <span>
                  {selectedGroup.isCollaborative ? 'Email-shared live group' : 'Private group'}
                </span>
                {selectedGroup.description && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>{selectedGroup.description}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!selectedGroup.isCollaborative && (
              <button
                type="button"
                onClick={async () => {
                  const newId = await onMigrateGroup(selectedGroup);
                  setSelectedGroupId(newId);
                }}
                className="px-3 py-2 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Enable email sharing
              </button>
            )}
            <button
              type="button"
              onClick={() => onAddGroupExpense(selectedGroup.id)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add group expense
            </button>
            <button
              type="button"
              onClick={async () => {
                await onDeleteGroup(
                  selectedGroup,
                  members.map((m) => m.id)
                );
                setSelectedGroupId(null);
              }}
              aria-label="Delete group"
              className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3-stat summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500 mb-1">Total group spend</p>
            <p className="font-mono text-2xl font-semibold font-tabular text-slate-900">
              {formatCurrency(summary.totalSpend, currency)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500 mb-1">Your total share</p>
            <p className="font-mono text-2xl font-semibold font-tabular text-slate-900">
              {formatCurrency(summary.myTotalShare, currency)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500 mb-1">Your net balance</p>
            <p
              className={`font-mono text-2xl font-semibold font-tabular ${
                summary.myNetBalance > 0.005
                  ? 'text-[#0D6E5C]'
                  : summary.myNetBalance < -0.005
                    ? 'text-red-700'
                    : 'text-slate-900'
              }`}
            >
              {formatSignedCurrency(summary.myNetBalance, currency)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {summary.myNetBalance > 0.005
                ? 'Others owe you'
                : summary.myNetBalance < -0.005
                  ? 'You owe the group'
                  : 'All settled up'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Simplified Transfers */}
          <div className="lg:col-span-5 space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="mb-4">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Simplified balances
                </h3>
                <p className="text-xs text-slate-500">
                  Minimum transfers needed to settle everyone
                </p>
              </div>

              {summary.simplifiedTransfers.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">
                  Every member in this group is settled up.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {summary.simplifiedTransfers.map((tr, idx) => {
                    const involvesMe = tr.fromIsSelf || tr.toIsSelf;
                    const counterpartyId = tr.fromIsSelf ? tr.toId : tr.fromId;
                    const counterpartyName = tr.fromIsSelf ? tr.toName : tr.fromName;
                    const direction: SettlementDirection = tr.fromIsSelf
                      ? 'paid_to_them'
                      : 'received_from_them';

                    return (
                      <li key={idx} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0 text-sm">
                          <div className="flex items-center gap-1.5 text-slate-900 font-medium">
                            <span className="truncate">{tr.fromIsSelf ? 'You' : tr.fromName}</span>
                            <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{tr.toIsSelf ? 'You' : tr.toName}</span>
                          </div>
                          <p
                            className={`font-mono text-xs font-tabular mt-0.5 ${
                              tr.toIsSelf
                                ? 'text-[#0D6E5C]'
                                : tr.fromIsSelf
                                  ? 'text-red-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {formatCurrency(tr.amount, currency)}
                          </p>
                        </div>

                        {involvesMe && (
                          <button
                            type="button"
                            onClick={() => {
                              const matchedMem = members.find(
                                (m) =>
                                  m.id === counterpartyId ||
                                  (m.email && m.email.toLowerCase() === counterpartyId.toLowerCase())
                              );
                              onSettleUp({
                                counterpartyId,
                                counterpartyName,
                                counterpartyEmail: matchedMem?.email || '',
                                amount: tr.amount,
                                direction,
                                groupId: selectedGroup.id,
                                groupName: selectedGroup.name,
                              });
                            }}
                            className="px-3 py-1.5 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Settle
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Members */}
            <section className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="font-display text-base font-semibold text-slate-900 mb-3">
                Members &amp; positions
              </h3>
              <ul className="divide-y divide-slate-100 mb-4">
                {summary.memberBalances.map((mb) => (
                  <li key={mb.memberId} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {mb.isSelf ? `${mb.name} (You)` : mb.name}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {mb.email ? `${mb.email} · ` : ''}
                        Paid {formatCurrency(mb.totalPaid, currency)}
                        <span aria-hidden="true"> · </span>
                        Share {formatCurrency(mb.totalShare, currency)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-mono text-sm font-tabular font-medium ${
                          mb.netBalance > 0.005
                            ? 'text-[#0D6E5C]'
                            : mb.netBalance < -0.005
                              ? 'text-red-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {formatSignedCurrency(mb.netBalance, currency)}
                      </span>
                      {!mb.isSelf && Math.abs(mb.netBalance) <= 0.005 && (() => {
                        const matchedMem = members.find(
                          (m) =>
                            m.id === mb.memberId ||
                            (m.email && m.email.toLowerCase() === mb.email.toLowerCase())
                        );
                        if (!matchedMem) return null;
                        return (
                          <button
                            type="button"
                            onClick={() => onRemoveMember(selectedGroup, matchedMem)}
                            aria-label={`Remove ${mb.name}`}
                            className="p-1 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        );
                      })()}
                    </div>
                  </li>
                ))}
              </ul>

              <form onSubmit={handleAddMemberSubmit} className="space-y-2 pt-3 border-t border-slate-100">
                <p className="text-xs font-medium text-slate-600">
                  Add member by Google email (gives them live access)
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Name"
                    required
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                  />
                  <input
                    type="email"
                    placeholder="Email address"
                    required={Boolean(selectedGroup.isCollaborative)}
                    value={newMemberEmail}
                    onChange={(e) => setNewMemberEmail(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                  />
                  <button
                    type="submit"
                    disabled={addingMember}
                    aria-label="Add member to group"
                    className="px-3 py-1.5 bg-slate-900 text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer shrink-0"
                  >
                    <UserPlus className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </section>
          </div>

          {/* Group Expense History */}
          <div className="lg:col-span-7">
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Group activity
                </h3>
                <span className="text-xs text-slate-500">
                  {summary.groupTransactions.length} entries
                </span>
              </div>

              {summary.groupTransactions.length === 0 ? (
                <div className="py-12 px-6 text-center">
                  <p className="text-sm text-slate-500 mb-4">
                    No shared expenses or settlements in this group yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => onAddGroupExpense(selectedGroup.id)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Log first split
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {[...summary.groupTransactions]
                    .sort((a, b) => (a.date < b.date ? 1 : -1))
                    .map((tx) => (
                      <li
                        key={tx.id}
                        className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/60"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">{tx.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {formatDisplayDate(tx.date)}
                            <span aria-hidden="true"> · </span>
                            <span>
                              {tx.type === 'settlement'
                                ? tx.settlementDirection === 'received_from_them'
                                  ? `${tx.settlementCounterpartyName} paid you`
                                  : `You paid ${tx.settlementCounterpartyName}`
                                : `Paid by ${tx.paidByMemberId === 'self' ? 'You' : tx.paidByMemberName}`}
                            </span>
                          </p>
                        </div>

                        <div className="flex items-center gap-4 shrink-0">
                          <div className="text-right">
                            <p className="font-mono text-sm font-tabular font-medium text-slate-900">
                              {formatCurrency(tx.amount, currency)}
                            </p>
                            {tx.type === 'expense' && (
                              <p className="text-xs text-slate-500 font-mono font-tabular">
                                Your share {formatCurrency(tx.personalShare, currency)}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteTx(tx)}
                            aria-label={`Delete ${tx.title}`}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </li>
                    ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>
    );
  }

  // --- Groups Grid ---
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600">
          {groups.length} active shared {groups.length === 1 ? 'group' : 'groups'}
        </p>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New group
        </button>
      </div>

      {groups.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 px-6 text-center">
          <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
            No shared groups yet
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto mb-5">
            Create a group for roommates, a trip, or a recurring dinner circle. Every expense you
            split stays synced with your personal budgets.
          </p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create first group
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {groups.map((g) => {
            const sum = summaries.get(g.id)!;
            const members = groupMembers[g.id] || [];
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedGroupId(g.id)}
                className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <p className="text-xs text-slate-500 mb-1">
                    {g.category}
                    <span aria-hidden="true"> · </span>
                    <span>{members.length} members</span>
                    {g.isCollaborative && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>Shared</span>
                      </>
                    )}
                  </p>
                  <h3 className="font-display text-lg font-semibold text-slate-900 mb-1">
                    {g.name}
                  </h3>
                  {g.description && (
                    <p className="text-sm text-slate-500 line-clamp-2 mb-4">{g.description}</p>
                  )}
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100 flex items-end justify-between">
                  <div>
                    <p className="text-xs text-slate-500">Group spend</p>
                    <p className="font-mono text-sm font-tabular font-medium text-slate-900">
                      {formatCurrency(sum.totalSpend, currency)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-500">
                      {sum.myNetBalance > 0.005
                        ? 'You are owed'
                        : sum.myNetBalance < -0.005
                          ? 'You owe'
                          : 'Settled'}
                    </p>
                    <p
                      className={`font-mono text-base font-tabular font-semibold ${
                        sum.myNetBalance > 0.005
                          ? 'text-[#0D6E5C]'
                          : sum.myNetBalance < -0.005
                            ? 'text-red-700'
                            : 'text-slate-600'
                      }`}
                    >
                      {formatSignedCurrency(sum.myNetBalance, currency)}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Create Group Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 overflow-y-auto">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-group-title"
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden my-8"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 id="create-group-title" className="font-display text-lg font-semibold text-slate-900">
                Create shared group
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="grp-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Group name
                  </label>
                  <input
                    id="grp-name"
                    type="text"
                    required
                    maxLength={80}
                    placeholder="e.g. Lisbon Trip, Oak Street Apt"
                    value={gName}
                    onChange={(e) => setGName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                  />
                </div>
                <div>
                  <label htmlFor="grp-cat" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Type
                  </label>
                  <select
                    id="grp-cat"
                    value={gCat}
                    onChange={(e) => setGCat(e.target.value as GroupCategory)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                  >
                    {GROUP_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="grp-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Description (optional)
                  </label>
                  <input
                    id="grp-desc"
                    type="text"
                    maxLength={240}
                    placeholder="Shared bills & costs"
                    value={gDesc}
                    onChange={(e) => setGDesc(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-medium text-slate-700 block">
                      Invite members by Google email
                    </span>
                    <span className="text-xs text-slate-500">
                      Anyone you add can sign in with that email and add expenses together
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGMembers((prev) => [...prev, { name: '', email: '' }])}
                    className="text-xs font-medium text-[#0D6E5C] hover:underline cursor-pointer shrink-0"
                  >
                    + Add row
                  </button>
                </div>

                {friends.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>From friends:</span>
                    {friends.slice(0, 6).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => quickPickFriend(f)}
                        className="text-[#0D6E5C] hover:underline cursor-pointer"
                      >
                        {f.name}
                      </button>
                    ))}
                  </div>
                )}

                {gMembers.map((m, idx) => (
                  <div key={idx} className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Member name"
                      maxLength={80}
                      value={m.name}
                      onChange={(e) =>
                        setGMembers((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                        )
                      }
                      className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                    />
                    <input
                      type="email"
                      placeholder="Email (optional)"
                      maxLength={160}
                      value={m.email}
                      onChange={(e) =>
                        setGMembers((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, email: e.target.value } : row))
                        )
                      }
                      className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                    />
                    {gMembers.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setGMembers((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label="Remove row"
                        className="p-2 text-slate-400 hover:text-red-700 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {creating ? 'Creating...' : 'Create group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
