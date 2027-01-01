import type {
  CustomCategoryRecord,
  DepositType,
  RdCompounding,
  RecurringDepositRecord,
  TransactionRecord,
} from '../types';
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
export const SIP_QUICK_TENURE_MONTHS = [12, 36, 60, 120, 180, 240] as const;

export const DEPOSIT_TYPE_META: Record<
  DepositType,
  { shortLabel: string; label: string; pluralLabel: string }
> = {
  rd: { shortLabel: 'RD', label: 'Recurring Deposit', pluralLabel: 'RDs' },
  fd: { shortLabel: 'FD', label: 'Fixed Deposit', pluralLabel: 'FDs' },
  sip: { shortLabel: 'SIP', label: 'Mutual Fund SIP', pluralLabel: 'SIPs' },
  stock: { shortLabel: 'Shares', label: 'Share Market', pluralLabel: 'Share Market' },
};

export function getDepositType(rd: Pick<RecurringDepositRecord, 'depositType'>): DepositType {
  if (rd.depositType === 'fd' || rd.depositType === 'sip' || rd.depositType === 'stock') {
    return rd.depositType;
  }
  return 'rd';
}

export function compoundingPeriodsPerYear(compounding: RdCompounding): number {
  return COMPOUNDING_OPTIONS.find((o) => o.value === compounding)?.periodsPerYear ?? 4;
}

export function compoundingLabel(compounding: RdCompounding): string {
  return COMPOUNDING_OPTIONS.find((o) => o.value === compounding)?.label ?? 'Quarterly (Standard)';
}

/**
 * Matches RD category/subcategory names like "Savings:Rd home repairing", "RD - Emergency".
 */
export function isRdCategoryName(categoryPath: string): boolean {
  const { parent, sub } = splitCategoryPath(categoryPath);
  const candidate = (sub || parent).trim();
  return /^rd(?:\b|[\s\-_:])/i.test(candidate);
}

/**
 * Matches FD category/subcategory names like "Savings:Fd emergency", "FD - 2027".
 */
export function isFdCategoryName(categoryPath: string): boolean {
  const { parent, sub } = splitCategoryPath(categoryPath);
  const candidate = (sub || parent).trim();
  return /^fd(?:\b|[\s\-_:])/i.test(candidate);
}

/**
 * Matches SIP / Mutual Fund category names like "Savings:SIP Nifty 50", "Mutual Fund Axis".
 */
export function isSipCategoryName(categoryPath: string): boolean {
  const { parent, sub } = splitCategoryPath(categoryPath);
  const candidate = (sub || parent).trim();
  return /^(?:sip|mutual\s*fund|mf)(?:\b|[\s\-_:])/i.test(candidate);
}

/**
 * Matches Share Market / Equity category names like "Savings:Share market", "Stocks", "Equity", "ETF".
 */
export function isStockCategoryName(categoryPath: string): boolean {
  const { parent, sub } = splitCategoryPath(categoryPath);
  const candidate = (sub || parent).trim();
  return /^(?:stocks?|shares?|share\s*market|equity|demat|etf)(?:\b|[\s\-_:])/i.test(candidate);
}

export function detectDepositTypeFromCategory(categoryPath: string): DepositType | null {
  if (isRdCategoryName(categoryPath)) return 'rd';
  if (isFdCategoryName(categoryPath)) return 'fd';
  if (isSipCategoryName(categoryPath)) return 'sip';
  if (isStockCategoryName(categoryPath)) return 'stock';
  return null;
}

/**
 * Extracts a clean display name from an investment category path.
 */
export function extractRdDisplayName(categoryPath: string): string {
  const { parent, sub } = splitCategoryPath(categoryPath);
  const raw = (sub || parent).trim();
  return raw || 'Investment';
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

function daysBetween(startIso: string, endIso: string): number {
  const s = parseIsoParts(startIso);
  const e = parseIsoParts(endIso);
  if (!s || !e) return 0;
  const startMs = Date.UTC(s.y, s.m - 1, s.d);
  const endMs = Date.UTC(e.y, e.m - 1, e.d);
  return Math.max(0, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)));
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
 * Computes tenure in whole monthly installments from startDate to endDate.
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

function computeYearsForLumpSum(startDate: string, endDate: string): number {
  const s = parseIsoParts(startDate);
  const e = parseIsoParts(endDate);
  if (!s || !e || endDate < startDate) return 0;

  const dayDiff = e.d - s.d;
  if (dayDiff === 0 || dayDiff >= 25) {
    return computeTenureMonths(startDate, endDate) / 12;
  }
  return daysBetween(startDate, endDate) / 365;
}

export function formatTenureLabel(months: number): string {
  if (months <= 0) return '0 months';
  const years = Math.floor(months / 12);
  const rem = months % 12;
  if (years === 0) return `${months} ${months === 1 ? 'month' : 'months'}`;
  if (rem === 0) return `${years} ${years === 1 ? 'year' : 'years'} (${months} mo)`;
  return `${years} yr ${rem} mo (${months} mo)`;
}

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
  if (r.d >= s.d) {
    months += 1;
  }
  return Math.min(totalMonths, Math.max(1, months));
}

export interface RdMaturityCalculation {
  depositType: DepositType;
  tenureMonths: number;
  tenureDays: number;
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
  investedToDate: number;
  hasActualCurrentValue: boolean;
  actualGainLoss: number;
  actualGainLossPct: number;
  isMatured: boolean;
  isUpcoming: boolean;
}

export function calculateLiveHoldingValue(units?: number, unitPrice?: number): number | undefined {
  if (
    typeof units !== 'number' ||
    typeof unitPrice !== 'number' ||
    !Number.isFinite(units) ||
    !Number.isFinite(unitPrice) ||
    units <= 0 ||
    unitPrice <= 0
  ) {
    return undefined;
  }
  return roundMoney(units * unitPrice);
}

/**
 * Computes RD maturity using the standard bank compounding formula:
 * M = sum_{k=1..n} P * (1 + r / (100 * c))^(c * k / 12)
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
  const tenureDays = daysBetween(startDate, endDate);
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
  const maturityAmount = roundMoney(sumCompoundForInstallments(tenureMonths, tenureMonths));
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
    depositType: 'rd',
    tenureMonths,
    tenureDays,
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
    investedToDate: roundMoney(safeMonthly * elapsedInstallments),
    hasActualCurrentValue: false,
    actualGainLoss: 0,
    actualGainLossPct: 0,
    isMatured: Boolean(endDate) && referenceDate >= endDate && tenureMonths > 0,
    isUpcoming: Boolean(startDate) && referenceDate < startDate,
  };
}

/**
 * Computes SIP (Systematic Investment Plan) projected corpus using standard annuity-due formula:
 * M = P * (((1 + i)^n - 1) / i) * (1 + i), where i = r / (100 * 12)
 */
export function calculateSipMaturity(params: {
  monthlyAmount: number;
  interestRate: number;
  startDate: string;
  endDate: string;
  compounding?: RdCompounding;
  currentValue?: number;
  referenceDate?: string;
}): RdMaturityCalculation {
  const {
    monthlyAmount,
    interestRate,
    startDate,
    endDate,
    compounding = 'monthly',
    currentValue,
    referenceDate = todayIsoDate(),
  } = params;

  const tenureMonths = computeTenureMonths(startDate, endDate);
  const tenureDays = daysBetween(startDate, endDate);
  const safeMonthly = Number.isFinite(monthlyAmount) && monthlyAmount > 0 ? monthlyAmount : 0;
  const safeRate = Number.isFinite(interestRate) && interestRate > 0 ? interestRate : 0;

  const fvForMonths = (n: number): number => {
    if (n <= 0 || safeMonthly <= 0) return 0;
    if (safeRate <= 0) return safeMonthly * n;
    const i = safeRate / (100 * 12);
    return safeMonthly * ((Math.pow(1 + i, n) - 1) / i) * (1 + i);
  };

  const totalInvested = roundMoney(safeMonthly * tenureMonths);
  const maturityAmount = roundMoney(fvForMonths(tenureMonths));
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

  const investedToDate = roundMoney(
    elapsedInstallments > 0 ? safeMonthly * elapsedInstallments : safeMonthly
  );
  const hasActualCurrentValue =
    typeof currentValue === 'number' && Number.isFinite(currentValue) && currentValue >= 0;
  const estimatedCurrentValue = hasActualCurrentValue
    ? roundMoney(currentValue)
    : roundMoney(fvForMonths(elapsedInstallments));
  const actualGainLoss = hasActualCurrentValue ? roundMoney(currentValue - investedToDate) : 0;
  const actualGainLossPct =
    hasActualCurrentValue && investedToDate > 0
      ? roundMoney((actualGainLoss / investedToDate) * 100)
      : 0;

  return {
    depositType: 'sip',
    tenureMonths,
    tenureDays,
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
    investedToDate,
    hasActualCurrentValue,
    actualGainLoss,
    actualGainLossPct,
    isMatured: Boolean(endDate) && referenceDate >= endDate && tenureMonths > 0,
    isUpcoming: Boolean(startDate) && referenceDate < startDate,
  };
}

/**
 * Computes FD (Fixed Deposit) or Share Market lump-sum compounded projection:
 * M = P * (1 + r / (100 * c))^(c * t)
 * For Share Market holdings, optional `currentValue` enables tracking actual unrealized P&L.
 */
export function calculateFdMaturity(params: {
  principalAmount: number;
  interestRate: number;
  startDate: string;
  endDate: string;
  compounding?: RdCompounding;
  referenceDate?: string;
  depositType?: 'fd' | 'stock';
  currentValue?: number;
}): RdMaturityCalculation {
  const {
    principalAmount,
    interestRate,
    startDate,
    endDate,
    compounding = 'quarterly',
    referenceDate = todayIsoDate(),
    depositType = 'fd',
    currentValue,
  } = params;

  const tenureMonths = computeTenureMonths(startDate, endDate);
  const tenureDays = daysBetween(startDate, endDate);
  const tenureYears = computeYearsForLumpSum(startDate, endDate);
  const safePrincipal = Number.isFinite(principalAmount) && principalAmount > 0 ? principalAmount : 0;
  const safeRate = Number.isFinite(interestRate) && interestRate > 0 ? interestRate : 0;
  const c = compoundingPeriodsPerYear(compounding);

  const maturityForYears = (years: number): number => {
    if (safePrincipal <= 0 || years <= 0) return safePrincipal;
    if (safeRate <= 0) return safePrincipal;
    const ratePerPeriod = safeRate / (100 * c);
    return safePrincipal * Math.pow(1 + ratePerPeriod, c * years);
  };

  const totalInvested = roundMoney(safePrincipal);
  const maturityAmount = roundMoney(tenureYears > 0 ? maturityForYears(tenureYears) : safePrincipal);
  const interestEarned = roundMoney(Math.max(0, maturityAmount - totalInvested));

  const isUpcoming = Boolean(startDate) && referenceDate < startDate;
  const isMatured = Boolean(endDate) && referenceDate >= endDate && (tenureDays > 0 || tenureMonths > 0);

  let progressPct = 0;
  let elapsedDays = 0;
  if (isMatured) {
    progressPct = 100;
    elapsedDays = tenureDays;
  } else if (!isUpcoming && tenureDays > 0) {
    elapsedDays = Math.min(tenureDays, daysBetween(startDate, referenceDate));
    progressPct = Math.min(100, roundMoney((elapsedDays / tenureDays) * 100));
  }

  const elapsedInstallments = isMatured
    ? tenureMonths
    : isUpcoming
      ? 0
      : Math.min(tenureMonths, Math.max(0, Math.round((elapsedDays / Math.max(1, tenureDays)) * tenureMonths)));
  const remainingInstallments = Math.max(0, tenureMonths - elapsedInstallments);

  const hasActualCurrentValue =
    depositType === 'stock' && typeof currentValue === 'number' && Number.isFinite(currentValue) && currentValue >= 0;
  const elapsedYears = isMatured ? tenureYears : isUpcoming ? 0 : elapsedDays / 365;
  const estimatedCurrentValue = hasActualCurrentValue
    ? roundMoney(currentValue)
    : roundMoney(isUpcoming ? 0 : maturityForYears(elapsedYears));

  const actualGainLoss = hasActualCurrentValue ? roundMoney(currentValue - totalInvested) : 0;
  const actualGainLossPct =
    hasActualCurrentValue && totalInvested > 0
      ? roundMoney((actualGainLoss / totalInvested) * 100)
      : 0;

  const tenureLabel =
    tenureDays > 0 && tenureDays < 28
      ? `${tenureDays} ${tenureDays === 1 ? 'day' : 'days'}`
      : formatTenureLabel(tenureMonths);

  return {
    depositType,
    tenureMonths,
    tenureDays,
    tenureLabel,
    monthlyAmount: totalInvested,
    interestRate: safeRate,
    compounding,
    totalInvested,
    interestEarned,
    maturityAmount,
    elapsedInstallments,
    remainingInstallments,
    progressPct,
    estimatedCurrentValue,
    investedToDate: totalInvested,
    hasActualCurrentValue,
    actualGainLoss,
    actualGainLossPct,
    isMatured,
    isUpcoming,
  };
}

export function calculateDepositMaturity(params: {
  depositType?: DepositType;
  monthlyAmount: number;
  interestRate: number;
  startDate: string;
  endDate: string;
  compounding?: RdCompounding;
  currentValue?: number;
  referenceDate?: string;
}): RdMaturityCalculation {
  if (params.depositType === 'fd') {
    return calculateFdMaturity({
      principalAmount: params.monthlyAmount,
      interestRate: params.interestRate,
      startDate: params.startDate,
      endDate: params.endDate,
      compounding: params.compounding,
      referenceDate: params.referenceDate,
      depositType: 'fd',
    });
  }
  if (params.depositType === 'stock') {
    return calculateFdMaturity({
      principalAmount: params.monthlyAmount,
      interestRate: params.interestRate,
      startDate: params.startDate,
      endDate: params.endDate,
      compounding: params.compounding ?? 'yearly',
      referenceDate: params.referenceDate,
      depositType: 'stock',
      currentValue: params.currentValue,
    });
  }
  if (params.depositType === 'sip') {
    return calculateSipMaturity({
      monthlyAmount: params.monthlyAmount,
      interestRate: params.interestRate,
      startDate: params.startDate,
      endDate: params.endDate,
      compounding: params.compounding ?? 'monthly',
      currentValue: params.currentValue,
      referenceDate: params.referenceDate,
    });
  }
  return calculateRdMaturity(params);
}

export interface DetectedRdCategory {
  categoryPath: string;
  displayName: string;
  depositType: DepositType;
  transactionCount: number;
  actualContributed: number;
  earliestDate: string;
  latestAmount: number;
  latestDate: string;
}

const DEPOSIT_SORT_ORDER: Record<DepositType, number> = {
  rd: 0,
  fd: 1,
  sip: 2,
  stock: 3,
};

/**
 * Finds all active RD, FD, SIP, and Share Market categories and summarizes
 * actual contributions recorded against each category path.
 */
export function collectRdCategoryStats(
  customCategories: CustomCategoryRecord[],
  transactions: TransactionRecord[]
): Map<string, DetectedRdCategory> {
  const byKey = new Map<string, DetectedRdCategory>();

  const ensureEntry = (catPath: string, depositType: DepositType): DetectedRdCategory => {
    const key = catPath.trim().toLowerCase();
    const existing = byKey.get(key);
    if (existing) return existing;
    const created: DetectedRdCategory = {
      categoryPath: catPath.trim(),
      displayName: extractRdDisplayName(catPath),
      depositType,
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
    const detected = detectDepositTypeFromCategory(cat.name);
    if (detected) {
      ensureEntry(cat.name, detected);
    }
  }

  for (const tx of transactions) {
    if (tx.type !== 'expense' || !tx.category) continue;
    const amount = tx.personalShare > 0 ? tx.personalShare : tx.amount;
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const key = tx.category.trim().toLowerCase();
    const detected = detectDepositTypeFromCategory(tx.category);
    if (!byKey.has(key) && !detected) continue;

    const entry = ensureEntry(tx.category, detected ?? 'rd');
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
    .sort(
      (a, b) =>
        DEPOSIT_SORT_ORDER[a.depositType] - DEPOSIT_SORT_ORDER[b.depositType] ||
        a.displayName.localeCompare(b.displayName)
    );
}
