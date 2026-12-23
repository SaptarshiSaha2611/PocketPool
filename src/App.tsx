import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { Menu, Plus } from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  testConnection,
} from './lib/firebase';
import {
  addGroupMember,
  addJointAccountMember,
  addSharedGroupMember,
  createCustomCategory,
  createFriend,
  createJointAccountEntry,
  createJointAccountWithMembers,
  createRecurringRule,
  createSharedExpense,
  createSharedGroupWithMembers,
  createTransaction,
  deleteBudget,
  deleteCustomCategory,
  deleteFriend,
  deleteGroup,
  deleteJointAccount,
  deleteJointAccountEntry,
  deleteRecurringRule,
  deleteSharedExpense,
  deleteSharedGroup,
  deleteTransaction,
  ensureUserProfile,
  loadSampleLedger,
  migrateLegacyGroupToShared,
  normalizeEmail,
  postSingleRecurringOccurrence,
  removeGroupMember,
  removeJointAccountMember,
  removeSharedGroupMember,
  renameCustomCategory,
  saveUserSettings,
  skipRecurringOccurrence,
  syncJointMemberUidIfNeeded,
  syncMemberUidIfNeeded,
  toggleRecurringRule,
  updateJointAccount,
  updateJointAccountEntry,
  updateRecurringRule,
  updateSharedExpense,
  updateTransaction,
  upsertBudget,
  type JointAccountEntryInput,
  type RecurringRuleInput,
  type TransactionInput,
} from './lib/firestoreService';
import {
  computeFriendBalances,
  getRecentMonthKeys,
  projectSharedExpenseForUser,
} from './lib/accounting';
import {
  advanceRecurringDate,
  currentMonthKey,
  recurringFrequencyLabel,
  todayIsoDate,
} from './lib/validation';
import type {
  AppView,
  BudgetRecord,
  CurrencyCode,
  CustomCategoryKind,
  CustomCategoryRecord,
  ExpenseCategory,
  FriendRecord,
  GroupCategory,
  GroupMemberRecord,
  GroupRecord,
  IncomeCategory,
  JointAccountEntryRecord,
  JointAccountMemberRecord,
  JointAccountRecord,
  RecurringFrequency,
  RecurringRuleRecord,
  SettlementDirection,
  SharedExpenseRecord,
  TransactionRecord,
  UserSettings,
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

const VIEW_TITLES: Record<AppView, string> = {
  overview: 'Overview',
  transactions: 'Transactions',
  budgets: 'Budgets',
  recurring: 'Recurring',
  groups: 'Groups',
  joint: 'Joint Accounts',
  friends: 'Friends',
};

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeView, setActiveView] = useState<AppView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey());
  const [settings, setSettings] = useState<UserSettings>({
    ownerId: '',
    currency: 'USD',
    monthlyIncomeGoal: 6000,
  });

  // Personal namespace data
  const [personalTransactions, setPersonalTransactions] = useState<TransactionRecord[]>([]);
  const [budgets, setBudgets] = useState<BudgetRecord[]>([]);
  const [legacyGroups, setLegacyGroups] = useState<GroupRecord[]>([]);
  const [legacyGroupMembers, setLegacyGroupMembers] = useState<Record<string, GroupMemberRecord[]>>({});
  const [friends, setFriends] = useState<FriendRecord[]>([]);
  const [customCategories, setCustomCategories] = useState<CustomCategoryRecord[]>([]);

  // Collaborative email-shared groups (/sharedGroups)
  const [sharedGroups, setSharedGroups] = useState<GroupRecord[]>([]);
  const [confirmedSharedGroupIds, setConfirmedSharedGroupIds] = useState<string[]>([]);
  const [sharedGroupMembers, setSharedGroupMembers] = useState<Record<string, GroupMemberRecord[]>>({});
  const [sharedExpensesByGroup, setSharedExpensesByGroup] = useState<Record<string, SharedExpenseRecord[]>>({});
  const syncedMemberIdsRef = useRef<Set<string>>(new Set());
  const deletingGroupIdsRef = useRef<Set<string>>(new Set());

  // Collaborative joint accounts (/jointAccounts)
  const [jointAccounts, setJointAccounts] = useState<JointAccountRecord[]>([]);
  const [confirmedJointAccountIds, setConfirmedJointAccountIds] = useState<string[]>([]);
  const [jointMembersByAccount, setJointMembersByAccount] = useState<Record<string, JointAccountMemberRecord[]>>({});
  const [jointEntriesByAccount, setJointEntriesByAccount] = useState<Record<string, JointAccountEntryRecord[]>>({});
  const syncedJointMemberIdsRef = useRef<Set<string>>(new Set());
  const deletingJointAccountIdsRef = useRef<Set<string>>(new Set());

  // Recurring schedules (/users/{uid}/recurringRules)
  const [recurringRules, setRecurringRules] = useState<RecurringRuleRecord[]>([]);
  const [recurringLoaded, setRecurringLoaded] = useState(false);
  const [busyRecurringRuleId, setBusyRecurringRuleId] = useState<string | null>(null);
  const [approvingAllRecurring, setApprovingAllRecurring] = useState(false);
  const [dismissedBannerKey, setDismissedBannerKey] = useState('');

  const [dataLoading, setDataLoading] = useState(true);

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

  const [loadingSample, setLoadingSample] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3200);
  };

  // Startup connectivity check + Auth listener
  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      syncedMemberIdsRef.current.clear();
      deletingGroupIdsRef.current.clear();
      syncedJointMemberIdsRef.current.clear();
      deletingJointAccountIdsRef.current.clear();
      setDismissedBannerKey('');
      if (nextUser) {
        try {
          await ensureUserProfile(nextUser);
        } catch (err) {
          console.error(err);
        }
      } else {
        setPersonalTransactions([]);
        setBudgets([]);
        setLegacyGroups([]);
        setLegacyGroupMembers({});
        setFriends([]);
        setSharedGroups([]);
        setConfirmedSharedGroupIds([]);
        setSharedGroupMembers({});
        setSharedExpensesByGroup({});
        setJointAccounts([]);
        setConfirmedJointAccountIds([]);
        setJointMembersByAccount({});
        setJointEntriesByAccount({});
        setRecurringRules([]);
        setRecurringLoaded(false);
        setDataLoading(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const uid = user?.uid ?? null;
  const userEmailLower = user?.email ? normalizeEmail(user.email) : '';

  // Real-time Firestore listeners for personal workspace
  useEffect(() => {
    if (!authReady || !uid) return;
    setDataLoading(true);

    const prefPath = `users/${uid}/settings/preferences`;
    const unsubSettings = onSnapshot(
      doc(db, 'users', uid, 'settings', 'preferences'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserSettings;
          setSettings({
            ownerId: data.ownerId,
            currency: data.currency || 'USD',
            monthlyIncomeGoal: typeof data.monthlyIncomeGoal === 'number' ? data.monthlyIncomeGoal : 0,
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, prefPath)
    );

    const txPath = `users/${uid}/transactions`;
    const unsubTx = onSnapshot(
      query(collection(db, txPath), where('ownerId', '==', uid), limit(300)),
      (snap) => {
        const list: TransactionRecord[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TransactionRecord, 'id'>),
        }));
        setPersonalTransactions(list);
        setDataLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, txPath)
    );

    const budgetPath = `users/${uid}/budgets`;
    const unsubBudgets = onSnapshot(
      query(collection(db, budgetPath), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        setBudgets(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BudgetRecord, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, budgetPath)
    );

    const groupPath = `users/${uid}/groups`;
    const unsubGroups = onSnapshot(
      query(collection(db, groupPath), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        setLegacyGroups(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<GroupRecord, 'id'>),
            isCollaborative: false,
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, groupPath)
    );

    const friendPath = `users/${uid}/friends`;
    const unsubFriends = onSnapshot(
      query(collection(db, friendPath), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        setFriends(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRecord, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, friendPath)
    );

    const recPath = `users/${uid}/recurringRules`;
    const unsubRecurring = onSnapshot(
      query(collection(db, recPath), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        setRecurringRules(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<RecurringRuleRecord, 'id'>),
          }))
        );
        setRecurringLoaded(true);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, recPath)
    );

    const catPath = `users/${uid}/categories`;
    const unsubCategories = onSnapshot(
      query(collection(db, catPath), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        setCustomCategories(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CustomCategoryRecord, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, catPath)
    );

    return () => {
      unsubSettings();
      unsubTx();
      unsubBudgets();
      unsubGroups();
      unsubFriends();
      unsubRecurring();
      unsubCategories();
    };
  }, [authReady, uid]);

  // Real-time listener for collaborative email-shared groups (/sharedGroups)
  useEffect(() => {
    if (!authReady || !uid || !userEmailLower) return;
    const path = 'sharedGroups';
    const q = query(
      collection(db, path),
      where('memberEmails', 'array-contains', userEmailLower),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const activeDocs = snap.docs.filter((d) => !deletingGroupIdsRef.current.has(d.id));
        setSharedGroups(
          activeDocs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.createdByUid || ''),
              createdByUid: String(data.createdByUid || ''),
              name: String(data.name || ''),
              category: data.category,
              description: String(data.description || ''),
              defaultSplit: data.defaultSplit || 'equal',
              simplifyDebts: Boolean(data.simplifyDebts),
              memberEmails: Array.isArray(data.memberEmails) ? data.memberEmails : [],
              isCollaborative: true,
              createdAt: data.createdAt,
              updatedAt: data.updatedAt,
            } as GroupRecord;
          })
        );
        // Only subscribe to members/expenses once the parent group doc is server-confirmed
        // (avoids optimistic local-cache permission-denied race on creation)
        setConfirmedSharedGroupIds(
          activeDocs
            .filter((d) => !d.metadata.hasPendingWrites)
            .map((d) => d.id)
            .sort()
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, userEmailLower]);

  // Subscribe to legacy group members
  const legacyGroupIdsKey = useMemo(
    () => legacyGroups.map((g) => g.id).sort().join(','),
    [legacyGroups]
  );

  useEffect(() => {
    if (!authReady || !uid || !legacyGroupIdsKey) {
      setLegacyGroupMembers({});
      return;
    }
    const ids = legacyGroupIdsKey.split(',').filter(Boolean);
    const unsubs = ids.map((groupId) => {
      const mPath = `users/${uid}/groups/${groupId}/members`;
      return onSnapshot(
        query(
          collection(db, mPath),
          where('ownerId', '==', uid),
          where('groupId', '==', groupId),
          limit(50)
        ),
        (snap) => {
          const list: GroupMemberRecord[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<GroupMemberRecord, 'id'>),
          }));
          setLegacyGroupMembers((prev) => ({ ...prev, [groupId]: list }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, mPath)
      );
    });
    return () => unsubs.forEach((u) => u());
  }, [authReady, uid, legacyGroupIdsKey]);

  // Subscribe to collaborative group members & expenses (server-confirmed groups only)
  const sharedGroupIdsKey = useMemo(
    () => confirmedSharedGroupIds.join(','),
    [confirmedSharedGroupIds]
  );

  useEffect(() => {
    if (!authReady || !uid || !userEmailLower || !sharedGroupIdsKey) {
      setSharedGroupMembers({});
      setSharedExpensesByGroup({});
      return;
    }
    const ids = sharedGroupIdsKey.split(',').filter(Boolean);
    const unsubs: Array<() => void> = [];

    for (const groupId of ids) {
      const mPath = `sharedGroups/${groupId}/members`;
      unsubs.push(
        onSnapshot(
          query(collection(db, mPath), limit(50)),
          (snap) => {
            const list: GroupMemberRecord[] = snap.docs.map((d) => {
              const data = d.data();
              const email = String(data.email || '').trim().toLowerCase();
              const isSelf = Boolean(email) && email === userEmailLower;
              const rec: GroupMemberRecord = {
                id: d.id,
                ownerId: uid,
                groupId,
                name: String(data.name || 'Member'),
                email,
                isSelf,
                uid: String(data.uid || ''),
                createdAt: data.createdAt,
                updatedAt: data.updatedAt,
              };
              // Bind current user's UID once when an invited member signs in for the first time
              if (
                user &&
                isSelf &&
                !rec.uid &&
                !syncedMemberIdsRef.current.has(`${groupId}:${d.id}`)
              ) {
                syncedMemberIdsRef.current.add(`${groupId}:${d.id}`);
                void syncMemberUidIfNeeded(groupId, rec, user).catch(console.error);
              }
              return rec;
            });
            setSharedGroupMembers((prev) => ({ ...prev, [groupId]: list }));
          },
          (err) => {
            if (deletingGroupIdsRef.current.has(groupId)) return;
            handleFirestoreError(err, OperationType.LIST, mPath);
          }
        )
      );

      const ePath = `sharedGroups/${groupId}/expenses`;
      unsubs.push(
        onSnapshot(
          query(collection(db, ePath), limit(300)),
          (snap) => {
            const list: SharedExpenseRecord[] = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<SharedExpenseRecord, 'id'>),
            }));
            setSharedExpensesByGroup((prev) => ({ ...prev, [groupId]: list }));
          },
          (err) => {
            if (deletingGroupIdsRef.current.has(groupId)) return;
            handleFirestoreError(err, OperationType.LIST, ePath);
          }
        )
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [authReady, uid, userEmailLower, sharedGroupIdsKey, user]);

  // Real-time listener for collaborative joint accounts (/jointAccounts)
  useEffect(() => {
    if (!authReady || !uid || !userEmailLower) return;
    const path = 'jointAccounts';
    const q = query(
      collection(db, path),
      where('memberEmails', 'array-contains', userEmailLower),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const activeDocs = snap.docs.filter((d) => !deletingJointAccountIdsRef.current.has(d.id));
        setJointAccounts(
          activeDocs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              createdByUid: String(data.createdByUid || ''),
              name: String(data.name || 'Joint Account'),
              institution: String(data.institution || ''),
              description: String(data.description || ''),
              openingBalance: typeof data.openingBalance === 'number' ? data.openingBalance : 0,
              memberEmails: Array.isArray(data.memberEmails) ? data.memberEmails : [],
              createdAt: data.createdAt,
              updatedAt: data.updatedAt,
            } as JointAccountRecord;
          })
        );
        setConfirmedJointAccountIds(
          activeDocs
            .filter((d) => !d.metadata.hasPendingWrites)
            .map((d) => d.id)
            .sort()
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [authReady, uid, userEmailLower]);

  const jointAccountIdsKey = useMemo(
    () => confirmedJointAccountIds.join(','),
    [confirmedJointAccountIds]
  );

  useEffect(() => {
    if (!authReady || !uid || !userEmailLower || !jointAccountIdsKey) {
      setJointMembersByAccount({});
      setJointEntriesByAccount({});
      return;
    }
    const ids = jointAccountIdsKey.split(',').filter(Boolean);
    const unsubs: Array<() => void> = [];

    for (const accountId of ids) {
      const mPath = `jointAccounts/${accountId}/members`;
      unsubs.push(
        onSnapshot(
          query(collection(db, mPath), limit(50)),
          (snap) => {
            const list: JointAccountMemberRecord[] = snap.docs.map((d) => {
              const data = d.data();
              const email = String(data.email || '').trim().toLowerCase();
              const isSelf = Boolean(email) && email === userEmailLower;
              const rec: JointAccountMemberRecord = {
                id: d.id,
                accountId,
                name: String(data.name || 'Member'),
                email,
                uid: String(data.uid || ''),
                isSelf,
                createdAt: data.createdAt,
                updatedAt: data.updatedAt,
              };
              if (
                user &&
                isSelf &&
                !rec.uid &&
                !syncedJointMemberIdsRef.current.has(`${accountId}:${d.id}`)
              ) {
                syncedJointMemberIdsRef.current.add(`${accountId}:${d.id}`);
                void syncJointMemberUidIfNeeded(accountId, rec, user).catch(console.error);
              }
              return rec;
            });
            setJointMembersByAccount((prev) => ({ ...prev, [accountId]: list }));
          },
          (err) => {
            if (deletingJointAccountIdsRef.current.has(accountId)) return;
            handleFirestoreError(err, OperationType.LIST, mPath);
          }
        )
      );

      const ePath = `jointAccounts/${accountId}/entries`;
      unsubs.push(
        onSnapshot(
          query(collection(db, ePath), limit(500)),
          (snap) => {
            const list: JointAccountEntryRecord[] = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<JointAccountEntryRecord, 'id'>),
            }));
            setJointEntriesByAccount((prev) => ({ ...prev, [accountId]: list }));
          },
          (err) => {
            if (deletingJointAccountIdsRef.current.has(accountId)) return;
            handleFirestoreError(err, OperationType.LIST, ePath);
          }
        )
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [authReady, uid, userEmailLower, jointAccountIdsKey, user]);

  // Unified merged collections
  const groups = useMemo<GroupRecord[]>(
    () => [...sharedGroups, ...legacyGroups],
    [sharedGroups, legacyGroups]
  );

  const groupMembers = useMemo<Record<string, GroupMemberRecord[]>>(
    () => ({ ...legacyGroupMembers, ...sharedGroupMembers }),
    [legacyGroupMembers, sharedGroupMembers]
  );

  const transactions = useMemo<TransactionRecord[]>(() => {
    if (!uid) return [];
    const projected: TransactionRecord[] = [];
    for (const expList of Object.values(sharedExpensesByGroup)) {
      for (const exp of expList) {
        projected.push(projectSharedExpenseForUser(exp, userEmailLower, uid));
      }
    }
    return [...personalTransactions, ...projected];
  }, [personalTransactions, sharedExpensesByGroup, userEmailLower, uid]);

  const friendBalances = useMemo(
    () => computeFriendBalances(transactions, friends, groups, groupMembers),
    [transactions, friends, groups, groupMembers]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>(getRecentMonthKeys(6));
    for (const tx of transactions) {
      if (tx.date && tx.date.length >= 7) set.add(tx.date.slice(0, 7));
    }
    return Array.from(set).sort((a, b) => (a < b ? 1 : -1));
  }, [transactions]);

  const selfName = user?.displayName || user?.email?.split('@')[0] || 'You';

  // Due recurring entries waiting for explicit user approval (no silent auto-posting)
  const pendingRecurringRules = useMemo<RecurringRuleRecord[]>(() => {
    if (!authReady || !user || !recurringLoaded) return [];
    const today = todayIsoDate();
    const availableJointIds = new Set(confirmedJointAccountIds);
    return recurringRules
      .filter((r) => {
        if (!r.enabled || !r.nextDueDate || r.nextDueDate > today) return false;
        if (r.targetType === 'joint' && !availableJointIds.has(r.targetAccountId)) return false;
        return true;
      })
      .sort((a, b) => (a.nextDueDate < b.nextDueDate ? -1 : a.nextDueDate > b.nextDueDate ? 1 : 0));
  }, [authReady, user, recurringLoaded, recurringRules, confirmedJointAccountIds]);

  const pendingBannerKey = useMemo(
    () => pendingRecurringRules.map((r) => `${r.id}:${r.nextDueDate}`).join('|'),
    [pendingRecurringRules]
  );

  // Actions
  const openAddModal = (opts?: { groupId?: string; friendId?: string; tx?: TransactionRecord }) => {
    setEditingTx(opts?.tx ?? null);
    setDefaultGroupId(opts?.groupId);
    setDefaultFriendId(opts?.friendId);
    setTxModalOpen(true);
  };

  const handleSaveTransaction = async (
    input: TransactionInput,
    editId?: string,
    recurring?: { frequency: RecurringFrequency }
  ) => {
    if (!uid || !user) return;
    const targetGroup = input.groupId ? groups.find((g) => g.id === input.groupId) : undefined;
    const isCollab = Boolean(targetGroup?.isCollaborative);

    if (isCollab) {
      if (editId && editingTx?.isCollaborative) {
        await updateSharedExpense(user, input.groupId, editId, input);
        showToast('Shared expense updated');
      } else {
        if (editId && !editingTx?.isCollaborative) {
          // Moving a personal expense into a collaborative group
          await deleteTransaction(uid, editId);
        }
        await createSharedExpense(user, input);
        showToast(
          input.type === 'settlement' ? 'Shared settlement recorded' : 'Shared expense synced'
        );
      }
      return;
    }

    if (editId) {
      if (editingTx?.isCollaborative && editingTx.groupId) {
        // Moving out of collaborative group into personal ledger
        await deleteSharedExpense(editingTx.groupId, editId);
        await createTransaction(uid, input);
      } else {
        await updateTransaction(uid, editId, input);
      }
      showToast('Transaction updated');
    } else {
      await createTransaction(uid, input);
      if (
        recurring &&
        (input.type === 'expense' || input.type === 'income') &&
        !input.isShared &&
        input.category !== 'Settlement'
      ) {
        const billingDay = Math.min(31, Math.max(1, Number(input.date.slice(8, 10)) || 1));
        const nextDue = advanceRecurringDate(input.date, recurring.frequency, billingDay);
        await createRecurringRule(uid, {
          type: input.type,
          title: input.title,
          amount: input.amount,
          category: input.category as ExpenseCategory | IncomeCategory,
          frequency: recurring.frequency,
          billingDay,
          startDate: input.date,
          nextDueDate: nextDue,
          lastPostedDate: input.date,
          enabled: true,
          targetType: 'personal',
          targetAccountId: '',
          targetAccountName: '',
          notes: input.notes,
        });
        showToast(
          `Saved & set to repeat ${recurringFrequencyLabel(recurring.frequency).toLowerCase()}`
        );
        return;
      }
      showToast(input.type === 'settlement' ? 'Settlement recorded' : 'Transaction saved');
    }
  };

  const handleDeleteTx = async (tx: TransactionRecord) => {
    if (!uid) return;
    if (tx.isCollaborative && tx.groupId) {
      await deleteSharedExpense(tx.groupId, tx.id);
      showToast('Shared entry deleted');
    } else {
      await deleteTransaction(uid, tx.id);
      showToast('Entry deleted');
    }
  };

  const handleChangeCurrency = async (currency: CurrencyCode) => {
    if (!uid) return;
    setSettings((prev) => ({ ...prev, currency }));
    await saveUserSettings(uid, {
      currency,
      monthlyIncomeGoal: settings.monthlyIncomeGoal,
    });
    showToast(`Currency set to ${currency}`);
  };

  const handleUpdateIncomeGoal = async (goal: number) => {
    if (!uid) return;
    await saveUserSettings(uid, {
      currency: settings.currency,
      monthlyIncomeGoal: goal,
    });
    showToast('Income target updated');
  };

  const handleSaveBudget = async (
    category: ExpenseCategory,
    monthlyLimit: number,
    existing?: BudgetRecord
  ) => {
    if (!uid) return;
    await upsertBudget(uid, category, monthlyLimit, existing);
    showToast(`${category} budget saved`);
  };

  const handleDeleteBudget = async (budget: BudgetRecord) => {
    if (!uid) return;
    await deleteBudget(uid, budget.id);
    showToast(`${budget.category} budget removed`);
  };

  const handleCreateGroup = async (input: {
    name: string;
    category: GroupCategory;
    description: string;
    defaultSplit: 'equal' | 'exact' | 'percentage';
    simplifyDebts: boolean;
    members: Array<{ name: string; email: string }>;
  }) => {
    if (!uid || !user) return '';
    // All newly created groups are live multi-user email-shared groups!
    const id = await createSharedGroupWithMembers(user, input);
    showToast(`Shared group "${input.name}" created`);
    return id;
  };

  const handleDeleteGroup = async (group: GroupRecord, memberIds: string[]) => {
    if (!uid) return;
    if (group.isCollaborative) {
      deletingGroupIdsRef.current.add(group.id);
      setConfirmedSharedGroupIds((prev) => prev.filter((id) => id !== group.id));
      try {
        const expenseIds = (sharedExpensesByGroup[group.id] || []).map((e) => e.id);
        await deleteSharedGroup(group.id, memberIds, expenseIds);
      } catch (err) {
        deletingGroupIdsRef.current.delete(group.id);
        setConfirmedSharedGroupIds((prev) =>
          prev.includes(group.id) ? prev : [...prev, group.id].sort()
        );
        throw err;
      }
      setSharedGroups((prev) => prev.filter((g) => g.id !== group.id));
      setSharedGroupMembers((prev) => {
        const next = { ...prev };
        delete next[group.id];
        return next;
      });
      setSharedExpensesByGroup((prev) => {
        const next = { ...prev };
        delete next[group.id];
        return next;
      });
      window.setTimeout(() => {
        deletingGroupIdsRef.current.delete(group.id);
      }, 5000);
    } else {
      await deleteGroup(uid, group.id, memberIds);
    }
    showToast(`Group "${group.name}" deleted`);
  };

  const handleAddMember = async (groupId: string, name: string, email: string) => {
    if (!uid) return;
    const grp = groups.find((g) => g.id === groupId);
    if (grp?.isCollaborative) {
      await addSharedGroupMember(groupId, name, email, grp.memberEmails || []);
      showToast(`${name} invited to shared group`);
    } else {
      await addGroupMember(uid, groupId, name, email);
      showToast(`${name} added to group`);
    }
  };

  const handleRemoveMember = async (group: GroupRecord, member: GroupMemberRecord) => {
    if (!uid) return;
    if (group.isCollaborative) {
      const creatorEmail = (group.memberEmails && group.memberEmails[0]) || userEmailLower;
      await removeSharedGroupMember(group.id, member, creatorEmail);
    } else {
      await removeGroupMember(uid, group.id, member.id);
    }
    showToast(`${member.name} removed`);
  };

  const handleMigrateGroup = async (group: GroupRecord): Promise<string> => {
    if (!user) return group.id;
    const mems = legacyGroupMembers[group.id] || [];
    const txs = personalTransactions.filter((t) => t.groupId === group.id);
    const newId = await migrateLegacyGroupToShared(user, group, mems, txs);
    showToast(`"${group.name}" upgraded to live email sharing`);
    return newId;
  };

  const handleAddFriend = async (name: string, email: string) => {
    if (!uid) return;
    await createFriend(uid, name, email);
    showToast(`${name} added`);
  };

  const handleDeleteFriend = async (friend: FriendRecord) => {
    if (!uid) return;
    await deleteFriend(uid, friend.id);
    showToast(`${friend.name} removed`);
  };

  // Joint Account Actions
  const handleCreateJointAccount = async (input: {
    name: string;
    institution: string;
    description: string;
    openingBalance: number;
    members: Array<{ name: string; email: string }>;
  }) => {
    if (!user) return '';
    const id = await createJointAccountWithMembers(user, input);
    showToast(`Joint account "${input.name}" created`);
    return id;
  };

  const handleUpdateJointAccount = async (
    accountId: string,
    input: {
      name: string;
      institution: string;
      description: string;
      openingBalance: number;
    }
  ) => {
    await updateJointAccount(accountId, input);
    showToast('Joint account updated');
  };

  const handleDeleteJointAccount = async (
    account: JointAccountRecord,
    memberIds: string[],
    entryIds: string[]
  ) => {
    deletingJointAccountIdsRef.current.add(account.id);
    setConfirmedJointAccountIds((prev) => prev.filter((id) => id !== account.id));
    try {
      await deleteJointAccount(account.id, memberIds, entryIds);
    } catch (err) {
      deletingJointAccountIdsRef.current.delete(account.id);
      setConfirmedJointAccountIds((prev) =>
        prev.includes(account.id) ? prev : [...prev, account.id].sort()
      );
      throw err;
    }
    setJointAccounts((prev) => prev.filter((a) => a.id !== account.id));
    setJointMembersByAccount((prev) => {
      const next = { ...prev };
      delete next[account.id];
      return next;
    });
    setJointEntriesByAccount((prev) => {
      const next = { ...prev };
      delete next[account.id];
      return next;
    });
    window.setTimeout(() => {
      deletingJointAccountIdsRef.current.delete(account.id);
    }, 5000);
    showToast(`Joint account "${account.name}" deleted`);
  };

  const handleAddJointMember = async (accountId: string, name: string, email: string) => {
    const acc = jointAccounts.find((a) => a.id === accountId);
    await addJointAccountMember(accountId, name, email, acc?.memberEmails || []);
    showToast(`${name} invited to joint account`);
  };

  const handleRemoveJointMember = async (
    account: JointAccountRecord,
    member: JointAccountMemberRecord
  ) => {
    const creatorEmail = (account.memberEmails && account.memberEmails[0]) || userEmailLower;
    await removeJointAccountMember(account.id, member, creatorEmail);
    showToast(`${member.name} removed`);
  };

  const handleSaveJointEntry = async (
    input: JointAccountEntryInput,
    editId?: string,
    recurring?: { frequency: RecurringFrequency }
  ) => {
    if (!user || !uid) return;
    if (editId) {
      await updateJointAccountEntry(input.accountId, editId, input);
      showToast('Joint account entry updated');
    } else {
      await createJointAccountEntry(user, input);
      if (recurring && (input.type === 'expense' || input.type === 'deposit')) {
        const billingDay = Math.min(31, Math.max(1, Number(input.date.slice(8, 10)) || 1));
        const nextDue = advanceRecurringDate(input.date, recurring.frequency, billingDay);
        await createRecurringRule(uid, {
          type: input.type === 'deposit' ? 'income' : 'expense',
          title: input.title,
          amount: input.amount,
          category: input.category as ExpenseCategory | IncomeCategory,
          frequency: recurring.frequency,
          billingDay,
          startDate: input.date,
          nextDueDate: nextDue,
          lastPostedDate: input.date,
          enabled: true,
          targetType: 'joint',
          targetAccountId: input.accountId,
          targetAccountName: input.accountName,
          notes: input.notes,
        });
        showToast(
          `Saved & set to repeat ${recurringFrequencyLabel(recurring.frequency).toLowerCase()} in ${input.accountName}`
        );
      } else {
        showToast(
          input.type === 'deposit'
            ? 'Deposit added to joint account'
            : input.type === 'withdrawal'
              ? 'Withdrawal recorded'
              : 'Joint spending logged'
        );
      }
    }
  };

  const handleDeleteJointEntry = async (accountId: string, entryId: string) => {
    await deleteJointAccountEntry(accountId, entryId);
    showToast('Entry deleted');
  };

  // Custom category actions
  const handleAddCategory = async (name: string, kind: CustomCategoryKind) => {
    if (!uid) throw new Error('Sign in required.');
    const created = await createCustomCategory(uid, name, kind);
    showToast(`Added "${created.name}" category`);
    return created;
  };

  const handleRenameCategory = async (category: CustomCategoryRecord, newName: string) => {
    if (!uid) throw new Error('Sign in required.');
    const updated = await renameCustomCategory(
      uid,
      category,
      newName,
      personalTransactions,
      budgets,
      recurringRules,
      customCategories
    );
    showToast(`Renamed category to "${updated}"`);
    return updated;
  };

  const handleDeleteCategory = async (category: CustomCategoryRecord) => {
    if (!uid) throw new Error('Sign in required.');
    await deleteCustomCategory(uid, category.id);
    showToast(`Removed "${category.name}" category`);
  };

  // Recurring rule actions
  const handleCreateRecurringRule = async (input: RecurringRuleInput, postNow: boolean) => {
    if (!uid || !user) return;
    const ruleId = await createRecurringRule(uid, input);
    if (postNow) {
      const ruleObj: RecurringRuleRecord = {
        id: ruleId,
        ownerId: uid,
        ...input,
        lastPostedDate: input.lastPostedDate || '',
      };
      const existingTxIds = new Set(personalTransactions.map((t) => t.id));
      const existingJointIds = new Set<string>();
      for (const list of Object.values(jointEntriesByAccount)) {
        for (const e of list) existingJointIds.add(e.id);
      }
      await postSingleRecurringOccurrence(
        user,
        selfName,
        ruleObj,
        input.startDate,
        existingTxIds,
        existingJointIds
      );
      showToast(`"${input.title}" logged & scheduled`);
    } else {
      showToast(`Recurring rule "${input.title}" created`);
    }
  };

  const handleUpdateRecurringRule = async (ruleId: string, input: RecurringRuleInput) => {
    if (!uid) return;
    await updateRecurringRule(uid, ruleId, input);
    showToast('Recurring rule updated');
  };

  const handleToggleRecurringRule = async (rule: RecurringRuleRecord, enabled: boolean) => {
    if (!uid) return;
    await toggleRecurringRule(uid, rule.id, enabled);
    showToast(enabled ? `Approval reminders turned on for "${rule.title}"` : `Paused "${rule.title}"`);
  };

  const handlePostRecurringNow = async (rule: RecurringRuleRecord) => {
    if (!user) return;
    setBusyRecurringRuleId(rule.id);
    try {
      const existingTxIds = new Set(personalTransactions.map((t) => t.id));
      const existingJointIds = new Set<string>();
      for (const list of Object.values(jointEntriesByAccount)) {
        for (const e of list) existingJointIds.add(e.id);
      }
      const postDate = rule.nextDueDate <= todayIsoDate() ? rule.nextDueDate : todayIsoDate();
      await postSingleRecurringOccurrence(user, selfName, rule, postDate, existingTxIds, existingJointIds);
      showToast(`Approved and added "${rule.title}"`);
    } finally {
      setBusyRecurringRuleId(null);
    }
  };

  const handleDenyRecurringRule = async (rule: RecurringRuleRecord) => {
    if (!uid) return;
    setBusyRecurringRuleId(rule.id);
    try {
      const dueDate = rule.nextDueDate <= todayIsoDate() ? rule.nextDueDate : todayIsoDate();
      await skipRecurringOccurrence(uid, rule, dueDate);
      showToast(`Denied "${rule.title}" — skipped this cycle`);
    } finally {
      setBusyRecurringRuleId(null);
    }
  };

  const handleApproveAllRecurringRules = async () => {
    if (!user || pendingRecurringRules.length === 0) return;
    setApprovingAllRecurring(true);
    try {
      const existingTxIds = new Set(personalTransactions.map((t) => t.id));
      const existingJointIds = new Set<string>();
      for (const list of Object.values(jointEntriesByAccount)) {
        for (const e of list) existingJointIds.add(e.id);
      }
      let approvedCount = 0;
      for (const rule of pendingRecurringRules) {
        const postDate = rule.nextDueDate <= todayIsoDate() ? rule.nextDueDate : todayIsoDate();
        await postSingleRecurringOccurrence(user, selfName, rule, postDate, existingTxIds, existingJointIds);
        approvedCount += 1;
      }
      showToast(
        approvedCount === 1
          ? 'Approved and added 1 recurring entry'
          : `Approved and added ${approvedCount} recurring entries`
      );
    } finally {
      setApprovingAllRecurring(false);
    }
  };

  const handleDeleteRecurringRule = async (rule: RecurringRuleRecord) => {
    if (!uid) return;
    await deleteRecurringRule(uid, rule.id);
    showToast(`Removed "${rule.title}"`);
  };

  const handleLoadSample = async () => {
    if (!user) return;
    setLoadingSample(true);
    try {
      await loadSampleLedger(user);
      showToast('Sample ledger loaded');
    } finally {
      setLoadingSample(false);
    }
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
        currency={settings.currency}
        onChangeCurrency={handleChangeCurrency}
        onSignOut={() => void signOut(auth)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        pendingRecurringCount={pendingRecurringRules.length}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Workspace Header */}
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
              pendingRules={pendingRecurringRules}
              currency={settings.currency}
              busyRuleId={busyRecurringRuleId}
              approvingAll={approvingAllRecurring}
              onApprove={handlePostRecurringNow}
              onDeny={handleDenyRecurringRule}
              onApproveAll={handleApproveAllRecurringRules}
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
          {dataLoading ? (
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
              {pendingRecurringRules.length > 0 && dismissedBannerKey !== pendingBannerKey && (
                <RecurringApprovalBanner
                  pendingRules={pendingRecurringRules}
                  currency={settings.currency}
                  busyRuleId={busyRecurringRuleId}
                  approvingAll={approvingAllRecurring}
                  onApprove={handlePostRecurringNow}
                  onDeny={handleDenyRecurringRule}
                  onApproveAll={handleApproveAllRecurringRules}
                  onOpenRecurring={() => setActiveView('recurring')}
                  onDismiss={() => setDismissedBannerKey(pendingBannerKey)}
                />
              )}
              {activeView === 'overview' && (
                <OverviewView
                  transactions={transactions}
                  budgets={budgets}
                  friendBalances={friendBalances}
                  jointAccounts={jointAccounts}
                  jointEntriesByAccount={jointEntriesByAccount}
                  currency={settings.currency}
                  selectedMonth={selectedMonth === 'all' ? currentMonthKey() : selectedMonth}
                  onChangeMonth={setSelectedMonth}
                  availableMonths={availableMonths}
                  onNavigate={setActiveView}
                  onAddNew={() => openAddModal()}
                  onLoadSample={handleLoadSample}
                  loadingSample={loadingSample}
                  onSettleUp={openSettle}
                />
              )}

              {activeView === 'transactions' && (
                <TransactionsView
                  transactions={transactions}
                  groups={groups}
                  currency={settings.currency}
                  selectedMonth={selectedMonth}
                  onChangeMonth={setSelectedMonth}
                  availableMonths={availableMonths}
                  onEdit={(tx) => openAddModal({ tx })}
                  onDelete={handleDeleteTx}
                  onAddNew={() => openAddModal()}
                  customCategories={customCategories}
                />
              )}

              {activeView === 'budgets' && (
                <BudgetsView
                  budgets={budgets}
                  transactions={transactions}
                  settings={settings}
                  currency={settings.currency}
                  selectedMonth={selectedMonth === 'all' ? currentMonthKey() : selectedMonth}
                  onChangeMonth={setSelectedMonth}
                  availableMonths={availableMonths}
                  onSaveBudget={handleSaveBudget}
                  onDeleteBudget={handleDeleteBudget}
                  onUpdateIncomeGoal={handleUpdateIncomeGoal}
                  customCategories={customCategories}
                  onAddCategory={handleAddCategory}
                  onRenameCategory={handleRenameCategory}
                  onDeleteCategory={handleDeleteCategory}
                />
              )}

              {activeView === 'recurring' && (
                <RecurringView
                  rules={recurringRules}
                  jointAccounts={jointAccounts}
                  currency={settings.currency}
                  onCreateRule={handleCreateRecurringRule}
                  onUpdateRule={handleUpdateRecurringRule}
                  onToggleRule={handleToggleRecurringRule}
                  onPostNow={handlePostRecurringNow}
                  onDenyRule={handleDenyRecurringRule}
                  busyRuleId={busyRecurringRuleId}
                  onDeleteRule={handleDeleteRecurringRule}
                  customCategories={customCategories}
                  onAddCategory={handleAddCategory}
                  onRenameCategory={handleRenameCategory}
                  onDeleteCategory={handleDeleteCategory}
                />
              )}

              {activeView === 'groups' && (
                <GroupsView
                  groups={groups}
                  groupMembers={groupMembers}
                  friends={friends}
                  transactions={transactions}
                  currency={settings.currency}
                  onCreateGroup={handleCreateGroup}
                  onDeleteGroup={handleDeleteGroup}
                  onAddMember={handleAddMember}
                  onRemoveMember={handleRemoveMember}
                  onMigrateGroup={handleMigrateGroup}
                  onAddGroupExpense={(gId) => openAddModal({ groupId: gId })}
                  onSettleUp={openSettle}
                  onDeleteTx={handleDeleteTx}
                />
              )}

              {activeView === 'joint' && (
                <JointAccountsView
                  accounts={jointAccounts}
                  membersByAccount={jointMembersByAccount}
                  entriesByAccount={jointEntriesByAccount}
                  friends={friends}
                  currency={settings.currency}
                  currentUid={user.uid}
                  userEmailLower={userEmailLower}
                  selfName={selfName}
                  availableMonths={availableMonths}
                  onCreateAccount={handleCreateJointAccount}
                  onUpdateAccount={handleUpdateJointAccount}
                  onDeleteAccount={handleDeleteJointAccount}
                  onAddMember={handleAddJointMember}
                  onRemoveMember={handleRemoveJointMember}
                  onSaveEntry={handleSaveJointEntry}
                  onDeleteEntry={handleDeleteJointEntry}
                  customCategories={customCategories}
                  onAddCategory={handleAddCategory}
                  onRenameCategory={handleRenameCategory}
                  onDeleteCategory={handleDeleteCategory}
                />
              )}

              {activeView === 'friends' && (
                <FriendsView
                  friends={friends}
                  friendBalances={friendBalances}
                  currency={settings.currency}
                  onAddFriend={handleAddFriend}
                  onDeleteFriend={handleDeleteFriend}
                  onSplitWithFriend={(fId) => openAddModal({ friendId: fId })}
                  onSettleUp={openSettle}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Modals */}
      <AddTransactionModal
        open={txModalOpen}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
          setDefaultGroupId(undefined);
          setDefaultFriendId(undefined);
        }}
        onSave={handleSaveTransaction}
        currency={settings.currency}
        selfName={selfName}
        groups={groups}
        groupMembers={groupMembers}
        friends={friends}
        editingTx={editingTx}
        defaultGroupId={defaultGroupId}
        defaultFriendId={defaultFriendId}
        customCategories={customCategories}
        onAddCategory={handleAddCategory}
        onRenameCategory={handleRenameCategory}
        onDeleteCategory={handleDeleteCategory}
      />

      <SettleUpModal
        open={settleModalOpen}
        onClose={() => {
          setSettleModalOpen(false);
          setSettlePrefill(null);
        }}
        onSave={(input) => handleSaveTransaction(input)}
        currency={settings.currency}
        selfName={selfName}
        prefill={settlePrefill}
      />

      {/* Quiet Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg shadow-md"
        >
          {toast}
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
