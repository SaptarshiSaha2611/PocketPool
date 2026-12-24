/**
 * Barrel re-exporting modular Firestore data services for backwards compatibility.
 * Prefer importing directly from src/lib/firestore/*, src/lib/legacyGroups, or src/data/sampleLedger.
 */
export {
  buildTransactionPayload,
  createFriend,
  createTransaction,
  deleteFriend,
  deleteTransaction,
  ensureUserProfile,
  saveUserSettings,
  updateTransaction,
  type TransactionInput,
} from './firestore/transactions';

export { deleteBudget, upsertBudget } from './firestore/budgets';

export {
  createCustomCategory,
  deleteCustomCategory,
  renameCustomCategory,
} from './firestore/categories';

export {
  createRecurringRule,
  deleteRecurringRule,
  postSingleRecurringOccurrence,
  skipRecurringOccurrence,
  toggleRecurringRule,
  updateRecurringRule,
  type RecurringRuleInput,
} from './firestore/recurring';

export {
  createQuickPreset,
  deleteQuickPreset,
  updateQuickPreset,
  type QuickPresetInput,
} from './firestore/quickPresets';

export {
  addSharedGroupMember,
  createSharedExpense,
  createSharedGroupWithMembers,
  deleteSharedExpense,
  deleteSharedGroup,
  normalizeEmail,
  removeSharedGroupMember,
  syncMemberUidIfNeeded,
  updateSharedExpense,
} from './firestore/sharedGroups';

export {
  addJointAccountMember,
  createJointAccountEntry,
  createJointAccountWithMembers,
  deleteJointAccount,
  deleteJointAccountEntry,
  removeJointAccountMember,
  syncJointMemberUidIfNeeded,
  updateJointAccount,
  updateJointAccountEntry,
  type JointAccountEntryInput,
} from './firestore/jointAccounts';

export {
  addGroupMember,
  deleteGroup,
  migrateLegacyGroupToShared,
  removeGroupMember,
} from './legacyGroups';

export { loadSampleLedger } from '../data/sampleLedger';
