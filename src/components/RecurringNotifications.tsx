import { useEffect, useRef, useState } from 'react';
import { Bell, Check, CheckCheck, Repeat, X } from 'lucide-react';
import type { CurrencyCode, RecurringRuleRecord } from '../types';
import { formatCurrency, formatDisplayDate } from '../lib/accounting';
import { recurringFrequencyLabel } from '../lib/validation';

interface RecurringNotificationBellProps {
  pendingRules: RecurringRuleRecord[];
  currency: CurrencyCode;
  busyRuleId: string | null;
  approvingAll: boolean;
  onApprove: (rule: RecurringRuleRecord) => Promise<void>;
  onDeny: (rule: RecurringRuleRecord) => Promise<void>;
  onApproveAll: () => Promise<void>;
  onOpenRecurring: () => void;
}

export function RecurringNotificationBell({
  pendingRules,
  currency,
  busyRuleId,
  approvingAll,
  onApprove,
  onDeny,
  onApproveAll,
  onOpenRecurring,
}: RecurringNotificationBellProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const count = pendingRules.length;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={
          count > 0
            ? `${count} recurring ${count === 1 ? 'entry' : 'entries'} awaiting approval`
            : 'Recurring notifications'
        }
        aria-expanded={open}
        className={`relative inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors cursor-pointer ${
          count > 0
            ? 'border-[#0D6E5C]/30 bg-[#ECF5F3] text-[#0D6E5C] hover:bg-[#DFEEEB]'
            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        <Bell className="w-4 h-4" />
        {count > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center text-[10px] font-mono font-semibold text-white bg-[#0D6E5C] rounded-full border-2 border-white leading-none">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Recurring approval notifications"
          className="fixed sm:absolute right-4 sm:right-0 top-14 sm:top-11 z-40 w-[calc(100vw-2rem)] sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recurring approvals</h2>
              <p className="text-xs text-slate-500">
                {count === 0
                  ? 'All caught up'
                  : `${count} due ${count === 1 ? 'entry needs' : 'entries need'} your review`}
              </p>
            </div>
            {count > 1 && (
              <button
                type="button"
                disabled={approvingAll || busyRuleId !== null}
                onClick={() => void onApproveAll()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#DFEEEB] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {approvingAll ? 'Approving...' : 'Approve all'}
              </button>
            )}
          </div>

          {count === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-sm font-medium text-slate-700">No pending recurring entries</p>
              <p className="text-xs text-slate-500 mt-1">
                Due bills and income will appear here for you to approve or deny.
              </p>
            </div>
          ) : (
            <ul className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {pendingRules.map((rule) => {
                const isIncome = rule.type === 'income';
                const isBusy = busyRuleId === rule.id || approvingAll;
                const targetLabel =
                  rule.targetType === 'joint'
                    ? rule.targetAccountName || 'Joint Account'
                    : 'Personal ledger';
                return (
                  <li key={rule.id} className="px-4 py-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{rule.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {rule.category} · {recurringFrequencyLabel(rule.frequency)} · {targetLabel}
                        </p>
                        <p className="text-xs text-slate-500 font-mono mt-0.5">
                          Due {formatDisplayDate(rule.nextDueDate)}
                        </p>
                      </div>
                      <p
                        className={`text-sm font-mono font-tabular font-semibold whitespace-nowrap shrink-0 ${
                          isIncome ? 'text-[#0D6E5C]' : 'text-slate-900'
                        }`}
                      >
                        {isIncome
                          ? `+${formatCurrency(rule.amount, currency)}`
                          : formatCurrency(rule.amount, currency)}
                      </p>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onDeny(rule)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:text-red-700 hover:border-red-200 disabled:opacity-50 rounded-md transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Deny
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onApprove(rule)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-50 rounded-md transition-colors cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenRecurring();
              }}
              className="text-xs font-medium text-[#0D6E5C] hover:underline cursor-pointer"
            >
              Manage recurring rules
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface RecurringApprovalBannerProps {
  pendingRules: RecurringRuleRecord[];
  currency: CurrencyCode;
  busyRuleId: string | null;
  approvingAll: boolean;
  onApprove: (rule: RecurringRuleRecord) => Promise<void>;
  onDeny: (rule: RecurringRuleRecord) => Promise<void>;
  onApproveAll: () => Promise<void>;
  onOpenRecurring: () => void;
  onDismiss: () => void;
}

export function RecurringApprovalBanner({
  pendingRules,
  currency,
  busyRuleId,
  approvingAll,
  onApprove,
  onDeny,
  onApproveAll,
  onOpenRecurring,
  onDismiss,
}: RecurringApprovalBannerProps) {
  if (pendingRules.length === 0) return null;

  const single = pendingRules.length === 1 ? pendingRules[0] : null;
  const isBusy = approvingAll || (single ? busyRuleId === single.id : busyRuleId !== null);

  return (
    <div
      role="status"
      className="mb-6 bg-[#ECF5F3] border border-[#0D6E5C]/25 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-3 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-white border border-[#0D6E5C]/20 text-[#0D6E5C] flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
          <Repeat className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          {single ? (
            <>
              <p className="text-sm font-medium text-slate-900">
                Recurring {single.type === 'income' ? 'income' : 'expense'} ready for approval:{' '}
                <span className="font-semibold">{single.title}</span>{' '}
                <span className="font-mono font-tabular text-[#0D6E5C]">
                  {single.type === 'income'
                    ? `+${formatCurrency(single.amount, currency)}`
                    : formatCurrency(single.amount, currency)}
                </span>
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                Due {formatDisplayDate(single.nextDueDate)} · {single.category} ·{' '}
                {single.targetType === 'joint'
                  ? single.targetAccountName || 'Joint Account'
                  : 'Personal ledger'}
                . Approve to add it or deny to skip this cycle.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-slate-900">
                {pendingRules.length} recurring entries are waiting for your approval
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                Nothing is added until you approve it. Deny any entry to skip this cycle.
              </p>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 justify-end">
        {single ? (
          <>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void onDeny(single)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:text-red-700 hover:border-red-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Deny
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void onApprove(single)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Approve
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onOpenRecurring}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              Review
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void onApproveAll()}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              {approvingAll ? 'Approving...' : 'Approve all'}
            </button>
          </>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss reminder banner"
          className="p-1.5 text-slate-500 hover:text-slate-800 rounded-md transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
