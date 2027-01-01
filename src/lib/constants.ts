/**
 * Shared application-side limits, validation patterns, and Firestore listener caps.
 * Keep the rule-side limits documented in security_spec.md and enforced in firestore.rules in sync.
 */
export const MAX_AMOUNT = 10_000_000;
export const MAX_INTEREST_RATE = 50;
export const MAX_SPLITS = 12;
export const MAX_MEMBER_EMAILS = 12;
export const MAX_TITLE_LENGTH = 120;
export const MAX_NAME_LENGTH = 80;
export const MAX_NOTES_LENGTH = 500;
export const MAX_DESCRIPTION_LENGTH = 240;
export const MAX_EMAIL_LENGTH = 160;
export const MAX_CATEGORY_LENGTH = 64;
export const MAX_PHOTO_URL_LENGTH = 500;
export const MAX_ID_LENGTH = 128;

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
export const MONTH_KEY_PATTERN = /^[0-9]{4}-[0-9]{2}$/;
export const CATEGORY_NAME_PATTERN = /^[^<>]+$/;

/** Real-time listener document limits. Hits trigger a visible truncation notice in the UI. */
export const QUERY_LIMITS = {
  transactions: 1000,
  budgets: 50,
  groups: 50,
  friends: 100,
  recurringRules: 100,
  recurringDeposits: 100,
  quickPresets: 50,
  categories: 150,
  creditCards: 50,
  creditCardPayments: 500,
  sharedGroups: 50,
  sharedGroupMembers: 50,
  sharedGroupExpenses: 300,
  jointAccounts: 50,
  jointAccountMembers: 50,
  jointAccountEntries: 500,
  jointAccountCategories: 150,
} as const;
