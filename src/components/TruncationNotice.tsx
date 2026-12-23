import { AlertCircle, X } from 'lucide-react';
import type { TruncationItem } from '../hooks/usePersonalData';

interface TruncationNoticeProps {
  items: TruncationItem[];
  onDismiss: () => void;
}

export function TruncationNotice({ items, onDismiss }: TruncationNoticeProps) {
  if (items.length === 0) return null;

  const summary = items
    .map((item) => `${item.label} (${item.limit.toLocaleString()} limit)`)
    .join(', ');

  return (
    <div
      role="status"
      className="mb-6 flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="font-medium">Some older records may not be loaded</p>
          <p className="text-xs text-amber-900/80 mt-0.5">
            Reached the real-time listener limit for: {summary}. Export or archive older entries if totals look incomplete.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss limit notice"
        className="p-1 text-amber-700 hover:bg-amber-100 rounded-md shrink-0 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
