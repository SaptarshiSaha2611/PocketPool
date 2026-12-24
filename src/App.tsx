import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { Menu, Plus } from 'lucide-react';
import { auth, testConnection } from './lib/firebase';
import { ensureUserProfile, normalizeEmail } from './lib/firestoreService';
import { getUserErrorMessage } from './lib/errors';
import {
  computeFriendBalances,
  getRecentMonthKeys,
  projectSharedExpenseForUser,
} from './lib/accounting';
import { currentMonthKey } from './lib/validation';
import { usePersonalData } from './hooks/usePersonalData';
import { useSharedGroups } from './hooks/useSharedGroups';
import { useJointAccounts } from './hooks/useJointAccounts';
import { useRecurringRules } from './hooks/useRecurringRules';
import { useLedgerActions } from './hooks/useLedgerActions';
import type {
  AppView,
  GroupMemberRecord,
  GroupRecord,
  SettlementDirection,
  TransactionRecord,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthView } from './components/AuthView';
import { Sidebar } from './components/Sidebar';
import { OverviewView } from './components/OverviewView';
import { TransactionsView } from './components/TransactionsView';
import { BudgetsView } from './components/BudgetsView';
import { RecurringView } from './components/RecurringView';
import {
  RecurringApprovalBanner,
  RecurringNotificationBell,
} from './components/RecurringNotifications';
import { GroupsView } from './components/GroupsView';
import { JointAccountsView } from './components/JointAccountsView';
import { FriendsView } from './components/FriendsView';
import { AddTransactionModal } from './components/AddTransactionModal';
import { SettleUpModal } from './components/SettleUpModal';
import { TruncationNotice } from './components/TruncationNotice';

const VIEW_TITLES: Record<AppView, string> = {
  overview: 'Overview',
  transactions: 'Transactions',
  budgets: 'Budgets',
  recurring: 'Recurring',
  groups: 'Groups',
  joint: 'Joint Accounts',
  friends: 'Friends',
};

interface ToastState {
  message: string;
  tone: 'default' | 'error';
  onUndo?: () => Promise<void>;
}

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeView, setActiveView] = useState<AppView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey());
  const [dismissedBannerKey, setDismissedBannerKey] = useState('');
  const [dismissedTruncationKey, setDismissedTruncationKey] = useState('');

  // Modal state
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [defaultGroupId, setDefaultGroupId] = useState<string | undefined>(undefined);
  const [defaultFriendId, setDefaultFriendId] = useState<string | undefined>(undefined);

  const [settleModalOpen, setSettleModalOpen] = useState(false);
  const [settlePrefill, setSettlePrefill] = useState<{
    counterpartyId: string;
    counterpartyName: string;
    counterpartyEmail?: string;
    amount: number;
    direction: SettlementDirection;
    groupId?: string;
    groupName?: string;
  } | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'default' | 'error' = 'default', onUndo?: () => Promise<void>) => {
      setUndoBusy(false);
      setToast({ message, tone, onUndo });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      const duration = onUndo ? 6000 : tone === 'error' ? 5000 : 3200;
      toastTimerRef.current = window.setTimeout(
        () => setToast((curr) => (curr?.message === message ? null : curr)),
        duration
      );
    },
    []
  );

  const reportError = useCallback(
    (err: unknown) => {
      showToast(getUserErrorMessage(err), 'error');
    },
    [showToast]
  );

  // Startup connectivity check + Auth listener
  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setDismissedBannerKey('');
      setDismissedTruncationKey('');
      if (nextUser) {
        try {
          await ensureUserProfile(nextUser);
        } catch (err) {
          console.error(err);
        }
      }
      setAuthReady(true);
    });
    return () => {
      unsub();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const uid = user?.uid ?? null;
  const userEmailLower = user?.email ? normalizeEmail(user.email) : '';
  const selfName = user?.displayName || user?.email?.split('@')[0] || 'You';

  // Real-time Firestore data hooks
  const personal = usePersonalData(authReady, uid, reportError);
  const shared = useSharedGroups(authReady, user, userEmailLower, reportError);
  const joint = useJointAccounts(authReady, user, userEmailLower, reportError);
  const recurring = useRecurringRules(authReady, uid, joint.confirmedJointAccountIds, reportError);

  // Unified merged collections
  const groups = useMemo<GroupRecord[]>(
    () => [...shared.sharedGroups, ...personal.legacyGroups],
    [shared.sharedGroups, personal.legacyGroups]
  );

  const groupMembers = useMemo<Record<string, GroupMemberRecord[]>>(
    () => ({ ...personal.legacyGroupMembers, ...shared.sharedGroupMembers }),
    [personal.legacyGroupMembers, shared.sharedGroupMembers]
  );

  const transactions = useMemo<TransactionRecord[]>(() => {
    if (!uid) return [];
    const projected: TransactionRecord[] = [];
    for (const expList of Object.values(shared.sharedExpensesByGroup)) {
      for (const exp of expList) {
        projected.push(projectSharedExpenseForUser(exp, userEmailLower, uid));
      }
    }
    return [...personal.personalTransactions, ...projected];
  }, [personal.personalTransactions, shared.sharedExpensesByGroup, userEmailLower, uid]);

  const friendBalances = useMemo(
    () => computeFriendBalances(transactions, personal.friends, groups, groupMembers),
    [transactions, personal.friends, groups, groupMembers]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>(getRecentMonthKeys(6));
    for (const tx of transactions) {
      if (tx.date && tx.date.length >= 7) set.add(tx.date.slice(0, 7));
    }
    return Array.from(set).sort((a, b) => (a < b ? 1 : -1));
  }, [transactions]);

  const truncatedItems = useMemo(
    () => [
      ...personal.truncatedItems,
      ...shared.truncatedItems,
      ...joint.truncatedItems,
      ...recurring.truncatedItems,
    ],
    [personal.truncatedItems, shared.truncatedItems, joint.truncatedItems, recurring.truncatedItems]
  );

  const truncationKey = useMemo(
    () => truncatedItems.map((i) => `${i.key}:${i.limit}`).sort().join('|'),
    [truncatedItems]
  );

  const actions = useLedgerActions({
    user,
    uid,
    userEmailLower,
    selfName,
    settings: personal.settings,
    setSettings: personal.setSettings,
    groups,
    legacyGroupMembers: personal.legacyGroupMembers,
    personalTransactions: personal.personalTransactions,
    budgets: personal.budgets,
    customCategories: personal.customCategories,
    recurringRules: recurring.recurringRules,
    pendingRecurringRules: recurring.pendingRecurringRules,
    jointAccounts: joint.jointAccounts,
    jointEntriesByAccount: joint.jointEntriesByAccount,
    editingTx,
    removeCollaborativeGroup: shared.removeCollaborativeGroup,
    removeJointAccount: joint.removeJointAccount,
    showToast,
  });

  const openAddModal = (opts?: { groupId?: string; friendId?: string; tx?: TransactionRecord }) => {
    setEditingTx(opts?.tx ?? null);
    setDefaultGroupId(opts?.groupId);
    setDefaultFriendId(opts?.friendId);
    setTxModalOpen(true);
  };

  const openSettle = (prefill: {
    counterpartyId: string;
    counterpartyName: string;
    counterpartyEmail?: string;
    amount: number;
    direction: SettlementDirection;
    groupId?: string;
    groupName?: string;
  }) => {
    setSettlePrefill(prefill);
    setSettleModalOpen(true);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center">
        <p className="text-sm text-slate-500">Loading PocketPool...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthView />;
  }

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        user={user}
        currency={personal.settings.currency}
        onChangeCurrency={actions.handleChangeCurrency}
        onSignOut={() => void signOut(auth)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        pendingRecurringCount={recurring.pendingRecurringRules.length}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-lg font-semibold text-slate-900 truncate">
              {VIEW_TITLES[activeView]}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <RecurringNotificationBell
              pendingRules={recurring.pendingRecurringRules}
              currency={personal.settings.currency}
              busyRuleId={actions.busyRecurringRuleId}
              approvingAll={actions.approvingAllRecurring}
              onApprove={actions.handlePostRecurringNow}
              onDeny={actions.handleDenyRecurringRule}
              onApproveAll={actions.handleApproveAllRecurringRules}
              onOpenRecurring={() => setActiveView('recurring')}
            />
            <button
              type="button"
              onClick={() => openAddModal()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add expense</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 sm:py-8 max-w-[1280px] w-full mx-auto">
          {personal.dataLoading ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse"
                  />
                ))}
              </div>
              <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
            </div>
          ) : (
            <>
              {truncatedItems.length > 0 && dismissedTruncationKey !== truncationKey && (
                <TruncationNotice
                  items={truncatedItems}
                  onDismiss={() => setDismissedTruncationKey(truncationKey)}
                />
              )}

              {recurring.pendingRecurringRules.length > 0 &&
                dismissedBannerKey !== recurring.pendingBannerKey && (
                  <RecurringApprovalBanner
                    pendingRules={recurring.pendingRecurringRules}
                    currency={personal.settings.currency}
                    busyRuleId={actions.busyRecurringRuleId}
                    approvingAll={actions.approvingAllRecurring}
                    onApprove={actions.handlePostRecurringNow}
                    onDeny={actions.handleDenyRecurringRule}
                    onApproveAll={actions.handleApproveAllRecurringRules}
                    onOpenRecurring={() => setActiveView('recurring')}
                    onDismiss={() => setDismissedBannerKey(recurring.pendingBannerKey)}
                  />
                )}

              {activeView === 'overview' && (
                <OverviewView
                  transactions={transactions}
                  budgets={personal.budgets}
                  friendBalances={friendBalances}
                  jointAccounts={joint.jointAccounts}
                  jointEntriesByAccount={joint.jointEntriesByAccount}
                  currency={personal.settings.currency}
                  selectedMonth={selectedMonth === 'all' ? currentMonthKey() : selectedMonth}
                  onChangeMonth={setSelectedMonth}
                  availableMonths={availableMonths}
                  onNavigate={setActiveView}
                  onAddNew={() => openAddModal()}
                  onLoadSample={actions.handleLoadSample}
                  loadingSample={actions.loadingSample}
                  onSettleUp={openSettle}
                  quickPresets={personal.quickPresets}
                  busyPresetId={actions.busyPresetId}
                  customCategories={personal.customCategories}
                  onRunQuickPreset={actions.handleRunQuickPreset}
                  onCreateQuickPreset={actions.handleCreateQuickPreset}
                  onUpdateQuickPreset={actions.handleUpdateQuickPreset}
                  onDeleteQuickPreset={actions.handleDeleteQuickPreset}
                  onAddCategory={actions.handleAddCategory}
                  onRenameCategory={actions.handleRenameCategory}
                  onDeleteCategory={actions.handleDeleteCategory}
                />
              )}

              {activeView === 'transactions' && (
                <TransactionsView
                  transactions={transactions}
                  groups={groups}
                  currency={personal.settings.currency}
                  selectedMonth={selectedMonth}
                  onChangeMonth={setSelectedMonth}
                  availableMonths={availableMonths}
                  onEdit={(tx) => openAddModal({ tx })}
                  onDelete={actions.handleDeleteTx}
                  onAddNew={() => openAddModal()}
                  customCategories={personal.customCategories}
                />
              )}

              {activeView === 'budgets' && (
                <BudgetsView
                  budgets={personal.budgets}
                  transactions={transactions}
                  settings={personal.settings}
                  currency={personal.settings.currency}
                  selectedMonth={selectedMonth === 'all' ? currentMonthKey() : selectedMonth}
                  onChangeMonth={setSelectedMonth}
                  availableMonths={availableMonths}
                  onSaveBudget={actions.handleSaveBudget}
                  onDeleteBudget={actions.handleDeleteBudget}
                  onUpdateIncomeGoal={actions.handleUpdateIncomeGoal}
                  customCategories={personal.customCategories}
                  onAddCategory={actions.handleAddCategory}
                  onRenameCategory={actions.handleRenameCategory}
                  onDeleteCategory={actions.handleDeleteCategory}
                />
              )}

              {activeView === 'recurring' && (
                <RecurringView
                  rules={recurring.recurringRules}
                  jointAccounts={joint.jointAccounts}
                  currency={personal.settings.currency}
                  onCreateRule={actions.handleCreateRecurringRule}
                  onUpdateRule={actions.handleUpdateRecurringRule}
                  onToggleRule={actions.handleToggleRecurringRule}
                  onPostNow={actions.handlePostRecurringNow}
                  onDenyRule={actions.handleDenyRecurringRule}
                  busyRuleId={actions.busyRecurringRuleId}
                  onDeleteRule={actions.handleDeleteRecurringRule}
                  customCategories={personal.customCategories}
                  onAddCategory={actions.handleAddCategory}
                  onRenameCategory={actions.handleRenameCategory}
                  onDeleteCategory={actions.handleDeleteCategory}
                />
              )}

              {activeView === 'groups' && (
                <GroupsView
                  groups={groups}
                  groupMembers={groupMembers}
                  friends={personal.friends}
                  transactions={transactions}
                  currency={personal.settings.currency}
                  onCreateGroup={actions.handleCreateGroup}
                  onDeleteGroup={actions.handleDeleteGroup}
                  onAddMember={actions.handleAddMember}
                  onRemoveMember={actions.handleRemoveMember}
                  onMigrateGroup={actions.handleMigrateGroup}
                  onAddGroupExpense={(gId) => openAddModal({ groupId: gId })}
                  onSettleUp={openSettle}
                  onDeleteTx={actions.handleDeleteTx}
                />
              )}

              {activeView === 'joint' && (
                <JointAccountsView
                  accounts={joint.jointAccounts}
                  membersByAccount={joint.jointMembersByAccount}
                  entriesByAccount={joint.jointEntriesByAccount}
                  friends={personal.friends}
                  currency={personal.settings.currency}
                  currentUid={user.uid}
                  userEmailLower={userEmailLower}
                  selfName={selfName}
                  availableMonths={availableMonths}
                  onCreateAccount={actions.handleCreateJointAccount}
                  onUpdateAccount={actions.handleUpdateJointAccount}
                  onDeleteAccount={actions.handleDeleteJointAccount}
                  onAddMember={actions.handleAddJointMember}
                  onRemoveMember={actions.handleRemoveJointMember}
                  onSaveEntry={actions.handleSaveJointEntry}
                  onDeleteEntry={actions.handleDeleteJointEntry}
                  customCategories={personal.customCategories}
                  onAddCategory={actions.handleAddCategory}
                  onRenameCategory={actions.handleRenameCategory}
                  onDeleteCategory={actions.handleDeleteCategory}
                />
              )}

              {activeView === 'friends' && (
                <FriendsView
                  friends={personal.friends}
                  friendBalances={friendBalances}
                  currency={personal.settings.currency}
                  onAddFriend={actions.handleAddFriend}
                  onDeleteFriend={actions.handleDeleteFriend}
                  onSplitWithFriend={(fId) => openAddModal({ friendId: fId })}
                  onSettleUp={openSettle}
                />
              )}
            </>
          )}
        </main>
      </div>

      <AddTransactionModal
        open={txModalOpen}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
          setDefaultGroupId(undefined);
          setDefaultFriendId(undefined);
        }}
        onSave={actions.handleSaveTransaction}
        currency={personal.settings.currency}
        selfName={selfName}
        groups={groups}
        groupMembers={groupMembers}
        friends={personal.friends}
        editingTx={editingTx}
        defaultGroupId={defaultGroupId}
        defaultFriendId={defaultFriendId}
        customCategories={personal.customCategories}
        onAddCategory={actions.handleAddCategory}
        onRenameCategory={actions.handleRenameCategory}
        onDeleteCategory={actions.handleDeleteCategory}
      />

      <SettleUpModal
        open={settleModalOpen}
        onClose={() => {
          setSettleModalOpen(false);
          setSettlePrefill(null);
        }}
        onSave={(input) => actions.handleSaveTransaction(input)}
        currency={personal.settings.currency}
        selfName={selfName}
        prefill={settlePrefill}
      />

      {toast && (
        <div
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-2.5 text-sm font-medium text-white rounded-lg shadow-md flex items-center gap-3 ${
            toast.tone === 'error' ? 'bg-red-700' : 'bg-slate-900'
          }`}
        >
          <span className="min-w-0">{toast.message}</span>
          {toast.onUndo && (
            <button
              type="button"
              disabled={undoBusy}
              onClick={() => {
                const undoFn = toast.onUndo;
                if (!undoFn) return;
                if (toastTimerRef.current !== null) {
                  window.clearTimeout(toastTimerRef.current);
                  toastTimerRef.current = null;
                }
                setUndoBusy(true);
                void undoFn().catch((err) => {
                  reportError(err);
                }).finally(() => {
                  setUndoBusy(false);
                });
              }}
              className="text-xs font-semibold text-emerald-300 hover:text-emerald-200 underline underline-offset-2 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {undoBusy ? 'Undoing...' : 'Undo'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
