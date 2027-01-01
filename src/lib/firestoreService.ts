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
  deleteTransactionsBatch,
  ensureUserProfile,
  importStatementTransactions,
  saveUserSettings,
  updateTransaction,
  type TransactionInput,
} from './firestore/transactions';

export { deleteBudget, upsertBudget } from './firestore/budgets';

export {
  createCustomCategory,
  deleteCustomCategory,
  getBuiltInTombstoneId,
  hideBuiltInCategory,
  renameBuiltInCategory,
  renameCustomCategory,
  restoreBuiltInCategories,
} from './firestore/categories';

export {
  createCreditCard,
  createCreditCardPayment,
  deleteCreditCard,
  deleteCreditCardPayment,
  updateCreditCard,
  type CreditCardPaymentInput,
} from './firestore/creditCards';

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
  createRecurringDeposit,
  deleteRecurringDeposit,
  updateRecurringDeposit,
  type RecurringDepositInput,
} from './firestore/recurringDeposits';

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
  updateSharedGroup,
} from './firestore/sharedGroups';

export {
  addJointAccountMember,
  createJointAccountEntry,
  createJointAccountWithMembers,
  deleteJointAccount,
  deleteJointAccountEntry,
  linkJointAccountMemberEmail,
  removeJointAccountMember,
  syncJointMemberUidIfNeeded,
  updateJointAccount,
  updateJointAccountEntry,
  type JointAccountEntryInput,
} from './firestore/jointAccounts';

export {
  createJointAccountCategory,
  deleteJointAccountCategory,
  hideBuiltInJointCategory,
  renameBuiltInJointCategory,
  renameJointAccountCategory,
  restoreBuiltInJointCategories,
} from './firestore/jointAccountCategories';

export {
  addGroupMember,
  deleteGroup,
  migrateLegacyGroupToShared,
  removeGroupMember,
  updateGroup,
} from './legacyGroups';

export { loadSampleLedger } from '../data/sampleLedger';
