import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  BarChart3,
  Plus,
  Scale,
  Settings,
  Users,
} from 'lucide-react';
import type {
  CurrencyCode,
  FriendRecord,
  GroupCategory,
  GroupMemberRecord,
  GroupRecord,
  SettlementDirection,
  TransactionRecord,
} from '../types';
import { computeGroupSummary, formatCurrency } from '../lib/accounting';
import type { TransactionInput } from '../lib/firestoreService';
import { SpendingChartsPanel, type ChartEntry } from './SpendingChartsPanel';
import { getGroupTypeMeta } from './groups/groupIcons';
import { CustomizeGroupModal } from './groups/CustomizeGroupModal';
import { GroupBalancesPanel } from './groups/GroupBalancesPanel';
import { GroupExpenseList } from './groups/GroupExpenseList';
import { GroupExpenseModal } from './groups/GroupExpenseModal';
import { GroupSettingsModal } from './groups/GroupSettingsModal';

interface GroupsViewProps {
  groups: GroupRecord[];
  groupMembers: Record<string, GroupMemberRecord[]>;
  friends: FriendRecord[];
  transactions: TransactionRecord[];
  currency: CurrencyCode;
  selfName: string;
  currentUid: string;
  userEmailLower: string;
  onCreateGroup: (input: {
    name: string;
    category: GroupCategory;
    description: string;
    defaultSplit: 'equal' | 'exact' | 'percentage';
    simplifyDebts: boolean;
    members: Array<{ name: string; email: string }>;
  }) => Promise<string>;
  onUpdateGroup: (
    group: GroupRecord,
    input: {
      name?: string;
      category?: GroupCategory;
      description?: string;
      defaultSplit?: 'equal' | 'exact' | 'percentage';
      simplifyDebts?: boolean;
    }
  ) => Promise<void>;
  onLeaveGroup: (group: GroupRecord, myMember: GroupMemberRecord) => Promise<void>;
  onDeleteGroup: (group: GroupRecord, memberIds: string[]) => Promise<void>;
  onAddMember: (groupId: string, name: string, email: string) => Promise<void>;
  onRemoveMember: (group: GroupRecord, member: GroupMemberRecord) => Promise<void>;
  onMigrateGroup: (group: GroupRecord) => Promise<string>;
  onSaveGroupExpense: (
    input: TransactionInput,
    editingTx?: TransactionRecord | null
  ) => Promise<void>;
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
  selfName,
  currentUid,
  userEmailLower,
  onCreateGroup,
  onUpdateGroup,
  onLeaveGroup,
  onDeleteGroup,
  onAddMember,
  onRemoveMember,
  onMigrateGroup,
  onSaveGroupExpense,
  onSettleUp,
  onDeleteTx,
}: GroupsViewProps) {
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<TransactionRecord | null>(null);
  const [activePanel, setActivePanel] = useState<'none' | 'balances' | 'charts'>('none');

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

  const overallStats = useMemo(() => {
    let totalOwed = 0;
    let totalOwe = 0;
    for (const sum of summaries.values()) {
      if (sum.myNetBalance > 0.005) totalOwed += sum.myNetBalance;
      else if (sum.myNetBalance < -0.005) totalOwe += Math.abs(sum.myNetBalance);
    }
    return {
      totalOwed,
      totalOwe,
      net: totalOwed - totalOwe,
    };
  }, [summaries]);

  const openGroupDetail = (groupId: string) => {
    setSelectedGroupId(groupId);
    setActivePanel('none');
  };

  // --- Detail View ---
  if (selectedGroup) {
    const members = groupMembers[selectedGroup.id] || [];
    const summary = summaries.get(selectedGroup.id)!;
    const meta = getGroupTypeMeta(selectedGroup.category);
    const GroupIcon = meta.icon;

    const nonSelfBalances = summary.memberBalances.filter((mb) => !mb.isSelf);
    const singleCounterparty = nonSelfBalances.length === 1 ? nonSelfBalances[0] : null;
    const netPositive = summary.myNetBalance > 0.005;
    const netNegative = summary.myNetBalance < -0.005;

    let headlinePrimary = 'You are all settled up in this group';
    let headlineAmount = '';
    if (singleCounterparty && netPositive) {
      headlinePrimary = `${singleCounterparty.name} owes you `;
      headlineAmount = formatCurrency(summary.myNetBalance, currency);
    } else if (singleCounterparty && netNegative) {
      headlinePrimary = `You owe ${singleCounterparty.name} `;
      headlineAmount = formatCurrency(Math.abs(summary.myNetBalance), currency);
    } else if (netPositive) {
      headlinePrimary = 'You are owed ';
      headlineAmount = formatCurrency(summary.myNetBalance, currency);
    } else if (netNegative) {
      headlinePrimary = 'You owe ';
      headlineAmount = formatCurrency(Math.abs(summary.myNetBalance), currency);
    }

    const handleQuickSettle = () => {
      const myTransfer = summary.simplifiedTransfers.find((t) => t.fromIsSelf || t.toIsSelf);
      if (myTransfer) {
        const counterpartyId = myTransfer.fromIsSelf ? myTransfer.toId : myTransfer.fromId;
        const counterpartyName = myTransfer.fromIsSelf ? myTransfer.toName : myTransfer.fromName;
        const direction: SettlementDirection = myTransfer.fromIsSelf
          ? 'paid_to_them'
          : 'received_from_them';
        const matchedMem = members.find(
          (m) =>
            m.id === counterpartyId ||
            (m.email && m.email.toLowerCase() === counterpartyId.toLowerCase())
        );
        onSettleUp({
          counterpartyId: matchedMem?.id || counterpartyId,
          counterpartyName,
          counterpartyEmail: matchedMem?.email || '',
          amount: myTransfer.amount,
          direction,
          groupId: selectedGroup.id,
          groupName: selectedGroup.name,
        });
        return;
      }
      const fallbackMem = members.find((m) => !m.isSelf);
      if (fallbackMem) {
        onSettleUp({
          counterpartyId: fallbackMem.id,
          counterpartyName: fallbackMem.name,
          counterpartyEmail: fallbackMem.email || '',
          amount: Math.max(0, Math.abs(summary.myNetBalance)),
          direction: netNegative ? 'paid_to_them' : 'received_from_them',
          groupId: selectedGroup.id,
          groupName: selectedGroup.name,
        });
      }
    };

    const groupChartEntries: ChartEntry[] = summary.groupTransactions
      .filter((tx) => tx.type === 'expense')
      .map((tx) => ({
        type: 'expense' as const,
        amount: tx.amount,
        category: tx.category,
        date: tx.date,
      }));

    return (
      <div className="space-y-5">
        {/* Splitwise-inspired group header banner */}
        <section className={`rounded-xl overflow-hidden text-white ${meta.bannerBg}`}>
          <div className="px-5 pt-4 pb-6 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelectedGroupId(null)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white/95 bg-black/20 hover:bg-black/30 rounded-lg transition-colors cursor-pointer"
                aria-label="Back to groups"
              >
                <ArrowLeft className="w-4 h-4" />
                Groups
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Group settings"
                className="p-2 text-white/95 bg-black/20 hover:bg-black/30 rounded-lg transition-colors cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <GroupIcon className="w-7 h-7 text-white" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-2xl font-semibold tracking-tight truncate">
                  {selectedGroup.name}
                </h2>
                <p className="text-xs text-white/85 flex items-center gap-1.5 mt-1 min-w-0">
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap shrink-0">
                    {members.length} {members.length === 1 ? 'person' : 'people'}
                  </span>
                  <span aria-hidden="true" className="shrink-0">·</span>
                  <span className="whitespace-nowrap shrink-0">{selectedGroup.category}</span>
                  {selectedGroup.description && (
                    <>
                      <span aria-hidden="true" className="shrink-0">·</span>
                      <span className="truncate">{selectedGroup.description}</span>
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Net headline & quick action bar */}
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-base sm:text-lg font-semibold text-slate-900">
              {headlinePrimary}
              {headlineAmount && (
                <span
                  className={`font-mono font-tabular ${
                    netPositive ? 'text-[#0D6E5C]' : 'text-red-700'
                  }`}
                >
                  {headlineAmount}
                </span>
              )}
              {!singleCounterparty && headlineAmount && (
                <span className="text-sm font-normal text-slate-500"> overall</span>
              )}
            </p>
            <p className="text-xs text-slate-500">
              Total spend{' '}
              <span className="font-mono font-tabular font-medium text-slate-800">
                {formatCurrency(summary.totalSpend, currency)}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleQuickSettle}
              disabled={members.length < 2}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Settle up
            </button>

            <button
              type="button"
              onClick={() => setActivePanel((p) => (p === 'balances' ? 'none' : 'balances'))}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activePanel === 'balances'
                  ? 'border-[#0D6E5C] bg-[#ECF5F3] text-[#0D6E5C]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              Balances
            </button>

            <button
              type="button"
              onClick={() => setActivePanel((p) => (p === 'charts' ? 'none' : 'charts'))}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activePanel === 'charts'
                  ? 'border-[#0D6E5C] bg-[#ECF5F3] text-[#0D6E5C]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Charts
            </button>

            <div className="flex-1" />

            <button
              type="button"
              onClick={() => {
                setEditingExpense(null);
                setExpenseModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add group expense
            </button>
          </div>
        </div>

        {/* Toggleable Balances Panel */}
        {activePanel === 'balances' && (
          <GroupBalancesPanel
            group={selectedGroup}
            members={members}
            memberBalances={summary.memberBalances}
            transfers={summary.simplifiedTransfers}
            isSimplified={summary.isSimplified}
            totalSpend={summary.totalSpend}
            myTotalShare={summary.myTotalShare}
            currency={currency}
            onSettleUp={onSettleUp}
          />
        )}

        {/* Toggleable Group Spending Charts Panel */}
        {activePanel === 'charts' && (
          <div className="space-y-2">
            {groupChartEntries.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl py-10 px-6 text-center text-sm text-slate-500">
                Add at least one group expense to see category and daily charts.
              </div>
            ) : (
              <SpendingChartsPanel
                entries={groupChartEntries}
                currency={currency}
                expenseLabel="Group spend"
                defaultPeriod="all_time"
                contextLabel={selectedGroup.name}
              />
            )}
          </div>
        )}

        {/* Month-grouped Splitwise-style Expense List */}
        <GroupExpenseList
          transactions={summary.groupTransactions}
          currency={currency}
          onAddExpense={() => {
            setEditingExpense(null);
            setExpenseModalOpen(true);
          }}
          onEditTx={(tx) => {
            if (tx.type === 'expense') {
              setEditingExpense(tx);
              setExpenseModalOpen(true);
            }
          }}
          onDeleteTx={onDeleteTx}
        />

        {/* Dedicated Simple Group Expense Modal */}
        <GroupExpenseModal
          open={expenseModalOpen}
          group={selectedGroup}
          members={members}
          currency={currency}
          selfName={selfName}
          editingTx={editingExpense}
          onClose={() => {
            setExpenseModalOpen(false);
            setEditingExpense(null);
          }}
          onSave={onSaveGroupExpense}
        />

        {/* Group Settings Modal */}
        <GroupSettingsModal
          open={settingsOpen}
          group={selectedGroup}
          members={members}
          memberBalances={summary.memberBalances}
          myNetBalance={summary.myNetBalance}
          currency={currency}
          currentUid={currentUid}
          userEmailLower={userEmailLower}
          onClose={() => setSettingsOpen(false)}
          onEditGroupDetails={() => setEditOpen(true)}
          onUpdateGroup={onUpdateGroup}
          onAddMember={onAddMember}
          onRemoveMember={onRemoveMember}
          onMigrateGroup={onMigrateGroup}
          onMigratedToId={(newId) => setSelectedGroupId(newId)}
          onLeaveGroup={onLeaveGroup}
          onDeleteGroup={onDeleteGroup}
          onGroupExited={() => setSelectedGroupId(null)}
        />

        {/* Customize / Edit Group Modal */}
        <CustomizeGroupModal
          open={editOpen}
          mode="edit"
          initialGroup={selectedGroup}
          friends={friends}
          onClose={() => setEditOpen(false)}
          onUpdate={onUpdateGroup}
        />
      </div>
    );
  }

  // --- Groups Grid ---
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-900">
            {groups.length === 0
              ? 'Shared groups'
              : overallStats.net > 0.005
                ? (
                  <>
                    Overall, you are owed{' '}
                    <span className="font-mono font-tabular text-[#0D6E5C]">
                      {formatCurrency(overallStats.net, currency)}
                    </span>
                  </>
                )
                : overallStats.net < -0.005
                  ? (
                    <>
                      Overall, you owe{' '}
                      <span className="font-mono font-tabular text-red-700">
                        {formatCurrency(Math.abs(overallStats.net), currency)}
                      </span>
                    </>
                  )
                  : 'Overall, you are all settled up'}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {groups.length} active shared {groups.length === 1 ? 'group' : 'groups'}
          </p>
        </div>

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
            Create a group for trips, home expenses, couples, or shared bills. Every expense you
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
            const meta = getGroupTypeMeta(g.category);
            const GroupIcon = meta.icon;
            const owedToMe = sum.myNetBalance > 0.005;
            const iOwe = sum.myNetBalance < -0.005;

            return (
              <button
                key={g.id}
                type="button"
                onClick={() => openGroupDetail(g.id)}
                className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer flex flex-col justify-between"
              >
                <div className="flex items-start gap-3.5">
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${meta.bgClass}`}
                  >
                    <GroupIcon className={`w-6 h-6 ${meta.iconClass}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-base font-semibold text-slate-900 truncate">
                      {g.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {g.category}
                      <span aria-hidden="true"> · </span>
                      <span>
                        {members.length} {members.length === 1 ? 'person' : 'people'}
                      </span>
                      {g.isCollaborative && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>Shared</span>
                        </>
                      )}
                    </p>
                    {g.description && (
                      <p className="text-xs text-slate-500 line-clamp-1 mt-1.5">{g.description}</p>
                    )}
                  </div>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-[11px] text-slate-500">Group spend</p>
                    <p className="font-mono text-sm font-tabular font-medium text-slate-900">
                      {formatCurrency(sum.totalSpend, currency)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p
                      className={`text-[11px] font-medium ${
                        owedToMe ? 'text-[#0D6E5C]' : iOwe ? 'text-red-700' : 'text-slate-500'
                      }`}
                    >
                      {owedToMe ? 'you are owed' : iOwe ? 'you owe' : 'settled up'}
                    </p>
                    <p
                      className={`font-mono text-base font-tabular font-semibold ${
                        owedToMe ? 'text-[#0D6E5C]' : iOwe ? 'text-red-700' : 'text-slate-500'
                      }`}
                    >
                      {owedToMe || iOwe
                        ? formatCurrency(Math.abs(sum.myNetBalance), currency)
                        : formatCurrency(0, currency)}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Create Group Modal */}
      <CustomizeGroupModal
        open={createOpen}
        mode="create"
        friends={friends}
        onClose={() => setCreateOpen(false)}
        onCreate={async (input) => {
          const id = await onCreateGroup(input);
          if (id) openGroupDetail(id);
          return id;
        }}
      />
    </div>
  );
}
