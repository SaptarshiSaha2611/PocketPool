import type { RecurringFrequency } from '../../types';
import { advanceRecurringDate, RECURRING_FREQUENCIES } from '../../lib/validation';
import { formatDisplayDate } from '../../lib/accounting';

interface RecurringToggleSectionProps {
  enabled: boolean;
  onToggle: () => void;
  frequency: RecurringFrequency;
  onChangeFrequency: (freq: RecurringFrequency) => void;
  date: string;
  description: string;
  borderClassName?: string;
}

export function RecurringToggleSection({
  enabled,
  onToggle,
  frequency,
  onChangeFrequency,
  date,
  description,
  borderClassName = 'pt-4 border-t border-slate-100',
}: RecurringToggleSectionProps) {
  return (
    <div className={`${borderClassName} space-y-3`}>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-slate-900">Repeat automatically</p>
          <p className="text-xs text-slate-500">{description}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={onToggle}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
            enabled ? 'bg-[#0D6E5C]' : 'bg-slate-200'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              enabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {enabled && (
        <div className="space-y-2 bg-slate-50/80 p-3.5 rounded-lg border border-slate-200/80">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {RECURRING_FREQUENCIES.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeFrequency(opt.value)}
                className={`py-1.5 px-2 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  frequency === opt.value
                    ? 'border-[#0D6E5C] bg-[#ECF5F3] text-[#0D6E5C]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-600">
            Saves today and automatically adds again on{' '}
            <span className="font-mono font-medium text-slate-900">
              {formatDisplayDate(
                advanceRecurringDate(date, frequency, Number(date.slice(8, 10)) || 1)
              )}
            </span>
            .
          </p>
        </div>
      )}
    </div>
  );
}
