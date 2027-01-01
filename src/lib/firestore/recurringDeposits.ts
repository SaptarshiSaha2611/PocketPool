import { deleteDoc, deleteField, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  MAX_AMOUNT,
  MAX_CATEGORY_LENGTH,
  MAX_INTEREST_RATE,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
} from '../constants';
import type { DepositType, RdCompounding, RecurringDepositRecord } from '../../types';
import { clampText, makeSafeId, roundMoney } from '../validation';

export interface RecurringDepositInput {
  depositType?: DepositType;
  name: string;
  category: string;
  monthlyAmount: number;
  interestRate: number;
  compounding: RdCompounding;
  startDate: string;
  endDate: string;
  currentValue?: number;
  marketSymbol?: string;
  units?: number;
  lastMarketPrice?: number;
  lastPriceUpdatedAt?: string;
  priceCurrency?: string;
  notes?: string;
}

const MARKET_SYMBOL_PATTERN = /^[a-zA-Z0-9._^-]+$/;
const UPDATED_AT_PATTERN = /^[0-9A-Za-zT:._\-+ ]+$/;
const CURRENCY_CODE_PATTERN = /^[A-Z]{3,8}$/;

function supportsMarketTracking(type: DepositType): boolean {
  return type === 'stock' || type === 'sip';
}

function sanitizeDepositType(val?: DepositType): DepositType {
  if (val === 'fd' || val === 'sip' || val === 'stock') return val;
  return 'rd';
}

function sanitizeCompounding(val: RdCompounding): RdCompounding {
  if (val === 'monthly' || val === 'half_yearly' || val === 'yearly') return val;
  return 'quarterly';
}

function sanitizeBoundedNonNegative(
  type: DepositType,
  val?: number,
  decimals: 2 | 4 = 2
): number | undefined {
  if (!supportsMarketTracking(type)) return undefined;
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return undefined;
  const factor = decimals === 4 ? 10000 : 100;
  const rounded = Math.round(val * factor) / factor;
  return Math.min(MAX_AMOUNT, rounded);
}

function sanitizeMarketSymbol(type: DepositType, val?: string): string | undefined {
  if (!supportsMarketTracking(type) || typeof val !== 'string') return undefined;
  const clean = type === 'stock' ? val.trim().toUpperCase() : val.trim();
  if (!clean || clean.length > 32 || !MARKET_SYMBOL_PATTERN.test(clean)) return undefined;
  return clean;
}

function sanitizeUpdatedAt(type: DepositType, val?: string): string | undefined {
  if (!supportsMarketTracking(type) || typeof val !== 'string') return undefined;
  const clean = val.trim().slice(0, 40);
  if (!clean || !UPDATED_AT_PATTERN.test(clean)) return undefined;
  return clean;
}

function sanitizePriceCurrency(type: DepositType, val?: string): string | undefined {
  if (!supportsMarketTracking(type) || typeof val !== 'string') return undefined;
  const clean = val.trim().toUpperCase().slice(0, 8);
  if (!clean || !CURRENCY_CODE_PATTERN.test(clean)) return undefined;
  return clean;
}

function buildRecurringDepositPayload(userId: string, input: RecurringDepositInput) {
  const cleanType = sanitizeDepositType(input.depositType);
  const cleanName = clampText(input.name, MAX_NAME_LENGTH);
  const cleanCategory = clampText(input.category || '', MAX_CATEGORY_LENGTH).replace(/[<>]/g, '');
  const cleanMonthly = Math.min(MAX_AMOUNT, Math.max(0.01, roundMoney(input.monthlyAmount)));
  const cleanRate = Math.min(MAX_INTEREST_RATE, Math.max(0, roundMoney(input.interestRate)));
  const cleanCompounding = sanitizeCompounding(input.compounding);
  const cleanCurrentValue = sanitizeBoundedNonNegative(cleanType, input.currentValue, 2);
  const cleanSymbol = sanitizeMarketSymbol(cleanType, input.marketSymbol);
  const cleanUnits = sanitizeBoundedNonNegative(cleanType, input.units, 4);
  const cleanLastPrice = sanitizeBoundedNonNegative(cleanType, input.lastMarketPrice, 4);
  const cleanUpdatedAt = sanitizeUpdatedAt(cleanType, input.lastPriceUpdatedAt);
  const cleanPriceCurrency = sanitizePriceCurrency(cleanType, input.priceCurrency);
  const cleanNotes = clampText(input.notes || '', MAX_NOTES_LENGTH);
  return {
    ownerId: userId,
    depositType: cleanType,
    name: cleanName,
    category: cleanCategory,
    monthlyAmount: cleanMonthly,
    interestRate: cleanRate,
    compounding: cleanCompounding,
    startDate: input.startDate,
    endDate: input.endDate,
    ...(cleanCurrentValue !== undefined ? { currentValue: cleanCurrentValue } : {}),
    ...(cleanSymbol !== undefined ? { marketSymbol: cleanSymbol } : {}),
    ...(cleanUnits !== undefined ? { units: cleanUnits } : {}),
    ...(cleanLastPrice !== undefined ? { lastMarketPrice: cleanLastPrice } : {}),
    ...(cleanUpdatedAt !== undefined ? { lastPriceUpdatedAt: cleanUpdatedAt } : {}),
    ...(cleanPriceCurrency !== undefined ? { priceCurrency: cleanPriceCurrency } : {}),
    notes: cleanNotes,
  };
}

export async function createRecurringDeposit(
  userId: string,
  input: RecurringDepositInput
): Promise<RecurringDepositRecord> {
  const cleanType = sanitizeDepositType(input.depositType);
  const id = makeSafeId(cleanType);
  const path = `users/${userId}/recurringDeposits/${id}`;
  const data = buildRecurringDepositPayload(userId, input);
  try {
    await setDoc(doc(db, 'users', userId, 'recurringDeposits', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...data };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateRecurringDeposit(
  userId: string,
  rdId: string,
  input: RecurringDepositInput
): Promise<void> {
  const path = `users/${userId}/recurringDeposits/${rdId}`;
  const data = buildRecurringDepositPayload(userId, input);
  try {
    await updateDoc(doc(db, 'users', userId, 'recurringDeposits', rdId), {
      depositType: data.depositType,
      name: data.name,
      category: data.category,
      monthlyAmount: data.monthlyAmount,
      interestRate: data.interestRate,
      compounding: data.compounding,
      startDate: data.startDate,
      endDate: data.endDate,
      currentValue: data.currentValue !== undefined ? data.currentValue : deleteField(),
      marketSymbol: data.marketSymbol !== undefined ? data.marketSymbol : deleteField(),
      units: data.units !== undefined ? data.units : deleteField(),
      lastMarketPrice: data.lastMarketPrice !== undefined ? data.lastMarketPrice : deleteField(),
      lastPriceUpdatedAt:
        data.lastPriceUpdatedAt !== undefined ? data.lastPriceUpdatedAt : deleteField(),
      priceCurrency: data.priceCurrency !== undefined ? data.priceCurrency : deleteField(),
      notes: data.notes,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteRecurringDeposit(userId: string, rdId: string): Promise<void> {
  const path = `users/${userId}/recurringDeposits/${rdId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'recurringDeposits', rdId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
