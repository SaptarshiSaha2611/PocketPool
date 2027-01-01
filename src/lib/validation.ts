import type {
  CurrencyCode,
  ExpenseCategory,
  GroupCategory,
  IncomeCategory,
  PaymentMode,
  SplitEntry,
  TransactionCategory,
} from '../types';

import {
  CATEGORY_NAME_PATTERN,
  DATE_PATTERN,
  ID_PATTERN,
  MAX_AMOUNT,
  MAX_CATEGORY_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_ID_LENGTH,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_SPLITS,
  MAX_TITLE_LENGTH,
} from './constants';

export {
  CATEGORY_NAME_PATTERN,
  DATE_PATTERN,
  ID_PATTERN,
  MAX_AMOUNT,
  MAX_CATEGORY_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_ID_LENGTH,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_SPLITS,
  MAX_TITLE_LENGTH,
};

export const CURRENCIES: Array<{ code: CurrencyCode; label: string; symbol: string }> = [
  { code: 'USD', label: 'US Dollar', symbol: '$' },
  { code: 'EUR', label: 'Euro', symbol: '€' },
  { code: 'GBP', label: 'British Pound', symbol: '£' },
  { code: 'INR', label: 'Indian Rupee', symbol: '₹' },
  { code: 'CAD', label: 'Canadian Dollar', symbol: 'C$' },
  { code: 'AUD', label: 'Australian Dollar', symbol: 'A$' },
  { code: 'JPY', label: 'Japanese Yen', symbol: '¥' },
];

export const PAYMENT_MODE_OPTIONS: Array<{ value: Exclude<PaymentMode, 'none'>; label: string }> = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'credit_card', label: 'Credit Card' },
];

export function formatPaymentModeLabel(
  mode?: PaymentMode,
  creditCardName?: string
): string {
  if (mode === 'cash') return 'Cash';
  if (mode === 'upi') return 'UPI';
  if (mode === 'credit_card') {
    const cleanCard = (creditCardName || '').trim();
    return cleanCard ? `Credit Card · ${cleanCard}` : 'Credit Card';
  }
  return '';
}

export function validateCreditCardName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Please enter a credit card name.';
  if (trimmed.length > MAX_NAME_LENGTH) {
    return `Card name must be ${MAX_NAME_LENGTH} characters or fewer.`;
  }
  if (!CATEGORY_NAME_PATTERN.test(trimmed)) {
    return 'Card name cannot contain < or > characters.';
  }
  return null;
}

export function validateStatementDay(value: string | number | undefined | null): {
  day?: number;
  error: string | null;
} {
  if (value === undefined || value === null || String(value).trim() === '') {
    return { day: undefined, error: null };
  }
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1 || num > 31) {
    return { day: undefined, error: 'Statement date must be a day between 1 and 31.' };
  }
  return { day: num, error: null };
}

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Housing',
  'Groceries',
  'Dining',
  'Transport',
  'Utilities',
  'Entertainment',
  'Travel',
  'Health',
  'Shopping',
  'Subscriptions',
  'Other',
];

export const INCOME_CATEGORIES: IncomeCategory[] = [
  'Salary',
  'Freelance',
  'Investment',
  'Refund',
  'Other',
];

export const ALL_TX_CATEGORIES: TransactionCategory[] = [
  ...EXPENSE_CATEGORIES,
  'Salary',
  'Freelance',
  'Investment',
  'Refund',
  'Settlement',
];

export const GROUP_CATEGORIES: GroupCategory[] = [
  'Trip',
  'Home',
  'Couple',
  'Dining',
  'Event',
  'Other',
];

export const JOINT_DEPOSIT_CATEGORIES: Array<import('../types').JointEntryCategory> = [
  'Salary',
  'Transfer',
  'Freelance',
  'Investment',
  'Refund',
  'Other',
];

export const JOINT_POOL_MEMBER_ID = 'joint_pool';
export const JOINT_POOL_MEMBER_NAME = 'Jointly paid';
export const JOINT_REIMBURSEMENT_CATEGORY = 'Reimbursement' as const;

export function isJointPoolExpense(entry: {
  type: import('../types').JointAccountEntryType;
  memberId?: string;
  memberName?: string;
  memberEmail?: string;
}): boolean {
  if (entry.type !== 'expense') return false;
  if (entry.memberId === JOINT_POOL_MEMBER_ID) return true;
  if (!entry.memberEmail && (entry.memberName || '').trim().toLowerCase() === JOINT_POOL_MEMBER_NAME.toLowerCase()) {
    return true;
  }
  return false;
}

export const JOINT_WITHDRAWAL_CATEGORIES: Array<import('../types').JointEntryCategory> = [
  'Transfer',
  'Reimbursement',
  'Other',
];

export const ALL_JOINT_CATEGORIES: Array<import('../types').JointEntryCategory> = [
  ...EXPENSE_CATEGORIES,
  'Salary',
  'Freelance',
  'Investment',
  'Refund',
  'Transfer',
  'Reimbursement',
];

export const RECURRING_FREQUENCIES: Array<{
  value: import('../types').RecurringFrequency;
  label: string;
  shortLabel: string;
  months: number;
}> = [
  { value: 'daily', label: 'Daily', shortLabel: 'Every day', months: 0 },
  { value: 'weekly', label: 'Weekly', shortLabel: 'Every week', months: 0 },
  { value: 'monthly', label: 'Monthly', shortLabel: 'Every month', months: 1 },
  { value: 'quarterly', label: 'Quarterly', shortLabel: 'Every 3 months', months: 3 },
  { value: 'half_yearly', label: 'Half-yearly', shortLabel: 'Every 6 months', months: 6 },
  { value: 'yearly', label: 'Yearly', shortLabel: 'Every 12 months', months: 12 },
];

export function recurringFrequencyLabel(freq: import('../types').RecurringFrequency): string {
  return RECURRING_FREQUENCIES.find((f) => f.value === freq)?.label ?? 'Monthly';
}

export function recurringFrequencyMonths(freq: import('../types').RecurringFrequency): number {
  return RECURRING_FREQUENCIES.find((f) => f.value === freq)?.months ?? 1;
}

export function recurringMonthlyEquivalent(
  amount: number,
  freq: import('../types').RecurringFrequency
): number {
  if (freq === 'daily') return roundMoney(amount * 30);
  if (freq === 'weekly') return roundMoney((amount * 52) / 12);
  return roundMoney(amount / recurringFrequencyMonths(freq));
}

export function recurringAnnualEquivalent(
  amount: number,
  freq: import('../types').RecurringFrequency
): number {
  if (freq === 'daily') return roundMoney(amount * 365);
  if (freq === 'weekly') return roundMoney(amount * 52);
  return roundMoney((amount * 12) / recurringFrequencyMonths(freq));
}

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function isoWeekdayName(isoDate: string): string {
  const [yRaw, mRaw, dRaw] = isoDate.split('-').map(Number);
  if (!Number.isFinite(yRaw) || !Number.isFinite(mRaw) || !Number.isFinite(dRaw)) return '';
  const dt = new Date(yRaw, mRaw - 1, dRaw);
  return WEEKDAY_NAMES[dt.getDay()] ?? '';
}

/**
 * Advances a YYYY-MM-DD recurring date by 1 day (daily), 7 days (weekly), or 1, 3, 6, or 12 months,
 * preserving the intended billing day (clamped to the target month's last calendar day).
 */
export function advanceRecurringDate(
  isoDate: string,
  freq: import('../types').RecurringFrequency,
  billingDay?: number
): string {
  const [yRaw, mRaw, dRaw] = isoDate.split('-').map(Number);
  const year = Number.isFinite(yRaw) ? yRaw : new Date().getFullYear();
  const monthIndex = Number.isFinite(mRaw) ? mRaw - 1 : new Date().getMonth();
  if (freq === 'daily' || freq === 'weekly') {
    const day = Number.isFinite(dRaw) ? dRaw : new Date().getDate();
    const stepDays = freq === 'weekly' ? 7 : 1;
    const next = new Date(year, monthIndex, day + stepDays);
    return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
  }
  const desiredDay = Math.min(31, Math.max(1, billingDay ?? dRaw ?? 1));
  const step = recurringFrequencyMonths(freq);
  const totalMonths = year * 12 + monthIndex + step;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonthIndex = totalMonths % 12;
  const lastDayOfNextMonth = new Date(nextYear, nextMonthIndex + 1, 0).getDate();
  const clampedDay = Math.min(desiredDay, lastDayOfNextMonth);
  return `${nextYear}-${String(nextMonthIndex + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function clampText(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function makeSafeId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const raw = `${prefix}_${randomPart}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return raw.slice(0, 128);
}

export function validateCategoryName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Please enter a category name.';
  if (trimmed.length > MAX_CATEGORY_LENGTH) {
    return `Category name must be ${MAX_CATEGORY_LENGTH} characters or fewer.`;
  }
  if (!CATEGORY_NAME_PATTERN.test(trimmed)) {
    return 'Category name cannot contain < or > characters.';
  }
  return null;
}

export function makeSafeCategorySlug(category: string): string {
  const cleaned = category
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  if (cleaned.length > 0) return cleaned;
  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return `cat_${hash.toString(36)}`;
}

export function mergeCategories(builtIn: string[], customNames: string[], extra: string[] = []): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of [...builtIn, ...customNames, ...extra]) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

export function splitCategoryPath(category: string): { parent: string; sub: string } {
  const raw = (category || '').trim();
  const idx = raw.indexOf(':');
  if (idx === -1) return { parent: raw || 'Other', sub: '' };
  const parent = raw.slice(0, idx).trim() || 'Other';
  const sub = raw.slice(idx + 1).trim();
  return { parent, sub };
}

export function formatCategoryPath(parent: string, sub?: string): string {
  const p = parent.trim();
  const s = (sub || '').trim();
  if (!s) return p;
  return `${p}:${s}`;
}

const CATEGORY_BADGE_COLORS = [
  '#0D6E5C', // Deep emerald
  '#0284C7', // Sky blue
  '#D97706', // Warm amber
  '#DC2626', // Coral red
  '#475569', // Slate
  '#7C3AED', // Indigo violet
  '#0F766E', // Teal
  '#B45309', // Ochre
  '#9F1239', // Rosewood
  '#1D4ED8', // Cobalt
];

export function getCategoryBadgeColor(categoryOrParent: string): string {
  const { parent } = splitCategoryPath(categoryOrParent);
  const key = parent.toLowerCase();
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_BADGE_COLORS[hash % CATEGORY_BADGE_COLORS.length];
}

export function isValidIdString(id: string): boolean {
  return id.length >= 1 && id.length <= 128 && ID_PATTERN.test(id);
}

export function isValidDateString(dateStr: string): boolean {
  return DATE_PATTERN.test(dateStr);
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function currentMonthKey(): string {
  return todayIsoDate().slice(0, 7);
}

export function validateSplits(totalAmount: number, splits: SplitEntry[]): string | null {
  if (splits.length > MAX_SPLITS) {
    return `A shared expense can include at most ${MAX_SPLITS} people.`;
  }
  const sum = roundMoney(splits.reduce((acc, s) => acc + s.amount, 0));
  if (Math.abs(sum - roundMoney(totalAmount)) > 0.02) {
    return `Split shares (${sum.toFixed(2)}) must equal the total amount (${roundMoney(totalAmount).toFixed(2)}).`;
  }
  for (const s of splits) {
    if (!isValidIdString(s.memberId)) {
      return 'Invalid participant identifier.';
    }
    if (!s.memberName.trim() || s.memberName.length > MAX_NAME_LENGTH) {
      return 'Every participant must have a valid name.';
    }
    if (!Number.isFinite(s.amount) || s.amount < 0 || s.amount > MAX_AMOUNT) {
      return 'Split amounts must be between 0 and 10,000,000.';
    }
  }
  return null;
}

export function distributeEqualSplits(
  totalAmount: number,
  participants: Array<{ memberId: string; memberName: string; isSelf: boolean }>
): SplitEntry[] {
  if (participants.length === 0) return [];
  const totalCents = Math.round(totalAmount * 100);
  const baseCents = Math.floor(totalCents / participants.length);
  let remainder = totalCents - baseCents * participants.length;
  return participants.map((p) => {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder -= 1;
    return {
      memberId: p.memberId,
      memberName: p.memberName,
      isSelf: p.isSelf,
      amount: (baseCents + extra) / 100,
    };
  });
}

export function distributePercentSplits(
  totalAmount: number,
  participants: Array<{ memberId: string; memberName: string; isSelf: boolean; percent: number }>
): SplitEntry[] {
  if (participants.length === 0) return [];
  const totalCents = Math.round(totalAmount * 100);
  let allocated = 0;
  return participants.map((p, idx) => {
    const cents =
      idx === participants.length - 1
        ? Math.max(0, totalCents - allocated)
        : Math.round((totalCents * p.percent) / 100);
    allocated += cents;
    return {
      memberId: p.memberId,
      memberName: p.memberName,
      isSelf: p.isSelf,
      amount: cents / 100,
    };
  });
}
