import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  CreditCardCycleSummary,
  CreditCardPaymentRecord,
  CreditCardRecord,
  CreditCardStatementStatus,
  CurrencyCode,
  TransactionRecord,
} from '../types';
import { formatCurrency } from '../lib/accounting';
import {
  doesTransactionMatchCard,
  formatCycleLabel,
  getAvailableCardCycleKeys,
  getCardCycleSummary,
  shiftCycleKey,
} from '../lib/creditCardStatements';
import type { CreditCardPaymentInput } from '../lib/firestoreService';
import {
  currentMonthKey,
  MAX_AMOUNT,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
  roundMoney,
  todayIsoDate,
  validateCreditCardName,
  validateStatementDay,
} from '../lib/validation';

interface CreditCardsViewProps {
  creditCards: CreditCardRecord[];
  payments: CreditCardPaymentRecord[];
  transactions: TransactionRecord[];
  currency: CurrencyCode;
  onAddCard: (name: string, statementDay?: number) => Promise<CreditCardRecord>;
  onUpdateCard: (cardId: string, updates: { name: string; statementDay?: number }) => Promise<void>;
  onDeleteCard: (card: CreditCardRecord) => Promise<void>;
  onRecordPayment: (input: CreditCardPaymentInput) => Promise<CreditCardPaymentRecord>;
  onDeletePayment: (payment: CreditCardPaymentRecord) => Promise<void>;
  onAddCardPurchase: (cardId: string) => void;
  onEditTransaction: (tx: TransactionRecord) => void;
  onDeleteTransaction: (tx: TransactionRecord) => void;
}

const STATUS_META: Record<
  CreditCardStatementStatus,
  { label: string; badgeClass: string }
> = {
  paid: {
    label: 'Paid',
    badgeClass: 'bg-[#ECF5F3] text-[#0D6E5C] border-[#0D6E5C]/20',
  },
  partial: {
    label: 'Partially paid',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  unpaid: {
    label: 'Unpaid',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
  advance: {
    label: 'Advance paid',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  no_due: {
    label: 'No due',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function CreditCardsView({
  creditCards,
  payments,
  transactions,
  currency,
  onAddCard,
  onUpdateCard,
  onDeleteCard,
  onRecordPayment,
  onDeletePayment,
  onAddCardPurchase,
  onEditTransaction,
  onDeleteTransaction,
}: CreditCardsViewProps) {
  const [selectedCycle, setSelectedCycle] = useState<string>(currentMonthKey());
  const [selectedCardId, setSelectedCardId] = useState<string>('');

  // Add / edit card form state
  const [cardFormOpen, setCardFormOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCardRecord | null>(null);
  const [cardNameInput, setCardNameInput] = useState('');
  const [statementDayInput, setStatementDayInput] = useState('');
  const [cardFormError, setCardFormError] = useState('');
  const [cardFormBusy, setCardFormBusy] = useState(false);

  // Delete confirmation state
  const [confirmDeleteCardId, setConfirmDeleteCardId] = useState<string | null>(null);

  // Record payment form state
  const [paymentFormOpen, setPaymentFormOpen] = useState(false);
  const [paymentAmountStr, setPaymentAmountStr] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayIsoDate());
  const [paymentNotes, setPaymentNotes] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [paymentBusy, setPaymentBusy] = useState(false);

  // Keep a valid selected card whenever the list updates
  useEffect(() => {
    if (creditCards.length === 0) {
      setSelectedCardId('');
      return;
    }
    if (!selectedCardId || !creditCards.some((c) => c.id === selectedCardId)) {
      setSelectedCardId(creditCards[0].id);
    }
  }, [creditCards, selectedCardId]);

  // Close payment form when switching cards or cycles
  useEffect(() => {
    setPaymentFormOpen(false);
    setPaymentError('');
  }, [selectedCardId, selectedCycle]);

  const cycleKeys = useMemo(
    () => getAvailableCardCycleKeys(creditCards, transactions, payments),
    [creditCards, transactions, payments]
  );

  const summariesByCard = useMemo(() => {
    const map: Record<string, CreditCardCycleSummary> = {};
    for (const card of creditCards) {
      map[card.id] = getCardCycleSummary(card, transactions, payments, selectedCycle);
    }
    return map;
  }, [creditCards, transactions, payments, selectedCycle]);

  const overallTotals = useMemo(() => {
    let statementDue = 0;
    let purchases = 0;
    let paid = 0;
    let remaining = 0;
    let advance = 0;
    for (const summary of Object.values(summariesByCard)) {
      statementDue += Math.max(0, summary.statementDue);
      purchases += summary.purchasesTotal;
      paid += summary.paymentsTotal;
      remaining += summary.remainingBalance;
      advance += summary.advanceBalance;
    }
    return {
      statementDue: roundMoney(statementDue),
      purchases: roundMoney(purchases),
      paid: roundMoney(paid),
      remaining: roundMoney(remaining),
      advance: roundMoney(advance),
    };
  }, [summariesByCard]);

  const selectedCard = creditCards.find((c) => c.id === selectedCardId) ?? null;
  const selectedSummary = selectedCard ? summariesByCard[selectedCard.id] ?? null : null;

  const nextCycleKey = useMemo(() => shiftCycleKey(selectedCycle, 1), [selectedCycle]);
  const nextCycleSummary = useMemo(() => {
    if (!selectedCard) return null;
    return getCardCycleSummary(selectedCard, transactions, payments, nextCycleKey);
  }, [selectedCard, transactions, payments, nextCycleKey]);

  const unmatchedPurchases = useMemo(() => {
    return transactions.filter((tx) => {
      if (tx.type !== 'expense' || tx.paymentMode !== 'credit_card') return false;
      return !creditCards.some((card) => doesTransactionMatchCard(tx, card));
    });
  }, [transactions, creditCards]);

  const openAddCardForm = () => {
    setEditingCard(null);
    setCardNameInput('');
    setStatementDayInput('');
    setCardFormError('');
    setCardFormOpen(true);
  };

  const openEditCardForm = (card: CreditCardRecord) => {
    setEditingCard(card);
    setCardNameInput(card.name);
    setStatementDayInput(card.statementDay ? String(card.statementDay) : '');
    setCardFormError('');
    setCardFormOpen(true);
  };

  const handleSubmitCardForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setCardFormError('');
    const nameErr = validateCreditCardName(cardNameInput);
    if (nameErr) {
      setCardFormError(nameErr);
      return;
    }
    const dayResult = validateStatementDay(statementDayInput);
    if (dayResult.error) {
      setCardFormError(dayResult.error);
      return;
    }
    const trimmed = cardNameInput.trim();
    const duplicate = creditCards.find(
      (c) =>
        c.name.trim().toLowerCase() === trimmed.toLowerCase() &&
        (!editingCard || c.id !== editingCard.id)
    );
    if (duplicate) {
      setCardFormError(`A card named "${duplicate.name}" already exists.`);
      return;
    }

    setCardFormBusy(true);
    try {
      if (editingCard) {
        await onUpdateCard(editingCard.id, {
          name: trimmed,
          statementDay: dayResult.day,
        });
      } else {
        const created = await onAddCard(trimmed, dayResult.day);
        setSelectedCardId(created.id);
      }
      setCardFormOpen(false);
      setEditingCard(null);
      setCardNameInput('');
      setStatementDayInput('');
    } catch (err) {
      setCardFormError(err instanceof Error ? err.message : 'Could not save card.');
    } finally {
      setCardFormBusy(false);
    }
  };

  const handleConfirmDeleteCard = async (card: CreditCardRecord) => {
    setConfirmDeleteCardId(null);
    await onDeleteCard(card);
  };

  const openPaymentForm = (prefillAmount?: number) => {
    setPaymentError('');
    setPaymentAmountStr(
      prefillAmount && prefillAmount > 0 ? String(roundMoney(prefillAmount)) : ''
    );
    setPaymentDate(todayIsoDate());
    setPaymentNotes('');
    setPaymentFormOpen(true);
  };

  const parsedPayAmount = Number(paymentAmountStr);
  const paymentPreview = useMemo(() => {
    if (!selectedSummary || !Number.isFinite(parsedPayAmount) || parsedPayAmount <= 0) {
      return null;
    }
    const projectedClosing = roundMoney(selectedSummary.closingBalance - parsedPayAmount);
    if (projectedClosing < -0.005) {
      return {
        tone: 'text-sky-800',
        text: `Records ${formatCurrency(-projectedClosing, currency)} advance credit carried to ${formatCycleLabel(nextCycleKey)}.`,
      };
    }
    if (Math.abs(projectedClosing) <= 0.005) {
      return {
        tone: 'text-[#0D6E5C]',
        text: 'Marks this statement as paid in full.',
      };
    }
    return {
      tone: 'text-amber-800',
      text: `Leaves ${formatCurrency(projectedClosing, currency)} remaining balance.`,
    };
  }, [selectedSummary, parsedPayAmount, currency, nextCycleKey]);

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCard || !selectedSummary) return;
    setPaymentError('');
    const amt = Number(paymentAmountStr);
    if (!Number.isFinite(amt) || amt <= 0 || amt > MAX_AMOUNT) {
      setPaymentError('Enter a valid payment amount greater than 0.');
      return;
    }
    if (!paymentDate) {
      setPaymentError('Please choose a payment date.');
      return;
    }
    setPaymentBusy(true);
    try {
      await onRecordPayment({
        cardId: selectedCard.id,
        cardName: selectedCard.name,
        cycleKey: selectedCycle,
        amount: amt,
        paidDate: paymentDate,
        notes: paymentNotes.trim(),
      });
      setPaymentFormOpen(false);
      setPaymentAmountStr('');
      setPaymentNotes('');
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : 'Could not save payment.');
    } finally {
      setPaymentBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCycle(shiftCycleKey(selectedCycle, -1))}
            aria-label="Previous statement cycle"
            className="p-2 bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <select
            aria-label="Statement month"
            value={selectedCycle}
            onChange={(e) => setSelectedCycle(e.target.value)}
            className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C]"
          >
            {cycleKeys.map((ck) => (
              <option key={ck} value={ck}>
                {formatCycleLabel(ck)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSelectedCycle(shiftCycleKey(selectedCycle, 1))}
            aria-label="Next statement cycle"
            className="p-2 bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={openAddCardForm}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add credit card</span>
        </button>
      </div>

      {/* Add / Edit card form */}
      {cardFormOpen && (
        <form
          onSubmit={handleSubmitCardForm}
          className="bg-white border border-[#0D6E5C]/30 rounded-xl p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              {editingCard ? `Edit ${editingCard.name}` : 'Add a credit card'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setCardFormOpen(false);
                setEditingCard(null);
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="cc-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Card name
              </label>
              <input
                id="cc-name"
                type="text"
                required
                maxLength={MAX_NAME_LENGTH}
                placeholder="e.g., HDFC Regalia, ICICI Amazon Pay"
                value={cardNameInput}
                onChange={(e) => setCardNameInput(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>
            <div>
              <label
                htmlFor="cc-statement-day"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Statement date (day 1–31)
              </label>
              <input
                id="cc-statement-day"
                type="number"
                min={1}
                max={31}
                step={1}
                placeholder="e.g., 15"
                value={statementDayInput}
                onChange={(e) => setStatementDayInput(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>
          </div>
          <p className="text-xs text-slate-500">
            Setting a statement date (e.g., 15) automatically groups purchases from the 16th of the
            previous month through the 15th of each month. Leave blank to group by calendar month.
          </p>
          {cardFormError && (
            <p role="alert" className="text-xs text-red-700">
              {cardFormError}
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={cardFormBusy}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {cardFormBusy ? 'Saving...' : editingCard ? 'Save changes' : 'Save card'}
            </button>
            <button
              type="button"
              onClick={() => {
                setCardFormOpen(false);
                setEditingCard(null);
              }}
              className="px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Empty state when no cards exist */}
      {creditCards.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <div className="w-11 h-11 mx-auto rounded-full bg-[#ECF5F3] text-[#0D6E5C] flex items-center justify-center">
            <CreditCard className="w-5 h-5" />
          </div>
          <h2 className="text-base font-semibold text-slate-900">No credit cards yet</h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Add your credit cards and set each card&apos;s statement date to automatically generate
            monthly bills and track paid, partial, or advance payments.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={openAddCardForm}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add your first card</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Cross-card totals */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">All cards purchases</p>
              <p className="mt-1.5 text-xl font-mono font-semibold font-tabular text-slate-900">
                {formatCurrency(overallTotals.purchases, currency)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Total paid</p>
              <p className="mt-1.5 text-xl font-mono font-semibold font-tabular text-[#0D6E5C]">
                {formatCurrency(overallTotals.paid, currency)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Remaining due</p>
              <p
                className={`mt-1.5 text-xl font-mono font-semibold font-tabular ${
                  overallTotals.remaining > 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {formatCurrency(overallTotals.remaining, currency)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Advance credit</p>
              <p
                className={`mt-1.5 text-xl font-mono font-semibold font-tabular ${
                  overallTotals.advance > 0 ? 'text-sky-800' : 'text-slate-900'
                }`}
              >
                {formatCurrency(overallTotals.advance, currency)}
              </p>
            </div>
          </div>

          {/* Card selector grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {creditCards.map((card) => {
              const summary = summariesByCard[card.id];
              const isSelected = card.id === selectedCardId;
              const status = summary ? STATUS_META[summary.status] : STATUS_META.no_due;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setSelectedCardId(card.id)}
                  className={`text-left p-4 rounded-xl border transition-colors cursor-pointer space-y-3 ${
                    isSelected
                      ? 'bg-[#ECF5F3]/50 border-[#0D6E5C] ring-1 ring-[#0D6E5C]/20'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{card.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {card.statementDay
                          ? `Statement day: ${formatOrdinal(card.statementDay)}`
                          : 'Calendar month (no statement date set)'}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-medium border rounded-full whitespace-nowrap shrink-0 ${status.badgeClass}`}
                    >
                      {status.label}
                    </span>
                  </div>

                  {summary && (
                    <div className="flex items-end justify-between gap-2 pt-1 border-t border-slate-200/70">
                      <div>
                        <p className="text-[11px] text-slate-500">
                          {summary.advanceBalance > 0
                            ? 'Advance credit'
                            : summary.remainingBalance > 0
                              ? 'Remaining balance'
                              : 'Cycle purchases'}
                        </p>
                        <p
                          className={`text-base font-mono font-semibold font-tabular ${
                            summary.advanceBalance > 0
                              ? 'text-sky-800'
                              : summary.remainingBalance > 0
                                ? 'text-red-700'
                                : 'text-slate-900'
                          }`}
                        >
                          {summary.advanceBalance > 0
                            ? formatCurrency(summary.advanceBalance, currency)
                            : summary.remainingBalance > 0
                              ? formatCurrency(summary.remainingBalance, currency)
                              : formatCurrency(summary.purchasesTotal, currency)}
                        </p>
                      </div>
                      <p className="text-xs text-slate-500">
                        {summary.purchases.length}{' '}
                        {summary.purchases.length === 1 ? 'purchase' : 'purchases'}
                      </p>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Selected card statement panel */}
          {selectedCard && selectedSummary && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {/* Statement header */}
              <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg font-semibold text-slate-900">{selectedCard.name}</h2>
                    <span
                      className={`px-2.5 py-0.5 text-xs font-medium border rounded-full ${
                        STATUS_META[selectedSummary.status].badgeClass
                      }`}
                    >
                      {STATUS_META[selectedSummary.status].label}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600">
                    Statement period:{' '}
                    <span className="font-medium text-slate-900">{selectedSummary.label}</span>
                    {!selectedCard.statementDay && (
                      <button
                        type="button"
                        onClick={() => openEditCardForm(selectedCard)}
                        className="ml-2 text-xs font-medium text-[#0D6E5C] hover:underline cursor-pointer"
                      >
                        Set statement date
                      </button>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onAddCardPurchase(selectedCard.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] rounded-lg transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add purchase</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openPaymentForm(selectedSummary.remainingBalance)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {selectedSummary.remainingBalance > 0 ? 'Mark as paid' : 'Record advance payment'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditCardForm(selectedCard)}
                    aria-label={`Edit ${selectedCard.name}`}
                    className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  {confirmDeleteCardId === selectedCard.id ? (
                    <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
                      <span className="text-xs text-red-700 font-medium">Remove card?</span>
                      <button
                        type="button"
                        onClick={() => void handleConfirmDeleteCard(selectedCard)}
                        className="px-2 py-0.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded cursor-pointer"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCardId(null)}
                        className="px-1.5 py-0.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCardId(selectedCard.id)}
                      aria-label={`Delete ${selectedCard.name}`}
                      className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Statement balance breakdown */}
              <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 bg-slate-50/50 border-b border-slate-100">
                <div className="p-4 sm:px-6">
                  <p className="text-xs text-slate-500">
                    {selectedSummary.openingBalance < -0.005
                      ? 'Advance carried in'
                      : 'Previous balance'}
                  </p>
                  <p
                    className={`mt-1 text-base font-mono font-semibold font-tabular ${
                      selectedSummary.openingBalance < -0.005
                        ? 'text-sky-800'
                        : selectedSummary.openingBalance > 0.005
                          ? 'text-red-700'
                          : 'text-slate-700'
                    }`}
                  >
                    {selectedSummary.openingBalance < -0.005
                      ? `-${formatCurrency(-selectedSummary.openingBalance, currency)}`
                      : formatCurrency(selectedSummary.openingBalance, currency)}
                  </p>
                </div>

                <div className="p-4 sm:px-6">
                  <p className="text-xs text-slate-500">New purchases</p>
                  <p className="mt-1 text-base font-mono font-semibold font-tabular text-slate-900">
                    {formatCurrency(selectedSummary.purchasesTotal, currency)}
                  </p>
                </div>

                <div className="p-4 sm:px-6">
                  <p className="text-xs text-slate-500">Payments recorded</p>
                  <p className="mt-1 text-base font-mono font-semibold font-tabular text-[#0D6E5C]">
                    {formatCurrency(selectedSummary.paymentsTotal, currency)}
                  </p>
                </div>

                <div className="p-4 sm:px-6">
                  <p className="text-xs text-slate-500">
                    {selectedSummary.advanceBalance > 0
                      ? 'Advance credit'
                      : 'Remaining balance'}
                  </p>
                  <p
                    className={`mt-1 text-base font-mono font-semibold font-tabular ${
                      selectedSummary.advanceBalance > 0
                        ? 'text-sky-800'
                        : selectedSummary.remainingBalance > 0
                          ? 'text-red-700'
                          : 'text-[#0D6E5C]'
                    }`}
                  >
                    {selectedSummary.advanceBalance > 0
                      ? formatCurrency(selectedSummary.advanceBalance, currency)
                      : formatCurrency(selectedSummary.remainingBalance, currency)}
                  </p>
                </div>
              </div>

              {/* Inline payment form */}
              {paymentFormOpen && (
                <form
                  onSubmit={handleSubmitPayment}
                  className="p-5 sm:p-6 bg-[#ECF5F3]/40 border-b border-[#0D6E5C]/20 space-y-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Record bill payment · {selectedCard.name}
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Enter the full amount, a partial payment, or more than the due amount to
                        carry forward an advance credit.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPaymentFormOpen(false)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label
                        htmlFor="cc-pay-amount"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Amount ({currency})
                      </label>
                      <input
                        id="cc-pay-amount"
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        placeholder="0.00"
                        value={paymentAmountStr}
                        onChange={(e) => setPaymentAmountStr(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono font-tabular bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cc-pay-date"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Payment date
                      </label>
                      <input
                        id="cc-pay-date"
                        type="date"
                        required
                        value={paymentDate}
                        onChange={(e) => setPaymentDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cc-pay-notes"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Notes (optional)
                      </label>
                      <input
                        id="cc-pay-notes"
                        type="text"
                        maxLength={MAX_NOTES_LENGTH}
                        placeholder="e.g., Paid via UPI / advance"
                        value={paymentNotes}
                        onChange={(e) => setPaymentNotes(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                      />
                    </div>
                  </div>

                  {paymentPreview && (
                    <p className={`text-xs font-medium ${paymentPreview.tone}`}>
                      {paymentPreview.text}
                    </p>
                  )}

                  {paymentError && (
                    <p role="alert" className="text-xs text-red-700">
                      {paymentError}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={paymentBusy}
                      className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-50 rounded-lg cursor-pointer"
                    >
                      {paymentBusy ? 'Saving...' : 'Save payment'}
                    </button>
                    {selectedSummary.remainingBalance > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPaymentAmountStr(String(roundMoney(selectedSummary.remainingBalance)))
                        }
                        className="px-3 py-2 text-xs font-medium text-[#0D6E5C] bg-white border border-[#0D6E5C]/25 hover:bg-[#ECF5F3] rounded-lg cursor-pointer"
                      >
                        Fill full due ({formatCurrency(selectedSummary.remainingBalance, currency)})
                      </button>
                    )}
                  </div>
                </form>
              )}

              {/* Purchases list */}
              <div className="p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Purchases in this statement ({selectedSummary.purchases.length})
                  </h3>
                  {nextCycleSummary && nextCycleSummary.purchases.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedCycle(nextCycleKey)}
                      className="text-xs font-medium text-[#0D6E5C] hover:underline cursor-pointer"
                    >
                      {nextCycleSummary.purchases.length} upcoming (
                      {formatCurrency(nextCycleSummary.purchasesTotal, currency)}) →
                    </button>
                  )}
                </div>

                {selectedSummary.purchases.length === 0 ? (
                  <div className="py-8 text-center border border-dashed border-slate-200 rounded-xl space-y-2">
                    <p className="text-sm text-slate-500">
                      No purchases logged on {selectedCard.name} between {selectedSummary.label}.
                    </p>
                    <button
                      type="button"
                      onClick={() => onAddCardPurchase(selectedCard.id)}
                      className="text-xs font-medium text-[#0D6E5C] hover:underline cursor-pointer"
                    >
                      + Log a purchase on this card
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {selectedSummary.purchases.map((tx) => (
                      <div
                        key={tx.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-900 truncate">{tx.title}</p>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {tx.category} · {tx.date}
                            {tx.isShared && tx.personalShare !== tx.amount
                              ? ` · Your share ${formatCurrency(tx.personalShare, currency)}`
                              : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <p className="text-sm font-mono font-semibold font-tabular text-slate-900">
                            {formatCurrency(tx.amount, currency)}
                          </p>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEditTransaction(tx)}
                              aria-label={`Edit ${tx.title}`}
                              className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTransaction(tx)}
                              aria-label={`Delete ${tx.title}`}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recorded payments list */}
              <div className="px-5 sm:px-6 pb-6 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Recorded payments ({selectedSummary.payments.length})
                </h3>
                {selectedSummary.payments.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No bill payments recorded for {formatCycleLabel(selectedCycle)} yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {selectedSummary.payments.map((p) => (
                      <div
                        key={p.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 bg-white"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900">
                            Bill payment · {p.paidDate}
                          </p>
                          {p.notes && (
                            <p className="text-xs text-slate-500 truncate mt-0.5">{p.notes}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <p className="text-sm font-mono font-semibold font-tabular text-[#0D6E5C]">
                            -{formatCurrency(p.amount, currency)}
                          </p>
                          <button
                            type="button"
                            onClick={() => void onDeletePayment(p)}
                            aria-label={`Remove payment of ${formatCurrency(p.amount, currency)}`}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </>
      )}

      {/* Orphaned card transactions notice */}
      {unmatchedPurchases.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2">
          <p className="text-xs font-semibold text-amber-900">
            {unmatchedPurchases.length}{' '}
            {unmatchedPurchases.length === 1
              ? 'credit card expense is'
              : 'credit card expenses are'}{' '}
            not linked to a saved card
          </p>
          <p className="text-xs text-amber-800">
            Edit {unmatchedPurchases.length === 1 ? 'it' : 'them'} to select one of your saved
            cards so {unmatchedPurchases.length === 1 ? 'it appears' : 'they appear'} on the right
            statement.
          </p>
          <div className="divide-y divide-amber-200/70 pt-1">
            {unmatchedPurchases.slice(0, 5).map((tx) => (
              <div key={tx.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                <span className="text-amber-950 truncate">
                  {tx.title} · {tx.date}
                  {tx.creditCardName ? ` (${tx.creditCardName})` : ''}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono font-semibold text-amber-950">
                    {formatCurrency(tx.amount, currency)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onEditTransaction(tx)}
                    className="font-medium text-amber-900 underline underline-offset-2 cursor-pointer"
                  >
                    Assign card
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
