import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  addGroupMember,
  addJointAccountMember,
  addSharedGroupMember,
  createCustomCategory,
  createFriend,
  createJointAccountEntry,
  createJointAccountWithMembers,
  createQuickPreset,
  createRecurringRule,
  createSharedExpense,
  createSharedGroupWithMembers,
  createTransaction,
  deleteBudget,
  deleteCustomCategory,
  deleteFriend,
  deleteGroup,
  deleteJointAccountEntry,
  deleteQuickPreset,
  deleteRecurringRule,
  deleteSharedExpense,
  deleteTransaction,
  loadSampleLedger,
  migrateLegacyGroupToShared,
  postSingleRecurringOccurrence,
  removeGroupMember,
  removeJointAccountMember,
  removeSharedGroupMember,
  renameCustomCategory,
  saveUserSettings,
  skipRecurringOccurrence,
  toggleRecurringRule,
  updateJointAccount,
  updateJointAccountEntry,
  updateQuickPreset,
  updateRecurringRule,
  updateSharedExpense,
  updateTransaction,
  upsertBudget,
  type JointAccountEntryInput,
  type QuickPresetInput,
  type RecurringRuleInput,
  type TransactionInput,
} from '../lib/firestoreService';
import { formatCurrency } from '../lib/accounting';
import {
  advanceRecurringDate,
  recurringFrequencyLabel,
  todayIsoDate,
} from '../lib/validation';
import { getUserErrorMessage } from '../lib/errors';
import type {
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
  QuickPresetRecord,
  RecurringFrequency,
  RecurringRuleRecord,
  TransactionRecord,
  UserSettings,
} from '../types';

export interface UseLedgerActionsOptions {
  user: User | null;
  uid: string | null;
  userEmailLower: string;
  selfName: string;
  settings: UserSettings;
  setSettings: React.Dispatch<React.SetStateAction<UserSettings>>;
  groups: GroupRecord[];
  legacyGroupMembers: Record<string, GroupMemberRecord[]>;
  personalTransactions: TransactionRecord[];
  budgets: BudgetRecord[];
  customCategories: CustomCategoryRecord[];
  recurringRules: RecurringRuleRecord[];
  pendingRecurringRules: RecurringRuleRecord[];
  jointAccounts: JointAccountRecord[];
  jointEntriesByAccount: Record<string, JointAccountEntryRecord[]>;
  editingTx: TransactionRecord | null;
  removeCollaborativeGroup: (groupId: string, memberIds: string[]) => Promise<void>;
  removeJointAccount: (accountId: string, memberIds: string[], entryIds: string[]) => Promise<void>;
  showToast: (
    msg: string,
    tone?: 'default' | 'error',
    onUndo?: () => Promise<void>
  ) => void;
}

export function useLedgerActions({
  user,
  uid,
  userEmailLower,
  selfName,
  settings,
  setSettings,
  groups,
  legacyGroupMembers,
  personalTransactions,
  budgets,
  customCategories,
  recurringRules,
  pendingRecurringRules,
  jointAccounts,
  jointEntriesByAccount,
  editingTx,
  removeCollaborativeGroup,
  removeJointAccount,
  showToast,
}: UseLedgerActionsOptions) {
  const [busyRecurringRuleId, setBusyRecurringRuleId] = useState<string | null>(null);
  const [approvingAllRecurring, setApprovingAllRecurring] = useState(false);
  const [busyPresetId, setBusyPresetId] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const reportToastError = (err: unknown, fallback?: string) => {
    showToast(getUserErrorMessage(err, fallback), 'error');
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
    try {
      if (tx.isCollaborative && tx.groupId) {
        await deleteSharedExpense(tx.groupId, tx.id);
        showToast('Shared entry deleted');
      } else {
        await deleteTransaction(uid, tx.id);
        showToast('Entry deleted');
      }
    } catch (err) {
      reportToastError(err, 'Could not delete entry.');
    }
  };

  const handleChangeCurrency = async (currency: CurrencyCode) => {
    if (!uid) return;
    const previous = settings.currency;
    setSettings((prev) => ({ ...prev, currency }));
    try {
      await saveUserSettings(uid, {
        currency,
        monthlyIncomeGoal: settings.monthlyIncomeGoal,
      });
      showToast(`Currency set to ${currency}`);
    } catch (err) {
      setSettings((prev) => ({ ...prev, currency: previous }));
      reportToastError(err, 'Could not update currency.');
    }
  };

  const handleUpdateIncomeGoal = async (goal: number) => {
    if (!uid) return;
    try {
      await saveUserSettings(uid, {
        currency: settings.currency,
        monthlyIncomeGoal: goal,
      });
      showToast('Income target updated');
    } catch (err) {
      reportToastError(err, 'Could not update income target.');
    }
  };

  const handleSaveBudget = async (
    category: ExpenseCategory,
    monthlyLimit: number,
    existing?: BudgetRecord
  ) => {
    if (!uid) return;
    try {
      await upsertBudget(uid, category, monthlyLimit, existing);
      showToast(`${category} budget saved`);
    } catch (err) {
      reportToastError(err, 'Could not save budget.');
      throw err;
    }
  };

  const handleDeleteBudget = async (budget: BudgetRecord) => {
    if (!uid) return;
    try {
      await deleteBudget(uid, budget.id);
      showToast(`${budget.category} budget removed`);
    } catch (err) {
      reportToastError(err, 'Could not remove budget.');
    }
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
    try {
      const id = await createSharedGroupWithMembers(user, input);
      showToast(`Shared group "${input.name}" created`);
      return id;
    } catch (err) {
      reportToastError(err, 'Could not create group.');
      throw err;
    }
  };

  const handleDeleteGroup = async (group: GroupRecord, memberIds: string[]) => {
    if (!uid) return;
    try {
      if (group.isCollaborative) {
        await removeCollaborativeGroup(group.id, memberIds);
      } else {
        await deleteGroup(uid, group.id, memberIds);
      }
      showToast(`Group "${group.name}" deleted`);
    } catch (err) {
      reportToastError(err, 'Could not delete group.');
      throw err;
    }
  };

  const handleAddMember = async (groupId: string, name: string, email: string) => {
    if (!uid) return;
    try {
      const grp = groups.find((g) => g.id === groupId);
      if (grp?.isCollaborative) {
        await addSharedGroupMember(groupId, name, email, grp.memberEmails || []);
        showToast(`${name} invited to shared group`);
      } else {
        await addGroupMember(uid, groupId, name, email);
        showToast(`${name} added to group`);
      }
    } catch (err) {
      reportToastError(err, 'Could not add member.');
      throw err;
    }
  };

  const handleRemoveMember = async (group: GroupRecord, member: GroupMemberRecord) => {
    if (!uid) return;
    try {
      if (group.isCollaborative) {
        const creatorEmail = (group.memberEmails && group.memberEmails[0]) || userEmailLower;
        await removeSharedGroupMember(group.id, member, creatorEmail);
      } else {
        await removeGroupMember(uid, group.id, member.id);
      }
      showToast(`${member.name} removed`);
    } catch (err) {
      reportToastError(err, 'Could not remove member.');
    }
  };

  const handleMigrateGroup = async (group: GroupRecord): Promise<string> => {
    if (!user) return group.id;
    try {
      const mems = legacyGroupMembers[group.id] || [];
      const txs = personalTransactions.filter((t) => t.groupId === group.id);
      const newId = await migrateLegacyGroupToShared(user, group, mems, txs);
      showToast(`"${group.name}" upgraded to live email sharing`);
      return newId;
    } catch (err) {
      reportToastError(err, 'Could not upgrade group.');
      throw err;
    }
  };

  const handleAddFriend = async (name: string, email: string) => {
    if (!uid) return;
    try {
      await createFriend(uid, name, email);
      showToast(`${name} added`);
    } catch (err) {
      reportToastError(err, 'Could not add friend.');
      throw err;
    }
  };

  const handleDeleteFriend = async (friend: FriendRecord) => {
    if (!uid) return;
    try {
      await deleteFriend(uid, friend.id);
      showToast(`${friend.name} removed`);
    } catch (err) {
      reportToastError(err, 'Could not remove friend.');
    }
  };

  const handleCreateJointAccount = async (input: {
    name: string;
    institution: string;
    description: string;
    openingBalance: number;
    members: Array<{ name: string; email: string }>;
  }) => {
    if (!user) return '';
    try {
      const id = await createJointAccountWithMembers(user, input);
      showToast(`Joint account "${input.name}" created`);
      return id;
    } catch (err) {
      reportToastError(err, 'Could not create joint account.');
      throw err;
    }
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
    try {
      await updateJointAccount(accountId, input);
      showToast('Joint account updated');
    } catch (err) {
      reportToastError(err, 'Could not update joint account.');
      throw err;
    }
  };

  const handleDeleteJointAccount = async (
    account: JointAccountRecord,
    memberIds: string[],
    entryIds: string[]
  ) => {
    try {
      await removeJointAccount(account.id, memberIds, entryIds);
      showToast(`Joint account "${account.name}" deleted`);
    } catch (err) {
      reportToastError(err, 'Could not delete joint account.');
      throw err;
    }
  };

  const handleAddJointMember = async (accountId: string, name: string, email: string) => {
    try {
      const acc = jointAccounts.find((a) => a.id === accountId);
      await addJointAccountMember(accountId, name, email, acc?.memberEmails || []);
      showToast(`${name} invited to joint account`);
    } catch (err) {
      reportToastError(err, 'Could not invite member.');
      throw err;
    }
  };

  const handleRemoveJointMember = async (
    account: JointAccountRecord,
    member: JointAccountMemberRecord
  ) => {
    try {
      const creatorEmail = (account.memberEmails && account.memberEmails[0]) || userEmailLower;
      await removeJointAccountMember(account.id, member, creatorEmail);
      showToast(`${member.name} removed`);
    } catch (err) {
      reportToastError(err, 'Could not remove member.');
    }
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
      return;
    }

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
      return;
    }
    showToast(
      input.type === 'deposit'
        ? 'Deposit added to joint account'
        : input.type === 'withdrawal'
          ? 'Withdrawal recorded'
          : 'Joint spending logged'
    );
  };

  const handleDeleteJointEntry = async (accountId: string, entryId: string) => {
    try {
      await deleteJointAccountEntry(accountId, entryId);
      showToast('Entry deleted');
    } catch (err) {
      reportToastError(err, 'Could not delete entry.');
    }
  };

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

  const collectExistingIds = () => {
    const existingTxIds = new Set(personalTransactions.map((t) => t.id));
    const existingJointIds = new Set<string>();
    for (const list of Object.values(jointEntriesByAccount)) {
      for (const e of list) existingJointIds.add(e.id);
    }
    return { existingTxIds, existingJointIds };
  };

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
      const { existingTxIds, existingJointIds } = collectExistingIds();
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
    try {
      await toggleRecurringRule(uid, rule.id, enabled);
      showToast(
        enabled ? `Approval reminders turned on for "${rule.title}"` : `Paused "${rule.title}"`
      );
    } catch (err) {
      reportToastError(err, 'Could not update recurring rule.');
    }
  };

  const handlePostRecurringNow = async (rule: RecurringRuleRecord) => {
    if (!user) return;
    setBusyRecurringRuleId(rule.id);
    try {
      const { existingTxIds, existingJointIds } = collectExistingIds();
      const postDate = rule.nextDueDate <= todayIsoDate() ? rule.nextDueDate : todayIsoDate();
      await postSingleRecurringOccurrence(
        user,
        selfName,
        rule,
        postDate,
        existingTxIds,
        existingJointIds
      );
      showToast(`Approved and added "${rule.title}"`);
    } catch (err) {
      reportToastError(err, 'Could not approve recurring entry.');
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
    } catch (err) {
      reportToastError(err, 'Could not skip recurring entry.');
    } finally {
      setBusyRecurringRuleId(null);
    }
  };

  const handleApproveAllRecurringRules = async () => {
    if (!user || pendingRecurringRules.length === 0) return;
    setApprovingAllRecurring(true);
    try {
      const { existingTxIds, existingJointIds } = collectExistingIds();
      let approvedCount = 0;
      for (const rule of pendingRecurringRules) {
        const postDate = rule.nextDueDate <= todayIsoDate() ? rule.nextDueDate : todayIsoDate();
        await postSingleRecurringOccurrence(
          user,
          selfName,
          rule,
          postDate,
          existingTxIds,
          existingJointIds
        );
        approvedCount += 1;
      }
      showToast(
        approvedCount === 1
          ? 'Approved and added 1 recurring entry'
          : `Approved and added ${approvedCount} recurring entries`
      );
    } catch (err) {
      reportToastError(err, 'Could not approve recurring entries.');
    } finally {
      setApprovingAllRecurring(false);
    }
  };

  const handleDeleteRecurringRule = async (rule: RecurringRuleRecord) => {
    if (!uid) return;
    try {
      await deleteRecurringRule(uid, rule.id);
      showToast(`Removed "${rule.title}"`);
    } catch (err) {
      reportToastError(err, 'Could not remove recurring rule.');
    }
  };

  const handleCreateQuickPreset = async (input: QuickPresetInput) => {
    if (!uid) return;
    await createQuickPreset(uid, input);
    showToast(`Quick button "${input.title}" saved`);
  };

  const handleUpdateQuickPreset = async (presetId: string, input: QuickPresetInput) => {
    if (!uid) return;
    await updateQuickPreset(uid, presetId, input);
    showToast(`Updated "${input.title}"`);
  };

  const handleDeleteQuickPreset = async (preset: QuickPresetRecord) => {
    if (!uid) return;
    try {
      await deleteQuickPreset(uid, preset.id);
      showToast(`Removed "${preset.title}"`);
    } catch (err) {
      reportToastError(err, 'Could not remove quick button.');
      throw err;
    }
  };

  const handleRunQuickPreset = async (preset: QuickPresetRecord) => {
    if (!uid || !user) return;
    const today = todayIsoDate();
    const formatted = formatCurrency(preset.amount, settings.currency);

    setBusyPresetId(preset.id);
    try {
      if (preset.targetType === 'joint' && preset.targetAccountId) {
        const account = jointAccounts.find((a) => a.id === preset.targetAccountId);
        if (!account) {
          showToast(
            `Joint account "${preset.targetAccountName || 'selected account'}" is no longer available. Edit this button to pick another.`,
            'error'
          );
          return;
        }
        const entryId = await createJointAccountEntry(user, {
          accountId: account.id,
          accountName: account.name,
          type: preset.type === 'income' ? 'deposit' : 'expense',
          title: preset.title,
          amount: preset.amount,
          category: preset.category,
          date: today,
          notes: preset.notes,
          memberId: user.uid,
          memberName: selfName,
          memberEmail: userEmailLower,
        });
        showToast(
          `Added ${preset.title} (${formatted}) to ${account.name}`,
          'default',
          async () => {
            await deleteJointAccountEntry(account.id, entryId);
            showToast(`Undid ${preset.title}`);
          }
        );
        return;
      }

      const txId = await createTransaction(uid, {
        type: preset.type,
        title: preset.title,
        amount: preset.amount,
        personalShare: preset.type === 'expense' ? preset.amount : 0,
        category: preset.category,
        date: today,
        notes: preset.notes,
        isShared: false,
        groupId: '',
        groupName: '',
        paidByMemberId: 'self',
        paidByMemberName: selfName,
        paidByMemberEmail: '',
        splitMethod: 'none',
        splits: [],
        settlementCounterpartyId: '',
        settlementCounterpartyName: '',
        settlementCounterpartyEmail: '',
        settlementDirection: 'none',
      });
      showToast(
        `Added ${preset.title} (${formatted})`,
        'default',
        async () => {
          await deleteTransaction(uid, txId);
          showToast(`Undid ${preset.title}`);
        }
      );
    } catch (err) {
      reportToastError(err, `Could not save "${preset.title}".`);
    } finally {
      setBusyPresetId(null);
    }
  };

  const handleLoadSample = async () => {
    if (!user) return;
    setLoadingSample(true);
    try {
      await loadSampleLedger(user);
      showToast('Sample ledger loaded');
    } catch (err) {
      reportToastError(err, 'Could not load sample ledger.');
    } finally {
      setLoadingSample(false);
    }
  };

  return {
    busyRecurringRuleId,
    approvingAllRecurring,
    busyPresetId,
    loadingSample,
    handleSaveTransaction,
    handleDeleteTx,
    handleChangeCurrency,
    handleUpdateIncomeGoal,
    handleSaveBudget,
    handleDeleteBudget,
    handleCreateGroup,
    handleDeleteGroup,
    handleAddMember,
    handleRemoveMember,
    handleMigrateGroup,
    handleAddFriend,
    handleDeleteFriend,
    handleCreateJointAccount,
    handleUpdateJointAccount,
    handleDeleteJointAccount,
    handleAddJointMember,
    handleRemoveJointMember,
    handleSaveJointEntry,
    handleDeleteJointEntry,
    handleAddCategory,
    handleRenameCategory,
    handleDeleteCategory,
    handleCreateRecurringRule,
    handleUpdateRecurringRule,
    handleToggleRecurringRule,
    handlePostRecurringNow,
    handleDenyRecurringRule,
    handleApproveAllRecurringRules,
    handleDeleteRecurringRule,
    handleCreateQuickPreset,
    handleUpdateQuickPreset,
    handleDeleteQuickPreset,
    handleRunQuickPreset,
    handleLoadSample,
  };
}
