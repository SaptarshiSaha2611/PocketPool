import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { CurrencyCode, SettlementDirection } from '../types';
import { MAX_AMOUNT, roundMoney, todayIsoDate } from '../lib/validation';
import { formatCurrency } from '../lib/accounting';
import type { TransactionInput } from '../lib/firestoreService';

interface SettleUpModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (input: TransactionInput) => Promise<void>;
  currency: CurrencyCode;
  selfName: string;
  prefill?: {
    counterpartyId: string;
    counterpartyName: string;
    counterpartyEmail?: string;
    amount: number;
    direction: SettlementDirection;
    groupId?: string;
    groupName?: string;
  } | null;
}

export function SettleUpModal({
  open,
  onClose,
  onSave,
  currency,
  selfName,
  prefill,
}: SettleUpModalProps) {
  const [direction, setDirection] = useState<'received_from_them' | 'paid_to_them'>('received_from_them');
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !prefill) return;
    setDirection(
      prefill.direction === 'paid_to_them' ? 'paid_to_them' : 'received_from_them'
    );
    setAmountStr(prefill.amount > 0 ? String(roundMoney(prefill.amount)) : '');
    setDate(todayIsoDate());
    setNotes('');
    setError('');
  }, [open, prefill]);

  if (!open || !prefill) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const amount = roundMoney(parseFloat(amountStr) || 0);
    if (amount <= 0 || amount > MAX_AMOUNT) {
      setError('Enter a valid settlement amount.');
      return;
    }

    const title =
      direction === 'received_from_them'
        ? `${prefill.counterpartyName} settled balance`
        : `Paid ${prefill.counterpartyName}`;

    const input: TransactionInput = {
      type: 'settlement',
      title,
      amount,
      personalShare: 0,
      category: 'Settlement',
      date,
      notes: notes.trim(),
      isShared: true,
      groupId: prefill.groupId || '',
      groupName: prefill.groupName || '',
      paidByMemberId: direction === 'paid_to_them' ? 'self' : prefill.counterpartyId,
      paidByMemberName: direction === 'paid_to_them' ? selfName : prefill.counterpartyName,
      paidByMemberEmail: direction === 'paid_to_them' ? '' : (prefill.counterpartyEmail || ''),
      splitMethod: 'none',
      splits: [],
      settlementCounterpartyId: prefill.counterpartyId,
      settlementCounterpartyName: prefill.counterpartyName,
      settlementCounterpartyEmail: prefill.counterpartyEmail || '',
      settlementDirection: direction,
    };

    setSaving(true);
    try {
      await onSave(input);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record settlement.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settle-modal-title"
        className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 id="settle-modal-title" className="font-display text-lg font-semibold text-slate-900">
            Record settlement
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-sm text-slate-600">
            Recording a settlement with{' '}
            <span className="font-semibold text-slate-900">{prefill.counterpartyName}</span>
            {prefill.groupName ? ` in ${prefill.groupName}` : ''}. Settlements update cash flow
            without changing your personal spending budgets.
          </p>

          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setDirection('received_from_them')}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                direction === 'received_from_them'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              They paid me
            </button>
            <button
              type="button"
              onClick={() => setDirection('paid_to_them')}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                direction === 'paid_to_them'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              I paid them
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="settle-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                Amount ({currency})
              </label>
              <input
                id="settle-amount"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>
            <div>
              <label htmlFor="settle-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                Date
              </label>
              <input
                id="settle-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="settle-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
              Payment reference (optional)
            </label>
            <input
              id="settle-notes"
              type="text"
              maxLength={500}
              placeholder="e.g. Bank transfer, Venmo, cash"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            />
          </div>

          <p className="text-xs text-slate-500">
            Effect on cash flow:{' '}
            <span className="font-mono font-tabular font-medium text-slate-800">
              {direction === 'received_from_them' ? '+' : '-'}
              {formatCurrency(parseFloat(amountStr) || 0, currency)}
            </span>
          </p>

          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Recording...' : 'Record payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
