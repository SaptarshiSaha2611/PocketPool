import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { CurrencyCode, RdCompounding, RecurringDepositRecord } from '../types';
import type { RecurringDepositInput } from '../lib/firestoreService';
import { formatCurrency } from '../lib/accounting';
import {
  MAX_AMOUNT,
  MAX_INTEREST_RATE,
  MAX_NAME_LENGTH,
  MAX_NOTES_LENGTH,
} from '../lib/constants';
import {
  COMPOUNDING_OPTIONS,
  QUICK_TENURE_MONTHS,
  addMonthsToIso,
  calculateRdMaturity,
} from '../lib/recurringDeposits';
import { todayIsoDate } from '../lib/validation';

export interface RdModalPrefill {
  name: string;
  category: string;
  monthlyAmount?: number;
  startDate?: string;
}

interface RecurringDepositModalProps {
  open: boolean;
  currency: CurrencyCode;
  editingRd: RecurringDepositRecord | null;
  prefill: RdModalPrefill | null;
  categoryOptions: string[];
  onSave: (input: RecurringDepositInput, editId?: string) => Promise<void>;
  onClose: () => void;
}

export function RecurringDepositModal({
  open,
  currency,
  editingRd,
  prefill,
  categoryOptions,
  onSave,
  onClose,
}: RecurringDepositModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [monthlyAmount, setMonthlyAmount] = useState('');
  const [interestRate, setInterestRate] = useState('7');
  const [compounding, setCompounding] = useState<RdCompounding>('quarterly');
  const [startDate, setStartDate] = useState(todayIsoDate());
  const [endDate, setEndDate] = useState(addMonthsToIso(todayIsoDate(), 12));
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingRd) {
      setName(editingRd.name);
      setCategory(editingRd.category || '');
      setMonthlyAmount(String(editingRd.monthlyAmount));
      setInterestRate(String(editingRd.interestRate));
      setCompounding(editingRd.compounding || 'quarterly');
      setStartDate(editingRd.startDate);
      setEndDate(editingRd.endDate);
      setNotes(editingRd.notes || '');
    } else if (prefill) {
      const start = prefill.startDate || todayIsoDate();
      setName(prefill.name);
      setCategory(prefill.category);
      setMonthlyAmount(prefill.monthlyAmount ? String(prefill.monthlyAmount) : '');
      setInterestRate('7');
      setCompounding('quarterly');
      setStartDate(start);
      setEndDate(addMonthsToIso(start, 12));
      setNotes('');
    } else {
      const today = todayIsoDate();
      setName('');
      setCategory('');
      setMonthlyAmount('');
      setInterestRate('7');
      setCompounding('quarterly');
      setStartDate(today);
      setEndDate(addMonthsToIso(today, 12));
      setNotes('');
    }
  }, [open, editingRd, prefill]);

  const parsedMonthly = Number(monthlyAmount);
  const parsedRate = Number(interestRate);

  const preview = useMemo(
    () =>
      calculateRdMaturity({
        monthlyAmount: Number.isFinite(parsedMonthly) ? parsedMonthly : 0,
        interestRate: Number.isFinite(parsedRate) ? parsedRate : 0,
        startDate,
        endDate,
        compounding,
      }),
    [parsedMonthly, parsedRate, startDate, endDate, compounding]
  );

  const mergedCategoryOptions = useMemo(() => {
    const set = new Set<string>(categoryOptions);
    if (category) set.add(category);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [categoryOptions, category]);

  if (!open) return null;

  const investedSharePct =
    preview.maturityAmount > 0
      ? Math.round((preview.totalInvested / preview.maturityAmount) * 100)
      : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Please enter an RD name.');
      return;
    }
    if (cleanName.length > MAX_NAME_LENGTH || /[<>]/.test(cleanName)) {
      setError(`RD name must be 1-${MAX_NAME_LENGTH} characters without < or >.`);
      return;
    }
    if (!Number.isFinite(parsedMonthly) || parsedMonthly <= 0 || parsedMonthly > MAX_AMOUNT) {
      setError(`Please enter a monthly deposit between 0.01 and ${MAX_AMOUNT.toLocaleString()}.`);
      return;
    }
    if (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > MAX_INTEREST_RATE) {
      setError(`Interest rate must be between 0% and ${MAX_INTEREST_RATE}%.`);
      return;
    }
    if (!startDate || !endDate) {
      setError('Please select both a start date and an end date.');
      return;
    }
    if (endDate < startDate) {
      setError('End date must be on or after the start date.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await onSave(
        {
          name: cleanName,
          category,
          monthlyAmount: parsedMonthly,
          interestRate: parsedRate,
          compounding,
          startDate,
          endDate,
          notes: notes.trim().slice(0, MAX_NOTES_LENGTH),
        },
        editingRd?.id
      );
      onClose();
    } catch {
      // Error toast is already surfaced by parent handler.
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rd-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-lg max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 id="rd-modal-title" className="font-display text-base font-semibold text-slate-900">
              {editingRd ? 'Edit RD details' : 'Configure recurring deposit'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter tenure dates, monthly deposit, and interest rate to calculate maturity value.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="overflow-y-auto px-5 py-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label htmlFor="rd-name" className="block text-xs font-medium text-slate-700 mb-1">
                RD name
              </label>
              <input
                id="rd-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={MAX_NAME_LENGTH}
                placeholder="e.g., Rd home repairing"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C] focus:outline-none"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="rd-category" className="block text-xs font-medium text-slate-700 mb-1">
                Linked category <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <select
                id="rd-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C] focus:outline-none"
              >
                <option value="">None (standalone RD)</option>
                {mergedCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rd-monthly" className="block text-xs font-medium text-slate-700 mb-1">
                Monthly deposit
              </label>
              <input
                id="rd-monthly"
                type="number"
                min="0.01"
                step="0.01"
                max={MAX_AMOUNT}
                value={monthlyAmount}
                onChange={(e) => setMonthlyAmount(e.target.value)}
                placeholder="5000"
                className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C] focus:outline-none"
                required
              />
            </div>

            <div>
              <label htmlFor="rd-rate" className="block text-xs font-medium text-slate-700 mb-1">
                Interest rate (% p.a.)
              </label>
              <input
                id="rd-rate"
                type="number"
                min="0"
                max={MAX_INTEREST_RATE}
                step="0.05"
                value={interestRate}
                onChange={(e) => setInterestRate(e.target.value)}
                placeholder="7.0"
                className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C] focus:outline-none"
                required
              />
            </div>

            <div>
              <label htmlFor="rd-start" className="block text-xs font-medium text-slate-700 mb-1">
                Start date
              </label>
              <input
                id="rd-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C] focus:outline-none"
                required
              />
            </div>

            <div>
              <label htmlFor="rd-end" className="block text-xs font-medium text-slate-700 mb-1">
                End date (maturity)
              </label>
              <input
                id="rd-end"
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C] focus:outline-none"
                required
              />
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 mr-1">Quick tenure:</span>
              {QUICK_TENURE_MONTHS.map((m) => {
                const isSelected = preview.tenureMonths === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      if (startDate) setEndDate(addMonthsToIso(startDate, m));
                    }}
                    className={`px-2 py-1 text-[11px] font-mono rounded-md border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#ECF5F3] border-[#0D6E5C] text-[#0D6E5C] font-semibold'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {m >= 12 && m % 12 === 0 ? `${m / 12}y` : `${m}m`}
                  </button>
                );
              })}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="rd-compounding"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Interest compounding
              </label>
              <select
                id="rd-compounding"
                value={compounding}
                onChange={(e) => setCompounding(e.target.value as RdCompounding)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C] focus:outline-none"
              >
                {COMPOUNDING_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="rd-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Notes <span className="text-slate-400 font-normal">(bank name, account ref)</span>
              </label>
              <input
                id="rd-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={MAX_NOTES_LENGTH}
                placeholder="Optional note"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C] focus:outline-none"
              />
            </div>
          </div>

          {/* Live maturity calculation below inputs */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700">Maturity calculation</p>
              <span className="text-[11px] font-mono text-slate-500">
                Tenure: {preview.tenureLabel}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3 text-left">
              <div>
                <p className="text-[11px] text-slate-500">Total invested</p>
                <p className="font-mono font-tabular text-sm font-semibold text-slate-900 mt-0.5">
                  {formatCurrency(preview.totalInvested, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Est. interest</p>
                <p className="font-mono font-tabular text-sm font-semibold text-[#0D6E5C] mt-0.5">
                  +{formatCurrency(preview.interestEarned, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Amount you get</p>
                <p className="font-mono font-tabular text-sm font-bold text-slate-900 mt-0.5">
                  {formatCurrency(preview.maturityAmount, currency)}
                </p>
              </div>
            </div>

            {preview.maturityAmount > 0 && (
              <div className="space-y-1">
                <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden flex">
                  <div
                    className="h-full bg-slate-700"
                    style={{ width: `${investedSharePct}%` }}
                  />
                  <div
                    className="h-full bg-[#0D6E5C]"
                    style={{ width: `${Math.max(0, 100 - investedSharePct)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Principal {investedSharePct}%</span>
                  <span>Interest {Math.max(0, 100 - investedSharePct)}%</span>
                </div>
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : editingRd ? 'Save changes' : 'Save RD'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
