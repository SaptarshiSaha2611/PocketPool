import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  addGroupMember,
  addJointAccountMember,
  addSharedGroupMember,
  createCreditCard,
  createCreditCardPayment,
  createCustomCategory,
  createFriend,
  createJointAccountCategory,
  createJointAccountEntry,
  createJointAccountWithMembers,
  createQuickPreset,
  createRecurringDeposit,
  createRecurringRule,
  createSharedExpense,
  createSharedGroupWithMembers,
  createTransaction,
  deleteBudget,
  deleteCreditCard,
  deleteCreditCardPayment,
  deleteCustomCategory,
  deleteFriend,
  deleteGroup,
  deleteJointAccountCategory,
  deleteJointAccountEntry,
  deleteQuickPreset,
  deleteRecurringDeposit,
  deleteRecurringRule,
  deleteSharedExpense,
  getBuiltInTombstoneId,
  hideBuiltInCategory,
  hideBuiltInJointCategory,
  linkJointAccountMemberEmail,
  deleteTransaction,
  deleteTransactionsBatch,
  importStatementTransactions,
  loadSampleLedger,
  migrateLegacyGroupToShared,
  postSingleRecurringOccurrence,
  removeGroupMember,
  removeJointAccountMember,
  removeSharedGroupMember,
  renameBuiltInCategory,
  renameBuiltInJointCategory,
  renameCustomCategory,
  renameJointAccountCategory,
  restoreBuiltInCategories,
  restoreBuiltInJointCategories,
  saveUserSettings,
  skipRecurringOccurrence,
  toggleRecurringRule,
  updateCreditCard,
  updateGroup,
  updateJointAccount,
  updateJointAccountEntry,
  updateQuickPreset,
  updateRecurringDeposit,
  updateRecurringRule,
  updateSharedExpense,
  updateSharedGroup,
  updateTransaction,
  upsertBudget,
  type CreditCardPaymentInput,
  type JointAccountEntryInput,
  type QuickPresetInput,
  type RecurringDepositInput,
  type RecurringRuleInput,
  type TransactionInput,
} from '../lib/firestoreService';
import type { StatementImportEntry } from '../data/iciciStatementDec2026';
import { computeBudgetStatuses, formatCurrency } from '../lib/accounting';
import {
  advanceRecurringDate,
  JOINT_POOL_MEMBER_ID,
  JOINT_POOL_MEMBER_NAME,
  recurringFrequencyLabel,
  splitCategoryPath,
  todayIsoDate,
} from '../lib/validation';
import { getUserErrorMessage } from '../lib/errors';
import { isVirtualBuiltInRecord } from '../components/categories/categoryTree';
import type {
  BudgetRecord,
  CreditCardPaymentRecord,
  CreditCardRecord,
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
  RecurringDepositRecord,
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
  jointCategoriesByAccount: Record<string, CustomCategoryRecord[]>;
  editingTx: TransactionRecord | null;
  removeCollaborativeGroup: (groupId: string, memberIds: string[]) => Promise<void>;
  removeJointAccount: (
    accountId: string,
    memberIds: string[],
    entryIds: string[],
    categoryIds?: string[]
  ) => Promise<void>;
  showToast: (
    msg: string,
    tone?: 'default' | 'warning' | 'error',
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
  jointCategoriesByAccount,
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

      const txMonth = input.date.slice(0, 7);
      const notifyBudgetIfExceeded = (verb: string) => {
        if (input.type === 'expense' && budgets.length > 0 && txMonth.length === 7) {
          const parent = splitCategoryPath(input.category).parent.toLowerCase();
          const exact = input.category.toLowerCase();
          const relevantBudgets = budgets.filter((b) => {
            const key = b.category.toLowerCase();
            return key === exact || key === parent;
          });
          if (relevantBudgets.length > 0) {
            const syntheticTx: TransactionRecord = {
              id: editId || '__pending__',
              ownerId: uid,
              ...input,
            };
            const nextList = editId
              ? personalTransactions.map((t) => (t.id === editId ? syntheticTx : t))
              : [...personalTransactions, syntheticTx];
            const over = computeBudgetStatuses(relevantBudgets, nextList, txMonth).find(
              (s) => s.state === 'over_budget'
            );
            if (over) {
              showToast(
                `${verb} — ${over.budget.category} is over budget by ${formatCurrency(Math.abs(over.remaining), settings.currency)} (${Math.round(over.percentUsed)}%)`,
                'warning'
              );
              return true;
            }
          }
        }
        return false;
      };

      if (editId) {
        if (editingTx?.isCollaborative && editingTx.groupId) {
          await deleteSharedExpense(editingTx.groupId, editId);
          await createTransaction(uid, input);
        } else {
          await updateTransaction(uid, editId, input);
        }
        if (!notifyBudgetIfExceeded('Transaction updated')) {
          showToast('Transaction updated');
        }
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
        if (!notifyBudgetIfExceeded('Transaction saved')) {
          showToast(input.type === 'settlement' ? 'Settlement recorded' : 'Transaction saved');
        }
      }
  };

  const handleSaveGroupExpense = async (
    input: TransactionInput,
    targetTx?: TransactionRecord | null
  ) => {
    if (!uid || !user) return;
    const targetGroup = input.groupId ? groups.find((g) => g.id === input.groupId) : undefined;
    const isCollab = Boolean(targetGroup?.isCollaborative);

    if (isCollab) {
      if (targetTx?.isCollaborative) {
        await updateSharedExpense(user, input.groupId, targetTx.id, input);
        showToast('Group expense updated');
      } else {
        if (targetTx && !targetTx.isCollaborative) {
          await deleteTransaction(uid, targetTx.id);
        }
        await createSharedExpense(user, input);
        showToast('Group expense added');
      }
      return;
    }

    if (targetTx) {
      if (targetTx.isCollaborative && targetTx.groupId) {
        await deleteSharedExpense(targetTx.groupId, targetTx.id);
        await createTransaction(uid, input);
      } else {
        await updateTransaction(uid, targetTx.id, input);
      }
      showToast('Group expense updated');
    } else {
      await createTransaction(uid, input);
      showToast('Group expense added');
    }
  };

  const handleDeleteTx = async (tx: TransactionRecord) => {
    if (!uid) return;
    try {
      if (tx.isJointSynced && tx.jointAccountId && tx.sourceJointEntryId) {
        await deleteJointAccountEntry(tx.jointAccountId, tx.sourceJointEntryId);
        showToast('Joint account entry deleted');
      } else if (tx.isCollaborative && tx.groupId) {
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

  const handleDeleteManyTransactions = async (
    txs: TransactionRecord[],
    onProgress?: (deleted: number, total: number) => void
  ): Promise<number> => {
    if (!uid || txs.length === 0) return 0;
    try {
      const personalIds: string[] = [];
      const sharedTxs: TransactionRecord[] = [];
      const jointTxs: TransactionRecord[] = [];
      for (const tx of txs) {
        if (tx.isJointSynced && tx.jointAccountId && tx.sourceJointEntryId) {
          jointTxs.push(tx);
        } else if (tx.isCollaborative && tx.groupId) {
          sharedTxs.push(tx);
        } else {
          personalIds.push(tx.id);
        }
      }

      let removed = 0;
      if (personalIds.length > 0) {
        removed += await deleteTransactionsBatch(uid, personalIds, (done) =>
          onProgress?.(done, txs.length)
        );
      }
      for (const stx of sharedTxs) {
        if (stx.groupId) {
          await deleteSharedExpense(stx.groupId, stx.id);
          removed += 1;
          onProgress?.(removed, txs.length);
        }
      }
      for (const jtx of jointTxs) {
        if (jtx.jointAccountId && jtx.sourceJointEntryId) {
          await deleteJointAccountEntry(jtx.jointAccountId, jtx.sourceJointEntryId);
          removed += 1;
          onProgress?.(removed, txs.length);
        }
      }
      showToast(removed === 1 ? 'Deleted 1 entry' : `Deleted ${removed} entries`);
      return removed;
    } catch (err) {
      reportToastError(err, 'Could not delete selected entries.');
      throw err;
    }
  };

  const handleRemoveStatementEntries = async (
    txIds: string[],
    onProgress?: (deleted: number, total: number) => void
  ): Promise<number> => {
    if (!uid || txIds.length === 0) return 0;
    try {
      const removed = await deleteTransactionsBatch(uid, txIds, onProgress);
      showToast(
        removed === 1
          ? 'Removed 1 imported entry'
          : `Removed ${removed} imported entries`
      );
      return removed;
    } catch (err) {
      reportToastError(err, 'Could not remove imported entries.');
      throw err;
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

  const handleUpdateGroup = async (
    group: GroupRecord,
    input: {
      name?: string;
      category?: GroupCategory;
      description?: string;
      defaultSplit?: 'equal' | 'exact' | 'percentage';
      simplifyDebts?: boolean;
    }
  ) => {
    if (!uid) return;
    try {
      if (group.isCollaborative) {
        await updateSharedGroup(group.id, input);
      } else {
        await updateGroup(uid, group.id, input);
      }
      showToast('Group settings updated');
    } catch (err) {
      reportToastError(err, 'Could not update group settings.');
      throw err;
    }
  };

  const handleLeaveGroup = async (group: GroupRecord, myMember: GroupMemberRecord) => {
    if (!uid) return;
    try {
      const creatorEmail = (group.memberEmails && group.memberEmails[0]) || '';
      if (group.isCollaborative) {
        await removeSharedGroupMember(group.id, myMember, creatorEmail);
        showToast(`You left "${group.name}"`);
      }
    } catch (err) {
      reportToastError(err, 'Could not leave group.');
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
    entryIds: string[],
    categoryIds: string[] = []
  ) => {
    try {
      await removeJointAccount(account.id, memberIds, entryIds, categoryIds);
      showToast(`Joint account "${account.name}" deleted`);
    } catch (err) {
      reportToastError(err, 'Could not delete joint account.');
      throw err;
    }
  };

  const handleAddJointMember = async (accountId: string, name: string, email: string) => {
    try {
      const acc = jointAccounts.find((a) => a.id === accountId);
      const added = await addJointAccountMember(accountId, name, email, acc?.memberEmails || []);
      showToast(
        added.email
          ? `${added.name} (${added.email}) invited with live access`
          : `${added.name} added (no email — add email to share live access)`
      );
    } catch (err) {
      reportToastError(err, 'Could not invite member.');
      throw err;
    }
  };

  const handleLinkJointMemberEmail = async (
    account: JointAccountRecord,
    member: JointAccountMemberRecord,
    email: string
  ) => {
    try {
      const linkedEmail = await linkJointAccountMemberEmail(
        account.id,
        member,
        email,
        account.memberEmails || []
      );
      showToast(`Shared "${account.name}" with ${linkedEmail}`);
    } catch (err) {
      reportToastError(err, 'Could not enable sharing for member.');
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
    const cleanLower = name.trim().toLowerCase();
    const hiddenTombstone = customCategories.find(
      (c) => c.hidden && c.kind === kind && c.name.trim().toLowerCase() === cleanLower
    );
    if (hiddenTombstone) {
      await restoreBuiltInCategories(uid, [hiddenTombstone]);
      showToast(`Restored "${hiddenTombstone.name}" category`);
      return { id: hiddenTombstone.id, ownerId: uid, name: hiddenTombstone.name, kind };
    }
    const created = await createCustomCategory(uid, name, kind);
    showToast(`Added "${created.name}" category`);
    return created;
  };

  const handleRenameCategory = async (category: CustomCategoryRecord, newName: string) => {
    if (!uid) throw new Error('Sign in required.');
    const updated = isVirtualBuiltInRecord(category)
      ? await renameBuiltInCategory(
          uid,
          category.name,
          category.kind,
          newName,
          personalTransactions,
          budgets,
          recurringRules,
          customCategories
        )
      : await renameCustomCategory(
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

  const handleDeleteCategory = async (
    category: CustomCategoryRecord,
    childCategoryIds: string[] = []
  ) => {
    if (!uid) throw new Error('Sign in required.');
    if (isVirtualBuiltInRecord(category)) {
      const tombstoneId = getBuiltInTombstoneId(category.kind, category.name);
      const existingTombstone = customCategories.find((c) => c.id === tombstoneId);
      await hideBuiltInCategory(
        uid,
        category.name,
        category.kind,
        existingTombstone,
        childCategoryIds
      );
    } else {
      await deleteCustomCategory(uid, category.id, childCategoryIds);
    }
    showToast(`Removed "${category.name}" category`);
  };

  const handleAddJointCategory = async (
    accountId: string,
    name: string,
    kind: CustomCategoryKind
  ) => {
    if (!uid) throw new Error('Sign in required.');
    const accountCategories = jointCategoriesByAccount[accountId] || [];
    const cleanLower = name.trim().toLowerCase();
    const hiddenTombstone = accountCategories.find(
      (c) => c.hidden && c.kind === kind && c.name.trim().toLowerCase() === cleanLower
    );
    if (hiddenTombstone) {
      await restoreBuiltInJointCategories(accountId, [hiddenTombstone]);
      showToast(`Restored "${hiddenTombstone.name}" for this joint account`);
      return { id: hiddenTombstone.id, ownerId: accountId, name: hiddenTombstone.name, kind };
    }
    const created = await createJointAccountCategory(accountId, name, kind);
    showToast(`Added shared category "${created.name}"`);
    return created;
  };

  const handleRenameJointCategory = async (
    accountId: string,
    category: CustomCategoryRecord,
    newName: string
  ) => {
    if (!uid) throw new Error('Sign in required.');
    const accountCategories = jointCategoriesByAccount[accountId] || [];
    const accountEntries = jointEntriesByAccount[accountId] || [];
    const updated = isVirtualBuiltInRecord(category)
      ? await renameBuiltInJointCategory(
          accountId,
          category.name,
          category.kind,
          newName,
          accountEntries,
          accountCategories
        )
      : await renameJointAccountCategory(
          accountId,
          category,
          newName,
          accountEntries,
          accountCategories
        );
    showToast(`Renamed shared category to "${updated}"`);
    return updated;
  };

  const handleDeleteJointCategory = async (
    accountId: string,
    category: CustomCategoryRecord,
    childCategoryIds: string[] = []
  ) => {
    if (!uid) throw new Error('Sign in required.');
    const accountCategories = jointCategoriesByAccount[accountId] || [];
    const resolvedChildIds =
      childCategoryIds.length > 0
        ? childCategoryIds
        : !category.name.includes(':')
          ? accountCategories
              .filter(
                (c) =>
                  !c.hidden &&
                  c.kind === category.kind &&
                  c.name.toLowerCase().startsWith(`${category.name.trim().toLowerCase()}:`)
              )
              .map((c) => c.id)
          : [];
    if (isVirtualBuiltInRecord(category)) {
      const tombstoneId = getBuiltInTombstoneId(category.kind, category.name);
      const existingTombstone = accountCategories.find((c) => c.id === tombstoneId);
      await hideBuiltInJointCategory(
        accountId,
        category.name,
        category.kind,
        existingTombstone,
        resolvedChildIds
      );
    } else {
      await deleteJointAccountCategory(accountId, category.id, resolvedChildIds);
    }
    showToast(`Removed shared category "${category.name}"`);
  };

  const handleRestoreBuiltInCategories = async (kind: CustomCategoryKind) => {
    if (!uid) throw new Error('Sign in required.');
    const tombstones = customCategories.filter((c) => c.hidden && c.kind === kind);
    if (tombstones.length === 0) return;
    await restoreBuiltInCategories(uid, tombstones);
    showToast(
      tombstones.length === 1
        ? `Restored 1 default ${kind} category`
        : `Restored ${tombstones.length} default ${kind} categories`
    );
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
        const isDeposit = preset.type === 'income';
        const entryId = await createJointAccountEntry(user, {
          accountId: account.id,
          accountName: account.name,
          type: isDeposit ? 'deposit' : 'expense',
          title: preset.title,
          amount: preset.amount,
          category: preset.category,
          date: today,
          notes: preset.notes,
          memberId: isDeposit ? user.uid : JOINT_POOL_MEMBER_ID,
          memberName: isDeposit ? selfName : JOINT_POOL_MEMBER_NAME,
          memberEmail: isDeposit ? userEmailLower : '',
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

  const handleImportStatement = async (
    entries: StatementImportEntry[],
    onProgress: (written: number, total: number) => void
  ) => {
    if (!uid) throw new Error('Please sign in first.');
    const existingIds = new Set(personalTransactions.map((t) => t.id));
    const result = await importStatementTransactions(uid, selfName, entries, existingIds, onProgress);
    if (result.imported > 0) {
      showToast(
        result.skipped > 0
          ? `Imported ${result.imported} entries (${result.skipped} already existed)`
          : `Imported ${result.imported} statement entries`
      );
    } else {
      showToast('All selected entries were already imported');
    }
    return result;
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

  const handleAddCreditCard = async (
    name: string,
    statementDay?: number
  ): Promise<CreditCardRecord> => {
    if (!uid) throw new Error('Please sign in first.');
    try {
      const created = await createCreditCard(uid, name, statementDay);
      showToast(`Added card "${created.name}"`);
      return created;
    } catch (err) {
      reportToastError(err, 'Could not add credit card.');
      throw err;
    }
  };

  const handleUpdateCreditCard = async (
    cardId: string,
    updates: { name: string; statementDay?: number }
  ): Promise<void> => {
    if (!uid) throw new Error('Please sign in first.');
    try {
      await updateCreditCard(uid, cardId, updates);
      showToast(`Updated "${updates.name}"`);
    } catch (err) {
      reportToastError(err, 'Could not update credit card.');
      throw err;
    }
  };

  const handleDeleteCreditCard = async (card: CreditCardRecord): Promise<void> => {
    if (!uid) return;
    try {
      await deleteCreditCard(uid, card.id);
      showToast(`Removed card "${card.name}"`);
    } catch (err) {
      reportToastError(err, 'Could not remove credit card.');
      throw err;
    }
  };

  const handleRecordCardPayment = async (
    input: CreditCardPaymentInput
  ): Promise<CreditCardPaymentRecord> => {
    if (!uid) throw new Error('Please sign in first.');
    try {
      const created = await createCreditCardPayment(uid, input);
      showToast(`Recorded ${formatCurrency(created.amount, settings.currency)} payment for ${created.cardName}`);
      return created;
    } catch (err) {
      reportToastError(err, 'Could not record card payment.');
      throw err;
    }
  };

  const handleDeleteCardPayment = async (payment: CreditCardPaymentRecord): Promise<void> => {
    if (!uid) return;
    try {
      await deleteCreditCardPayment(uid, payment.id);
      showToast(`Removed ${formatCurrency(payment.amount, settings.currency)} payment`);
    } catch (err) {
      reportToastError(err, 'Could not remove card payment.');
      throw err;
    }
  };

  const handleSaveRecurringDeposit = async (
    input: RecurringDepositInput,
    editId?: string,
    options?: { silent?: boolean }
  ): Promise<void> => {
    if (!uid) throw new Error('Please sign in first.');
    const label =
      input.depositType === 'fd'
        ? 'FD'
        : input.depositType === 'sip'
          ? 'SIP'
          : input.depositType === 'stock'
            ? 'share holding'
            : 'RD';
    try {
      if (editId) {
        await updateRecurringDeposit(uid, editId, input);
        if (!options?.silent) showToast(`Updated ${label} "${input.name}"`);
      } else {
        await createRecurringDeposit(uid, input);
        if (!options?.silent) showToast(`Saved ${label} "${input.name}"`);
      }
    } catch (err) {
      if (!options?.silent) reportToastError(err, `Could not save ${label}.`);
      throw err;
    }
  };

  const handleDeleteRecurringDeposit = async (rd: RecurringDepositRecord): Promise<void> => {
    if (!uid) return;
    const label =
      rd.depositType === 'fd'
        ? 'FD'
        : rd.depositType === 'sip'
          ? 'SIP'
          : rd.depositType === 'stock'
            ? 'share holding'
            : 'RD';
    try {
      await deleteRecurringDeposit(uid, rd.id);
      showToast(`Removed ${label} "${rd.name}"`);
    } catch (err) {
      reportToastError(err, `Could not remove ${label}.`);
      throw err;
    }
  };

  return {
    busyRecurringRuleId,
    approvingAllRecurring,
    busyPresetId,
    loadingSample,
    handleSaveTransaction,
    handleSaveGroupExpense,
    handleDeleteTx,
    handleDeleteManyTransactions,
    handleRemoveStatementEntries,
    handleChangeCurrency,
    handleUpdateIncomeGoal,
    handleSaveBudget,
    handleDeleteBudget,
    handleCreateGroup,
    handleUpdateGroup,
    handleLeaveGroup,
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
    handleLinkJointMemberEmail,
    handleRemoveJointMember,
    handleSaveJointEntry,
    handleDeleteJointEntry,
    handleAddCategory,
    handleRenameCategory,
    handleDeleteCategory,
    handleAddJointCategory,
    handleRenameJointCategory,
    handleDeleteJointCategory,
    handleRestoreBuiltInCategories,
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
    handleImportStatement,
    handleLoadSample,
    handleAddCreditCard,
    handleUpdateCreditCard,
    handleDeleteCreditCard,
    handleRecordCardPayment,
    handleDeleteCardPayment,
    handleSaveRecurringDeposit,
    handleDeleteRecurringDeposit,
  };
}
