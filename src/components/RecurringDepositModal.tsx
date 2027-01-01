import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { CurrencyCode, DepositType, RdCompounding, RecurringDepositRecord } from '../types';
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
  DEPOSIT_TYPE_META,
  QUICK_TENURE_MONTHS,
  SIP_QUICK_TENURE_MONTHS,
  addMonthsToIso,
  calculateDepositMaturity,
  calculateLiveHoldingValue,
  getDepositType,
} from '../lib/recurringDeposits';
import { todayIsoDate } from '../lib/validation';
import type { MarketQuoteResult } from '../lib/marketClient';
import { MarketPriceLookup } from './investments/MarketPriceLookup';

export interface RdModalPrefill {
  depositType?: DepositType;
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

function defaultRateForType(type: DepositType): string {
  if (type === 'sip' || type === 'stock') return '12';
  return '7';
}

function defaultCompoundingForType(type: DepositType): RdCompounding {
  if (type === 'sip') return 'monthly';
  if (type === 'stock') return 'yearly';
  return 'quarterly';
}

function defaultTenureMonthsForType(type: DepositType): number {
  if (type === 'sip') return 60;
  if (type === 'stock') return 36;
  return 12;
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
  const [depositType, setDepositType] = useState<DepositType>('rd');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [monthlyAmount, setMonthlyAmount] = useState('');
  const [currentValue, setCurrentValue] = useState('');
  const [marketSymbol, setMarketSymbol] = useState('');
  const [units, setUnits] = useState('');
  const [lastMarketPrice, setLastMarketPrice] = useState<number | null>(null);
  const [lastPriceUpdatedAt, setLastPriceUpdatedAt] = useState('');
  const [priceCurrency, setPriceCurrency] = useState('');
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
      const t = getDepositType(editingRd);
      setDepositType(t);
      setName(editingRd.name);
      setCategory(editingRd.category || '');
      setMonthlyAmount(String(editingRd.monthlyAmount));
      setCurrentValue(
        typeof editingRd.currentValue === 'number' ? String(editingRd.currentValue) : ''
      );
      setMarketSymbol(editingRd.marketSymbol || '');
      setUnits(typeof editingRd.units === 'number' ? String(editingRd.units) : '');
      setLastMarketPrice(
        typeof editingRd.lastMarketPrice === 'number' ? editingRd.lastMarketPrice : null
      );
      setLastPriceUpdatedAt(editingRd.lastPriceUpdatedAt || '');
      setPriceCurrency(editingRd.priceCurrency || '');
      setInterestRate(String(editingRd.interestRate));
      setCompounding(editingRd.compounding || defaultCompoundingForType(t));
      setStartDate(editingRd.startDate);
      setEndDate(editingRd.endDate);
      setNotes(editingRd.notes || '');
    } else if (prefill) {
      const t = prefill.depositType ?? 'rd';
      const start = prefill.startDate || todayIsoDate();
      setDepositType(t);
      setName(prefill.name);
      setCategory(prefill.category);
      setMonthlyAmount(prefill.monthlyAmount ? String(prefill.monthlyAmount) : '');
      setCurrentValue('');
      setMarketSymbol('');
      setUnits('');
      setLastMarketPrice(null);
      setLastPriceUpdatedAt('');
      setPriceCurrency('');
      setInterestRate(defaultRateForType(t));
      setCompounding(defaultCompoundingForType(t));
      setStartDate(start);
      setEndDate(addMonthsToIso(start, defaultTenureMonthsForType(t)));
      setNotes('');
    } else {
      const today = todayIsoDate();
      setDepositType('rd');
      setName('');
      setCategory('');
      setMonthlyAmount('');
      setCurrentValue('');
      setMarketSymbol('');
      setUnits('');
      setLastMarketPrice(null);
      setLastPriceUpdatedAt('');
      setPriceCurrency('');
      setInterestRate('7');
      setCompounding('quarterly');
      setStartDate(today);
      setEndDate(addMonthsToIso(today, 12));
      setNotes('');
    }
  }, [open, editingRd, prefill]);

  const handleSelectType = (nextType: DepositType) => {
    if (nextType === depositType) return;
    setDepositType(nextType);
    if (!editingRd) {
      setInterestRate(defaultRateForType(nextType));
      setCompounding(defaultCompoundingForType(nextType));
      if (startDate) {
        setEndDate(addMonthsToIso(startDate, defaultTenureMonthsForType(nextType)));
      }
      if (nextType !== 'stock' && nextType !== 'sip') {
        setCurrentValue('');
        setMarketSymbol('');
        setUnits('');
        setLastMarketPrice(null);
        setLastPriceUpdatedAt('');
        setPriceCurrency('');
      }
    }
  };

  const handleUnitsChange = (nextUnitsStr: string) => {
    setUnits(nextUnitsStr);
    const parsedU = nextUnitsStr.trim() !== '' ? Number(nextUnitsStr) : NaN;
    const liveVal = calculateLiveHoldingValue(
      Number.isFinite(parsedU) ? parsedU : undefined,
      lastMarketPrice ?? undefined
    );
    if (liveVal !== undefined) {
      setCurrentValue(String(liveVal));
    }
  };

  const handleQuoteFetched = (quote: MarketQuoteResult) => {
    setMarketSymbol(quote.symbol);
    setLastMarketPrice(quote.price);
    setLastPriceUpdatedAt(quote.asOf);
    setPriceCurrency(quote.currency);
    if (!name.trim() && quote.name) {
      setName(quote.name.slice(0, MAX_NAME_LENGTH));
    }
    const parsedU = units.trim() !== '' ? Number(units) : NaN;
    const liveVal = calculateLiveHoldingValue(
      Number.isFinite(parsedU) ? parsedU : undefined,
      quote.price
    );
    if (liveVal !== undefined) {
      setCurrentValue(String(liveVal));
    }
  };

  const handleClearMarketLink = () => {
    setMarketSymbol('');
    setUnits('');
    setLastMarketPrice(null);
    setLastPriceUpdatedAt('');
    setPriceCurrency('');
  };

  const isRd = depositType === 'rd';
  const isFd = depositType === 'fd';
  const isSip = depositType === 'sip';
  const isStock = depositType === 'stock';
  const isMarketTracked = isSip || isStock;
  const typeMeta = DEPOSIT_TYPE_META[depositType];
  const parsedAmount = Number(monthlyAmount);
  const parsedRate = Number(interestRate);
  const parsedUnits =
    isMarketTracked && units.trim() !== '' && Number.isFinite(Number(units))
      ? Number(units)
      : undefined;
  const parsedCurrentValue =
    isMarketTracked && currentValue.trim() !== '' && Number.isFinite(Number(currentValue))
      ? Number(currentValue)
      : undefined;

  const preview = useMemo(
    () =>
      calculateDepositMaturity({
        depositType,
        monthlyAmount: Number.isFinite(parsedAmount) ? parsedAmount : 0,
        interestRate: Number.isFinite(parsedRate) ? parsedRate : 0,
        startDate,
        endDate,
        compounding,
        currentValue: parsedCurrentValue,
      }),
    [depositType, parsedAmount, parsedRate, startDate, endDate, compounding, parsedCurrentValue]
  );

  const mergedCategoryOptions = useMemo(() => {
    const set = new Set<string>(categoryOptions);
    if (category) set.add(category);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [categoryOptions, category]);

  if (!open) return null;

  const investedSharePct =
    preview.maturityAmount > 0
      ? Math.min(100, Math.round((preview.totalInvested / preview.maturityAmount) * 100))
      : 0;

  const quickTenures = isSip || isStock ? SIP_QUICK_TENURE_MONTHS : QUICK_TENURE_MONTHS;

  const amountLabel = isRd
    ? 'Monthly deposit'
    : isSip
      ? 'Monthly SIP amount'
      : isFd
        ? 'Principal amount'
        : 'Invested amount';

  const rateLabel = isSip || isStock ? 'Expected return (% p.a.)' : 'Interest rate (% p.a.)';

  const placeholderName = isRd
    ? 'e.g., Rd home repairing'
    : isFd
      ? 'e.g., FD Emergency Reserve'
      : isSip
        ? 'e.g., Nifty 50 Index SIP'
        : 'e.g., Equity Portfolio / TCS';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError(`Please enter a name for this ${typeMeta.shortLabel}.`);
      return;
    }
    if (cleanName.length > MAX_NAME_LENGTH || /[<>]/.test(cleanName)) {
      setError(`Name must be 1-${MAX_NAME_LENGTH} characters without < or >.`);
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > MAX_AMOUNT) {
      setError(
        `Please enter a ${amountLabel.toLowerCase()} between 0.01 and ${MAX_AMOUNT.toLocaleString()}.`
      );
      return;
    }
    if (
      isMarketTracked &&
      currentValue.trim() !== '' &&
      (!Number.isFinite(Number(currentValue)) || Number(currentValue) < 0 || Number(currentValue) > MAX_AMOUNT)
    ) {
      setError(`Current value must be between 0 and ${MAX_AMOUNT.toLocaleString()}.`);
      return;
    }
    if (
      isMarketTracked &&
      units.trim() !== '' &&
      (!Number.isFinite(Number(units)) || Number(units) < 0 || Number(units) > MAX_AMOUNT)
    ) {
      setError(`Units / shares must be between 0 and ${MAX_AMOUNT.toLocaleString()}.`);
      return;
    }
    if (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > MAX_INTEREST_RATE) {
      setError(`Rate must be between 0% and ${MAX_INTEREST_RATE}%.`);
      return;
    }
    if (!startDate || !endDate) {
      setError('Please select both a start date and an end/target date.');
      return;
    }
    if (endDate < startDate) {
      setError('End date must be on or after the start date.');
      return;
    }

    const cleanSymbol = marketSymbol.trim();
    setError(null);
    setSaving(true);
    try {
      await onSave(
        {
          depositType,
          name: cleanName,
          category,
          monthlyAmount: parsedAmount,
          interestRate: parsedRate,
          compounding,
          startDate,
          endDate,
          ...(isMarketTracked && parsedCurrentValue !== undefined
            ? { currentValue: parsedCurrentValue }
            : {}),
          ...(isMarketTracked && cleanSymbol ? { marketSymbol: cleanSymbol } : {}),
          ...(isMarketTracked && parsedUnits !== undefined ? { units: parsedUnits } : {}),
          ...(isMarketTracked && lastMarketPrice !== null ? { lastMarketPrice } : {}),
          ...(isMarketTracked && lastPriceUpdatedAt ? { lastPriceUpdatedAt } : {}),
          ...(isMarketTracked && priceCurrency ? { priceCurrency } : {}),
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
              {editingRd ? `Edit ${typeMeta.label}` : `Add ${typeMeta.label}`}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isRd
                ? 'Monthly installments compounded from start date to maturity.'
                : isFd
                  ? 'One-time lump sum deposit compounded from start date to maturity.'
                  : isSip
                    ? 'Monthly mutual fund SIP projected with annual expected returns.'
                    : 'Track invested cost, current market value (P&L), and target projection.'}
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
          {/* 4-way investment type switcher */}
          <div className="grid grid-cols-4 p-1 rounded-lg bg-slate-100 border border-slate-200/70 gap-1">
            {(['rd', 'fd', 'sip', 'stock'] as const).map((t) => {
              const active = depositType === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleSelectType(t)}
                  className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {DEPOSIT_TYPE_META[t].shortLabel}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label htmlFor="rd-name" className="block text-xs font-medium text-slate-700 mb-1">
                {typeMeta.shortLabel} name
              </label>
              <input
                id="rd-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={MAX_NAME_LENGTH}
                placeholder={placeholderName}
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
                <option value="">None (standalone)</option>
                {mergedCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rd-monthly" className="block text-xs font-medium text-slate-700 mb-1">
                {amountLabel}
              </label>
              <input
                id="rd-monthly"
                type="number"
                min="0.01"
                step="0.01"
                max={MAX_AMOUNT}
                value={monthlyAmount}
                onChange={(e) => setMonthlyAmount(e.target.value)}
                placeholder={isRd || isSip ? '5000' : '100000'}
                className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C] focus:outline-none"
                required
              />
            </div>

            {isMarketTracked ? (
              <div>
                <label htmlFor="rd-current" className="block text-xs font-medium text-slate-700 mb-1">
                  Current value <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  id="rd-current"
                  type="number"
                  min="0"
                  step="0.01"
                  max={MAX_AMOUNT}
                  value={currentValue}
                  onChange={(e) => setCurrentValue(e.target.value)}
                  placeholder="Auto-fills from live price"
                  className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C] focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="rd-rate" className="block text-xs font-medium text-slate-700 mb-1">
                  {rateLabel}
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
            )}

            {isMarketTracked && (
              <>
                <div className="sm:col-span-2">
                  <label htmlFor="rd-rate" className="block text-xs font-medium text-slate-700 mb-1">
                    {rateLabel}
                  </label>
                  <input
                    id="rd-rate"
                    type="number"
                    min="0"
                    max={MAX_INTEREST_RATE}
                    step="0.05"
                    value={interestRate}
                    onChange={(e) => setInterestRate(e.target.value)}
                    placeholder="12.0"
                    className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg text-slate-900 focus:border-[#0D6E5C] focus:outline-none"
                    required
                  />
                </div>

                <MarketPriceLookup
                  assetType={isSip ? 'sip' : 'stock'}
                  symbol={marketSymbol}
                  units={units}
                  lastMarketPrice={lastMarketPrice}
                  lastPriceUpdatedAt={lastPriceUpdatedAt}
                  priceCurrency={priceCurrency}
                  onChangeSymbol={setMarketSymbol}
                  onChangeUnits={handleUnitsChange}
                  onQuoteFetched={handleQuoteFetched}
                  onClearMarketLink={handleClearMarketLink}
                />
              </>
            )}

            <div>
              <label htmlFor="rd-start" className="block text-xs font-medium text-slate-700 mb-1">
                {isStock ? 'Buy / start date' : 'Start date'}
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
                {isSip || isStock ? 'Target / end date' : 'End date (maturity)'}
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
              {quickTenures.map((m) => {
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

            {!isSip && (
              <div className="sm:col-span-2">
                <label
                  htmlFor="rd-compounding"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  {isStock ? 'Projection compounding' : 'Interest compounding'}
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
            )}

            <div className="sm:col-span-2">
              <label htmlFor="rd-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Notes{' '}
                <span className="text-slate-400 font-normal">
                  ({isStock ? 'broker, ticker, demat' : isSip ? 'AMC, folio no.' : 'bank name, account ref'})
                </span>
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

          {/* Live calculation below inputs */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700">
                {isMarketTracked && preview.hasActualCurrentValue
                  ? 'Current P&L & projection'
                  : isMarketTracked
                    ? `${typeMeta.shortLabel} projected returns`
                    : `${typeMeta.shortLabel} maturity calculation`}
              </p>
              <span className="text-[11px] font-mono text-slate-500">
                Tenure: {preview.tenureLabel}
              </span>
            </div>

            {isMarketTracked && preview.hasActualCurrentValue ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-3 text-left">
                  <div>
                    <p className="text-[11px] text-slate-500">
                      {isSip ? 'Invested so far' : 'Invested'}
                    </p>
                    <p className="font-mono font-tabular text-sm font-semibold text-slate-900 mt-0.5">
                      {formatCurrency(preview.investedToDate, currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Unrealized P&amp;L</p>
                    <p
                      className={`font-mono font-tabular text-sm font-semibold mt-0.5 ${
                        preview.actualGainLoss >= 0 ? 'text-[#0D6E5C]' : 'text-red-600'
                      }`}
                    >
                      {preview.actualGainLoss >= 0 ? '+' : ''}
                      {formatCurrency(preview.actualGainLoss, currency)}
                      <span className="block text-[10px] font-normal">
                        ({preview.actualGainLossPct >= 0 ? '+' : ''}
                        {preview.actualGainLossPct.toFixed(1)}%)
                      </span>
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Current value</p>
                    <p className="font-mono font-tabular text-sm font-bold text-slate-900 mt-0.5">
                      {formatCurrency(preview.estimatedCurrentValue, currency)}
                    </p>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-xs">
                  <span className="text-slate-500">
                    Projected target value ({parsedRate || 0}% p.a.)
                  </span>
                  <span className="font-mono font-tabular font-semibold text-slate-800">
                    {formatCurrency(preview.maturityAmount, currency)}
                  </span>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-3 text-left">
                  <div>
                    <p className="text-[11px] text-slate-500">
                      {isFd || isStock ? 'Invested' : 'Total invested'}
                    </p>
                    <p className="font-mono font-tabular text-sm font-semibold text-slate-900 mt-0.5">
                      {formatCurrency(preview.totalInvested, currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">
                      {isSip || isStock ? 'Est. returns' : 'Est. interest'}
                    </p>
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
                      <span>Invested {investedSharePct}%</span>
                      <span>Returns {Math.max(0, 100 - investedSharePct)}%</span>
                    </div>
                  </div>
                )}
              </>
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
              {saving ? 'Saving...' : editingRd ? 'Save changes' : `Save ${typeMeta.shortLabel}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
