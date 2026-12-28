import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCardStatementMap,
  getCardCycleSummary,
  getStatementCycleKey,
  getStatementCycleRange,
} from '../src/lib/creditCardStatements';
import type {
  CreditCardPaymentRecord,
  CreditCardRecord,
  TransactionRecord,
} from '../src/types';

function makeTx(overrides: Partial<TransactionRecord>): TransactionRecord {
  return {
    id: 'tx_1',
    ownerId: 'u1',
    type: 'expense',
    title: 'Purchase',
    amount: 1000,
    personalShare: 1000,
    category: 'Shopping',
    date: '2026-12-10',
    notes: '',
    isShared: false,
    groupId: '',
    groupName: '',
    paidByMemberId: 'self',
    paidByMemberName: 'You',
    splitMethod: 'none',
    splits: [],
    settlementCounterpartyId: '',
    settlementCounterpartyName: '',
    settlementDirection: 'none',
    paymentMode: 'credit_card',
    creditCardId: 'cc_hdfc',
    creditCardName: 'HDFC Regalia',
    ...overrides,
  };
}

function makePayment(overrides: Partial<CreditCardPaymentRecord>): CreditCardPaymentRecord {
  return {
    id: 'pay_1',
    ownerId: 'u1',
    cardId: 'cc_hdfc',
    cardName: 'HDFC Regalia',
    cycleKey: '2026-12',
    amount: 1000,
    paidDate: '2026-12-20',
    notes: '',
    ...overrides,
  };
}

test('statement cycle boundaries group purchases using statementDay', () => {
  assert.equal(getStatementCycleKey('2026-11-15', 15), '2026-11');
  assert.equal(getStatementCycleKey('2026-11-16', 15), '2026-12');
  assert.equal(getStatementCycleKey('2026-12-15', 15), '2026-12');
  assert.equal(getStatementCycleKey('2026-12-16', 15), '2027-01');

  const decRange = getStatementCycleRange('2026-12', 15);
  assert.equal(decRange.startDate, '2026-11-16');
  assert.equal(decRange.endDate, '2026-12-15');
});

test('statementDay clamps cleanly on short months including February', () => {
  assert.equal(getStatementCycleKey('2026-02-28', 31), '2026-02');
  assert.equal(getStatementCycleKey('2026-03-01', 31), '2026-03');
  assert.equal(getStatementCycleKey('2026-03-31', 31), '2026-03');

  const feb2026 = getStatementCycleRange('2026-02', 31);
  assert.equal(feb2026.startDate, '2026-02-01');
  assert.equal(feb2026.endDate, '2026-02-28');

  const feb2024 = getStatementCycleRange('2024-02', 31);
  assert.equal(feb2024.startDate, '2024-02-01');
  assert.equal(feb2024.endDate, '2024-02-29');

  const mar2026 = getStatementCycleRange('2026-03', 30);
  assert.equal(mar2026.startDate, '2026-03-01');
  assert.equal(mar2026.endDate, '2026-03-30');
  assert.equal(getStatementCycleKey('2026-03-31', 30), '2026-04');
});

test('calendar month grouping is used when statementDay is unset', () => {
  assert.equal(getStatementCycleKey('2026-12-01', undefined), '2026-12');
  assert.equal(getStatementCycleKey('2026-12-31', undefined), '2026-12');
  const range = getStatementCycleRange('2026-12', undefined);
  assert.equal(range.startDate, '2026-12-01');
  assert.equal(range.endDate, '2026-12-31');
});

test('uses full bill amount (not personalShare) and supports partial carry-forward', () => {
  const card: CreditCardRecord = {
    id: 'cc_hdfc',
    ownerId: 'u1',
    name: 'HDFC Regalia',
    statementDay: 15,
  };
  const transactions = [
    makeTx({ id: 't1', date: '2026-12-05', amount: 3000, personalShare: 1500, isShared: true }),
    makeTx({ id: 't2', date: '2026-12-20', amount: 1200, personalShare: 1200 }),
  ];
  const payments = [makePayment({ id: 'p1', cycleKey: '2026-12', amount: 2000 })];

  const map = computeCardStatementMap(card, transactions, payments);
  assert.equal(map['2026-12'].purchasesTotal, 3000);
  assert.equal(map['2026-12'].paymentsTotal, 2000);
  assert.equal(map['2026-12'].remainingBalance, 1000);
  assert.equal(map['2026-12'].advanceBalance, 0);
  assert.equal(map['2026-12'].status, 'partial');

  // Unpaid 1000 carries forward into 2027-01
  assert.equal(map['2027-01'].openingBalance, 1000);
  assert.equal(map['2027-01'].purchasesTotal, 1200);
  assert.equal(map['2027-01'].statementDue, 2200);
  assert.equal(map['2027-01'].remainingBalance, 2200);
  assert.equal(map['2027-01'].status, 'unpaid');
});

test('overpayment records advance credit and reduces the next statement due', () => {
  const card: CreditCardRecord = {
    id: 'cc_hdfc',
    ownerId: 'u1',
    name: 'HDFC Regalia',
    statementDay: 15,
  };
  const transactions = [
    makeTx({ id: 't1', date: '2026-12-10', amount: 1000 }),
    makeTx({ id: 't2', date: '2026-12-22', amount: 2000 }),
  ];
  const payments = [makePayment({ id: 'p1', cycleKey: '2026-12', amount: 1500 })];

  const dec = getCardCycleSummary(card, transactions, payments, '2026-12');
  assert.equal(dec.status, 'advance');
  assert.equal(dec.remainingBalance, 0);
  assert.equal(dec.advanceBalance, 500);

  const jan = getCardCycleSummary(card, transactions, payments, '2027-01');
  assert.equal(jan.openingBalance, -500);
  assert.equal(jan.purchasesTotal, 2000);
  assert.equal(jan.statementDue, 1500);
  assert.equal(jan.remainingBalance, 1500);
  assert.equal(jan.status, 'unpaid');
});

test('full payment marks statement paid and falls back to card name match when cardId missing', () => {
  const card: CreditCardRecord = {
    id: 'cc_icici',
    ownerId: 'u1',
    name: 'ICICI Amazon',
    statementDay: 10,
  };
  const transactions = [
    makeTx({
      id: 't1',
      date: '2026-12-09',
      amount: 2500,
      creditCardId: '',
      creditCardName: 'icici amazon',
    }),
  ];
  const payments = [
    makePayment({
      id: 'p1',
      cardId: 'cc_icici',
      cardName: 'ICICI Amazon',
      cycleKey: '2026-12',
      amount: 2500,
    }),
  ];

  const dec = getCardCycleSummary(card, transactions, payments, '2026-12');
  assert.equal(dec.purchasesTotal, 2500);
  assert.equal(dec.paymentsTotal, 2500);
  assert.equal(dec.remainingBalance, 0);
  assert.equal(dec.advanceBalance, 0);
  assert.equal(dec.status, 'paid');
});
