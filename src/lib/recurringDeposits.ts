import type { CustomCategoryRecord, RdCompounding, RecurringDepositRecord, TransactionRecord } from '../types';
import { getActiveCustomCategories } from '../components/categories/categoryTree';
import { roundMoney, splitCategoryPath, todayIsoDate } from './validation';

export const COMPOUNDING_OPTIONS: Array<{
  value: RdCompounding;
  label: string;
  periodsPerYear: number;
}> = [
  { value: 'quarterly', label: 'Quarterly (Standard)', periodsPerYear: 4 },
  { value: 'monthly', label: 'Monthly', periodsPerYear: 12 },
  { value: 'half_yearly', label: 'Half-yearly', periodsPerYear: 2 },
  { value: 'yearly', label: 'Yearly', periodsPerYear: 1 },
];

export const QUICK_TENURE_MONTHS = [6, 12, 18, 24, 36, 60] as const;

export function compoundingPeriodsPerYear(compounding: RdCompounding): number {
  return COMPOUNDING_OPTIONS.find((o) => o.value === compounding)?.periodsPerYear ?? 4;
}

export function compoundingLabel(compounding: RdCompounding): string {
  return COMPOUNDING_OPTIONS.find((o) => o.value === compounding)?.label ?? 'Quarterly (Standard)';
}

/**
 * Matches RD category/subcategory names like:
 * - "Savings:Rd home repairing"
 * - "Savings:RD Puja savings"
 * - "RD - Emergency"
 * - "Rd_car"
 * - "RD"
 * Avoids false positives like "Reading" or "Garden".
 */
export function isRdCategoryName(categoryPath: string): boolean {
  const { parent, sub } = splitCategoryPath(categoryPath);
  const candidate = (sub || parent).trim();
  return /^rd(?:\b|[\s\-_:])/i.test(candidate);
}

/**
 * Extracts a clean display name from an RD category path.
 * e.g. "Savings:Rd home repairing" -> "Rd home repairing"
 */
export function extractRdDisplayName(categoryPath: string): string {
  const { parent, sub } = splitCategoryPath(categoryPath);
  const raw = (sub || parent).trim();
  return raw || 'Recurring Deposit';
}

function parseIsoParts(iso: string): { y: number; m: number; d: number } | null {
  if (!iso || iso.length !== 10) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Adds `months` calendar months to an ISO date, clamping day to the target month's last day.
 */
export function addMonthsToIso(startIso: string, months: number): string {
  const parsed = parseIsoParts(startIso);
  if (!parsed) return startIso;
  const total = parsed.y * 12 + (parsed.m - 1) + Math.max(1, Math.trunc(months));
  const nextY = Math.floor(total / 12);
  const nextM = total % 12;
  const lastDay = new Date(nextY, nextM + 1, 0).getDate();
  const clampedD = Math.min(parsed.d, lastDay);
  return `${nextY}-${pad2(nextM + 1)}-${pad2(clampedD)}`;
}

/**
 * Computes RD tenure in whole monthly installments from startDate to endDate.
 * Treats both anniversary ranges (2026-01-01 -> 2027-01-01) and inclusive
 * year-end ranges (2026-01-01 -> 2026-12-31) as 12 months.
 */
export function computeTenureMonths(startDate: string, endDate: string): number {
  const s = parseIsoParts(startDate);
  const e = parseIsoParts(endDate);
  if (!s || !e || endDate < startDate) return 0;

  let months = (e.y - s.y) * 12 + (e.m - s.m);
  const dayDiff = e.d - s.d;
  if (dayDiff >= 25) {
    months += 1;
  }
  if (months === 0 && endDate >= startDate) {
    return 1;
  }
  return Math.max(0, months);
}

export function formatTenureLabel(months: number): string {
  if (months <= 0) return '0 months';
  const years = Math.floor(months / 12);
  const rem = months % 12;
  if (years === 0) return `${months} ${months === 1 ? 'month' : 'months'}`;
  if (rem === 0) return `${years} ${years === 1 ? 'year' : 'years'} (${months} mo)`;
  return `${years} yr ${rem} mo (${months} mo)`;
}

/**
 * Counts how many monthly installments have fallen due between startDate and referenceDate,
 * bounded to [0, totalMonths].
 */
export function computeElapsedInstallments(
  startDate: string,
  endDate: string,
  totalMonths: number,
  referenceDate: string = todayIsoDate()
): number {
  if (totalMonths <= 0) return 0;
  if (referenceDate < startDate) return 0;
  if (referenceDate >= endDate) return totalMonths;
  const s = parseIsoParts(startDate);
  const r = parseIsoParts(referenceDate);
  if (!s || !r) return 0;

  let months = (r.y - s.y) * 12 + (r.m - s.m);
  // Include the installment on start day and each subsequent monthly anniversary
  if (r.d >= s.d) {
    months += 1;
  }
  return Math.min(totalMonths, Math.max(1, months));
}

export interface RdMaturityCalculation {
  tenureMonths: number;
  tenureLabel: string;
  monthlyAmount: number;
  interestRate: number;
  compounding: RdCompounding;
  totalInvested: number;
  interestEarned: number;
  maturityAmount: number;
  elapsedInstallments: number;
  remainingInstallments: number;
  progressPct: number;
  estimatedCurrentValue: number;
  isMatured: boolean;
  isUpcoming: boolean;
}

/**
 * Computes RD maturity using the standard bank compounding formula:
 * M = sum_{k=1..n} P * (1 + r / (100 * c))^(c * k / 12)
 * where k is the number of months each installment remains invested until maturity.
 */
export function calculateRdMaturity(params: {
  monthlyAmount: number;
  interestRate: number;
  startDate: string;
  endDate: string;
  compounding?: RdCompounding;
  referenceDate?: string;
}): RdMaturityCalculation {
  const {
    monthlyAmount,
    interestRate,
    startDate,
    endDate,
    compounding = 'quarterly',
    referenceDate = todayIsoDate(),
  } = params;

  const tenureMonths = computeTenureMonths(startDate, endDate);
  const safeMonthly = Number.isFinite(monthlyAmount) && monthlyAmount > 0 ? monthlyAmount : 0;
  const safeRate = Number.isFinite(interestRate) && interestRate > 0 ? interestRate : 0;
  const c = compoundingPeriodsPerYear(compounding);

  const sumCompoundForInstallments = (count: number, maxMonthsInvested: number): number => {
    if (count <= 0 || safeMonthly <= 0) return 0;
    if (safeRate <= 0) return safeMonthly * count;
    const ratePerPeriod = safeRate / (100 * c);
    let total = 0;
    for (let i = 0; i < count; i += 1) {
      const monthsInvested = Math.max(1, maxMonthsInvested - i);
      total += safeMonthly * Math.pow(1 + ratePerPeriod, (c * monthsInvested) / 12);
    }
    return total;
  };

  const totalInvested = roundMoney(safeMonthly * tenureMonths);
  const maturityRaw = sumCompoundForInstallments(tenureMonths, tenureMonths);
  const maturityAmount = roundMoney(maturityRaw);
  const interestEarned = roundMoney(Math.max(0, maturityAmount - totalInvested));

  const elapsedInstallments = computeElapsedInstallments(
    startDate,
    endDate,
    tenureMonths,
    referenceDate
  );
  const remainingInstallments = Math.max(0, tenureMonths - elapsedInstallments);
  const progressPct =
    tenureMonths > 0 ? Math.min(100, roundMoney((elapsedInstallments / tenureMonths) * 100)) : 0;

  const estimatedCurrentValue = roundMoney(
    sumCompoundForInstallments(elapsedInstallments, elapsedInstallments)
  );

  return {
    tenureMonths,
    tenureLabel: formatTenureLabel(tenureMonths),
    monthlyAmount: roundMoney(safeMonthly),
    interestRate: safeRate,
    compounding,
    totalInvested,
    interestEarned,
    maturityAmount,
    elapsedInstallments,
    remainingInstallments,
    progressPct,
    estimatedCurrentValue,
    isMatured: Boolean(endDate) && referenceDate >= endDate && tenureMonths > 0,
    isUpcoming: Boolean(startDate) && referenceDate < startDate,
  };
}

export interface DetectedRdCategory {
  categoryPath: string;
  displayName: string;
  transactionCount: number;
  actualContributed: number;
  earliestDate: string;
  latestAmount: number;
  latestDate: string;
}

/**
 * Finds all active RD categories (from custom categories & transactions) and
 * summarizes the actual contributions recorded against each category path.
 */
export function collectRdCategoryStats(
  customCategories: CustomCategoryRecord[],
  transactions: TransactionRecord[]
): Map<string, DetectedRdCategory> {
  const byKey = new Map<string, DetectedRdCategory>();

  const ensureEntry = (catPath: string): DetectedRdCategory => {
    const key = catPath.trim().toLowerCase();
    const existing = byKey.get(key);
    if (existing) return existing;
    const created: DetectedRdCategory = {
      categoryPath: catPath.trim(),
      displayName: extractRdDisplayName(catPath),
      transactionCount: 0,
      actualContributed: 0,
      earliestDate: '',
      latestAmount: 0,
      latestDate: '',
    };
    byKey.set(key, created);
    return created;
  };

  for (const cat of getActiveCustomCategories(customCategories)) {
    if (cat.kind !== 'expense') continue;
    if (isRdCategoryName(cat.name)) {
      ensureEntry(cat.name);
    }
  }

  for (const tx of transactions) {
    if (tx.type !== 'expense' || !tx.category) continue;
    const amount = tx.personalShare > 0 ? tx.personalShare : tx.amount;
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const key = tx.category.trim().toLowerCase();
    if (!byKey.has(key) && !isRdCategoryName(tx.category)) continue;

    const entry = ensureEntry(tx.category);
    entry.transactionCount += 1;
    entry.actualContributed = roundMoney(entry.actualContributed + amount);
    if (tx.date && (!entry.earliestDate || tx.date < entry.earliestDate)) {
      entry.earliestDate = tx.date;
    }
    if (tx.date && (!entry.latestDate || tx.date >= entry.latestDate)) {
      entry.latestDate = tx.date;
      entry.latestAmount = roundMoney(amount);
    }
  }

  return byKey;
}

export function getUnconfiguredRdCategories(
  statsMap: Map<string, DetectedRdCategory>,
  savedDeposits: RecurringDepositRecord[]
): DetectedRdCategory[] {
  const configuredCats = new Set(
    savedDeposits
      .map((rd) => (rd.category || '').trim().toLowerCase())
      .filter(Boolean)
  );
  return Array.from(statsMap.values())
    .filter((entry) => !configuredCats.has(entry.categoryPath.toLowerCase()))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}
