import { useState } from 'react';
import { CreditCard, Plus, Trash2 } from 'lucide-react';
import type { CreditCardRecord, PaymentMode } from '../../types';
import { MAX_NAME_LENGTH, PAYMENT_MODE_OPTIONS, validateCreditCardName } from '../../lib/validation';

const ADD_NEW_CARD_VALUE = '__add_new_card__';

interface PaymentModeSectionProps {
  paymentMode: PaymentMode;
  creditCardId: string;
  creditCardName: string;
  creditCards: CreditCardRecord[];
  onChangePaymentMode: (mode: PaymentMode) => void;
  onSelectCreditCard: (cardId: string, cardName: string) => void;
  onAddCreditCard: (name: string) => Promise<CreditCardRecord>;
  onDeleteCreditCard: (card: CreditCardRecord) => Promise<void>;
}

export function PaymentModeSection({
  paymentMode,
  creditCardId,
  creditCardName,
  creditCards,
  onChangePaymentMode,
  onSelectCreditCard,
  onAddCreditCard,
  onDeleteCreditCard,
}: PaymentModeSectionProps) {
  const [addingCard, setAddingCard] = useState(false);
  const [newCardName, setNewCardName] = useState('');
  const [cardBusy, setCardBusy] = useState(false);
  const [cardError, setCardError] = useState('');

  const selectedCardExists = creditCardId
    ? creditCards.some((c) => c.id === creditCardId)
    : false;

  const selectedCard = selectedCardExists
    ? creditCards.find((c) => c.id === creditCardId)
    : undefined;

  const handleModeChange = (nextMode: PaymentMode) => {
    setCardError('');
    onChangePaymentMode(nextMode);
    if (nextMode === 'credit_card') {
      if (creditCards.length === 0) {
        setAddingCard(true);
      } else {
        setAddingCard(false);
      }
    } else {
      setAddingCard(false);
      setNewCardName('');
      onSelectCreditCard('', '');
    }
  };

  const handleCardSelectChange = (val: string) => {
    setCardError('');
    if (val === ADD_NEW_CARD_VALUE) {
      setAddingCard(true);
      setNewCardName('');
      return;
    }
    setAddingCard(false);
    const match = creditCards.find((c) => c.id === val);
    onSelectCreditCard(match ? match.id : '', match ? match.name : '');
  };

  const handleSaveNewCard = async () => {
    setCardError('');
    const err = validateCreditCardName(newCardName);
    if (err) {
      setCardError(err);
      return;
    }
    const trimmed = newCardName.trim();
    const existing = creditCards.find(
      (c) => c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      onSelectCreditCard(existing.id, existing.name);
      setNewCardName('');
      setAddingCard(false);
      return;
    }
    setCardBusy(true);
    try {
      const created = await onAddCreditCard(trimmed);
      onSelectCreditCard(created.id, created.name);
      setNewCardName('');
      setAddingCard(false);
    } catch (e) {
      setCardError(e instanceof Error ? e.message : 'Could not add credit card.');
    } finally {
      setCardBusy(false);
    }
  };

  const handleRemoveSelectedCard = async () => {
    if (!selectedCard) return;
    setCardError('');
    setCardBusy(true);
    try {
      await onDeleteCreditCard(selectedCard);
      onSelectCreditCard('', '');
    } catch (e) {
      setCardError(e instanceof Error ? e.message : 'Could not remove credit card.');
    } finally {
      setCardBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="tx-payment-mode" className="block text-xs font-medium text-slate-700 mb-1.5">
            Payment mode
          </label>
          <select
            id="tx-payment-mode"
            value={paymentMode}
            onChange={(e) => handleModeChange(e.target.value as PaymentMode)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
          >
            <option value="none">Select payment mode</option>
            {PAYMENT_MODE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {paymentMode === 'credit_card' && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="tx-credit-card" className="block text-xs font-medium text-slate-700">
                Credit card
              </label>
              {selectedCard && (
                <button
                  type="button"
                  disabled={cardBusy}
                  onClick={() => void handleRemoveSelectedCard()}
                  aria-label={`Remove ${selectedCard.name}`}
                  title={`Remove ${selectedCard.name}`}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-red-700 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remove</span>
                </button>
              )}
            </div>
            <select
              id="tx-credit-card"
              value={addingCard ? ADD_NEW_CARD_VALUE : creditCardId}
              onChange={(e) => handleCardSelectChange(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            >
              <option value="">Select a credit card</option>
              {creditCardId && !selectedCardExists && creditCardName && (
                <option value={creditCardId}>{creditCardName} (removed)</option>
              )}
              {creditCards.map((card) => (
                <option key={card.id} value={card.id}>
                  {card.statementDay ? `${card.name} (Stmt day ${card.statementDay})` : card.name}
                </option>
              ))}
              <option value={ADD_NEW_CARD_VALUE}>+ Add new credit card</option>
            </select>
          </div>
        )}
      </div>

      {paymentMode === 'credit_card' && addingCard && (
        <div className="p-3 bg-[#ECF5F3]/50 border border-[#0D6E5C]/20 rounded-lg space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#0B4F43]">
            <CreditCard className="w-3.5 h-3.5" />
            <span>Add a new credit card</span>
          </div>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              type="text"
              maxLength={MAX_NAME_LENGTH}
              placeholder="e.g., ICICI Platinum, HDFC Regalia"
              value={newCardName}
              onChange={(e) => {
                setNewCardName(e.target.value);
                if (cardError) setCardError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSaveNewCard();
                } else if (e.key === 'Escape') {
                  e.stopPropagation();
                  setAddingCard(false);
                  setCardError('');
                }
              }}
              className="flex-1 min-w-[180px] px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              autoFocus
            />
            <button
              type="button"
              disabled={cardBusy || !newCardName.trim()}
              onClick={() => void handleSaveNewCard()}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{cardBusy ? 'Saving...' : 'Save card'}</span>
            </button>
            <button
              type="button"
              disabled={cardBusy}
              onClick={() => {
                setAddingCard(false);
                setNewCardName('');
                setCardError('');
              }}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white/70 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
          </div>
          {cardError && (
            <p role="alert" className="text-xs text-red-700">
              {cardError}
            </p>
          )}
        </div>
      )}

      {paymentMode === 'credit_card' && !addingCard && cardError && (
        <p role="alert" className="text-xs text-red-700">
          {cardError}
        </p>
      )}
    </div>
  );
}
