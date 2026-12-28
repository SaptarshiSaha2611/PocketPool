import type {
  CreditCardCycleSummary,
  CreditCardPaymentRecord,
  CreditCardRecord,
  CreditCardStatementStatus,
  TransactionRecord,
} from '../types';
import { currentMonthKey, roundMoney } from './validation';

const EPS = 0.005;

function parseYearMonth(cycleKey: string): { year: number; month: number } {
  const [yRaw, mRaw] = cycleKey.split('-').map(Number);
  const year = Number.isFinite(yRaw) && yRaw >= 1970 && yRaw <= 2100 ? yRaw : new Date().getFullYear();
  const month = Number.isFinite(mRaw) && mRaw >= 1 && mRaw <= 12 ? mRaw : new Date().getMonth() + 1;
  return { year, month };
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0).getDate();
}

function formatIso(year: number, month1Based: number, day: number): string {
  return `${year}-${String(month1Based).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function shiftCycleKey(cycleKey: string, deltaMonths: number): string {
  const { year, month } = parseYearMonth(cycleKey);
  const total = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12 + 12) % 12 + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}`;
}

function normalizeStatementDay(statementDay?: number): number | undefined {
  if (typeof statementDay !== 'number' || !Number.isFinite(statementDay)) return undefined;
  const rounded = Math.trunc(statementDay);
  if (rounded < 1 || rounded > 31) return undefined;
  return rounded;
}

export function getCycleEndDate(cycleKey: string, statementDay?: number): string {
  const { year, month } = parseYearMonth(cycleKey);
  const maxDay = daysInMonth(year, month);
  const validDay = normalizeStatementDay(statementDay);
  const clamped = validDay ? Math.min(validDay, maxDay) : maxDay;
  return formatIso(year, month, clamped);
}

export function getStatementCycleKey(isoDate: string, statementDay?: number): string {
  const clean = (isoDate || '').slice(0, 10);
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(clean)) {
    return currentMonthKey();
  }
  const [year, month, day] = clean.split('-').map(Number);
  const cycleKey = `${year}-${String(month).padStart(2, '0')}`;
  const validDay = normalizeStatementDay(statementDay);
  if (!validDay) {
    return cycleKey;
  }
  const endDay = Math.min(validDay, daysInMonth(year, month));
  return day <= endDay ? cycleKey : shiftCycleKey(cycleKey, 1);
}

function formatShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatCycleLabel(cycleKey: string): string {
  const { year, month } = parseYearMonth(cycleKey);
  const dt = new Date(year, month - 1, 1);
  return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function getStatementCycleRange(
  cycleKey: string,
  statementDay?: number
): { startDate: string; endDate: string; label: string } {
  const { year, month } = parseYearMonth(cycleKey);
  const maxDay = daysInMonth(year, month);
  const validDay = normalizeStatementDay(statementDay);
  if (!validDay) {
    const startDate = formatIso(year, month, 1);
    const endDate = formatIso(year, month, maxDay);
    return {
      startDate,
      endDate,
      label: `${formatShortDate(startDate)} – ${formatShortDate(endDate)}`,
    };
  }

  const endDate = formatIso(year, month, Math.min(validDay, maxDay));
  const prevCycleKey = shiftCycleKey(cycleKey, -1);
  const prevEnd = getCycleEndDate(prevCycleKey, validDay);
  const [py, pm, pd] = prevEnd.split('-').map(Number);
  const startDt = new Date(py, pm - 1, pd + 1);
  const startDate = formatIso(startDt.getFullYear(), startDt.getMonth() + 1, startDt.getDate());

  return {
    startDate,
    endDate,
    label: `${formatShortDate(startDate)} – ${formatShortDate(endDate)}`,
  };
}

export function doesTransactionMatchCard(tx: TransactionRecord, card: CreditCardRecord): boolean {
  if (tx.type !== 'expense' || tx.paymentMode !== 'credit_card') return false;
  if (tx.creditCardId && tx.creditCardId === card.id) return true;
  if (!tx.creditCardId && tx.creditCardName) {
    return tx.creditCardName.trim().toLowerCase() === card.name.trim().toLowerCase();
  }
  return false;
}

function resolveStatus(
  openingBalance: number,
  purchasesTotal: number,
  paymentsTotal: number,
  closingBalance: number
): CreditCardStatementStatus {
  if (closingBalance < -EPS) return 'advance';
  if (closingBalance > EPS && paymentsTotal > EPS) return 'partial';
  if (closingBalance > EPS) return 'unpaid';
  if (purchasesTotal > EPS || openingBalance > EPS || paymentsTotal > EPS) return 'paid';
  return 'no_due';
}

export function computeCardStatementMap(
  card: CreditCardRecord,
  transactions: TransactionRecord[],
  payments: CreditCardPaymentRecord[],
  ensureCycleKeys: string[] = []
): Record<string, CreditCardCycleSummary> {
  const purchasesByCycle = new Map<string, TransactionRecord[]>();
  const paymentsByCycle = new Map<string, CreditCardPaymentRecord[]>();
  const cycleSet = new Set<string>(ensureCycleKeys);

  for (const tx of transactions) {
    if (!doesTransactionMatchCard(tx, card)) continue;
    const ck = getStatementCycleKey(tx.date, card.statementDay);
    cycleSet.add(ck);
    const list = purchasesByCycle.get(ck) ?? [];
    list.push(tx);
    purchasesByCycle.set(ck, list);
  }

  for (const p of payments) {
    if (p.cardId !== card.id) continue;
    cycleSet.add(p.cycleKey);
    const list = paymentsByCycle.get(p.cycleKey) ?? [];
    list.push(p);
    paymentsByCycle.set(p.cycleKey, list);
  }

  const orderedCycles = Array.from(cycleSet).sort();
  const result: Record<string, CreditCardCycleSummary> = {};
  let runningClosing = 0;

  for (const cycleKey of orderedCycles) {
    const purchases = (purchasesByCycle.get(cycleKey) ?? []).slice().sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.title.localeCompare(b.title);
    });
    const cyclePayments = (paymentsByCycle.get(cycleKey) ?? []).slice().sort((a, b) => {
      if (a.paidDate !== b.paidDate) return a.paidDate < b.paidDate ? 1 : -1;
      return b.amount - a.amount;
    });

    const openingBalance = roundMoney(runningClosing);
    const purchasesTotal = roundMoney(purchases.reduce((sum, tx) => sum + tx.amount, 0));
    const statementDue = roundMoney(openingBalance + purchasesTotal);
    const paymentsTotal = roundMoney(cyclePayments.reduce((sum, p) => sum + p.amount, 0));
    const closingBalance = roundMoney(statementDue - paymentsTotal);
    const remainingBalance = closingBalance > EPS ? closingBalance : 0;
    const advanceBalance = closingBalance < -EPS ? roundMoney(-closingBalance) : 0;
    const range = getStatementCycleRange(cycleKey, card.statementDay);
    const status = resolveStatus(openingBalance, purchasesTotal, paymentsTotal, closingBalance);

    result[cycleKey] = {
      cycleKey,
      startDate: range.startDate,
      endDate: range.endDate,
      label: range.label,
      openingBalance,
      purchases,
      purchasesTotal,
      statementDue,
      payments: cyclePayments,
      paymentsTotal,
      closingBalance,
      remainingBalance,
      advanceBalance,
      status,
    };

    runningClosing = closingBalance;
  }

  return result;
}

export function getCardCycleSummary(
  card: CreditCardRecord,
  transactions: TransactionRecord[],
  payments: CreditCardPaymentRecord[],
  cycleKey: string
): CreditCardCycleSummary {
  const map = computeCardStatementMap(card, transactions, payments, [cycleKey]);
  return map[cycleKey];
}

export function getAvailableCardCycleKeys(
  cards: CreditCardRecord[],
  transactions: TransactionRecord[],
  payments: CreditCardPaymentRecord[],
  nowIsoDate?: string
): string[] {
  const set = new Set<string>();
  const baseKey = nowIsoDate ? nowIsoDate.slice(0, 7) : currentMonthKey();
  // Seed last 6 months + current + next month so users can inspect or pay ahead
  for (let i = -5; i <= 1; i += 1) {
    set.add(shiftCycleKey(baseKey, i));
  }

  const cardById = new Map(cards.map((c) => [c.id, c]));
  for (const tx of transactions) {
    if (tx.type !== 'expense' || tx.paymentMode !== 'credit_card') continue;
    const matched = tx.creditCardId
      ? cardById.get(tx.creditCardId)
      : cards.find((c) => c.name.trim().toLowerCase() === (tx.creditCardName || '').trim().toLowerCase());
    if (matched) {
      set.add(getStatementCycleKey(tx.date, matched.statementDay));
    } else if (tx.date && tx.date.length >= 7) {
      set.add(tx.date.slice(0, 7));
    }
  }

  for (const p of payments) {
    if (p.cycleKey) set.add(p.cycleKey);
  }

  return Array.from(set).sort((a, b) => (a < b ? 1 : -1));
}
