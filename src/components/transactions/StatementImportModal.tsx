import { useMemo, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, Trash2, X } from 'lucide-react';
import type { CurrencyCode, TransactionRecord } from '../../types';
import {
  ICICI_STATEMENT_DEC_2026,
  STATEMENT_META,
  type StatementImportBucket,
  type StatementImportEntry,
} from '../../data/iciciStatementDec2026';
import { formatCurrency, formatMonthLabel } from '../../lib/accounting';

interface StatementImportModalProps {
  open: boolean;
  onClose: () => void;
  existingTransactions: TransactionRecord[];
  currency: CurrencyCode;
  onImport: (
    entries: StatementImportEntry[],
    onProgress: (written: number, total: number) => void
  ) => Promise<{ imported: number; skipped: number }>;
  onRemoveImported: (
    txIds: string[],
    onProgress: (deleted: number, total: number) => void
  ) => Promise<number>;
}

const BUCKET_META: Array<{
  id: StatementImportBucket;
  label: string;
  hint: string;
  defaultChecked: boolean;
}> = [
  {
    id: 'salary',
    label: 'Salary',
    hint: 'Cognizant monthly salary credits (Jun–Nov 2026)',
    defaultChecked: true,
  },
  {
    id: 'other_income',
    label: 'Broadband, dividends & interest',
    hint: 'Company reimbursements, stock dividends, savings interest',
    defaultChecked: true,
  },
  {
    id: 'expense',
    label: 'Expenses & bills',
    hint: 'Home loan, CRED, groceries, dining, fuel, metro, health, shopping',
    defaultChecked: true,
  },
  {
    id: 'investment',
    label: 'Investments & savings',
    hint: 'Mutual fund SIPs, RD, SafeGold, equity trades, demat charges',
    defaultChecked: true,
  },
  {
    id: 'transfer',
    label: 'Self & family transfers',
    hint: 'Unchecked by default to avoid double-counting internal transfers',
    defaultChecked: false,
  },
];

export function StatementImportModal({
  open,
  onClose,
  existingTransactions,
  currency,
  onImport,
  onRemoveImported,
}: StatementImportModalProps) {
  const [selectedBuckets, setSelectedBuckets] = useState<Set<StatementImportBucket>>(
    () => new Set(BUCKET_META.filter((b) => b.defaultChecked).map((b) => b.id))
  );
  const [monthFilter, setMonthFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [confirmRemoveAll, setConfirmRemoveAll] = useState(false);
  const [error, setError] = useState('');

  const existingIds = useMemo(
    () => new Set(existingTransactions.map((t) => t.id)),
    [existingTransactions]
  );

  const statementMonths = useMemo(() => {
    const set = new Set<string>();
    for (const e of ICICI_STATEMENT_DEC_2026) {
      set.add(e.date.slice(0, 7));
    }
    return Array.from(set).sort();
  }, []);

  const scopedEntries = useMemo(() => {
    return ICICI_STATEMENT_DEC_2026.filter(
      (e) => monthFilter === 'all' || e.date.startsWith(monthFilter)
    );
  }, [monthFilter]);

  const allImportedIdsInScope = useMemo(
    () => scopedEntries.filter((e) => existingIds.has(e.id)).map((e) => e.id),
    [scopedEntries, existingIds]
  );

  const bucketStats = useMemo(() => {
    const stats: Record<
      StatementImportBucket,
      { count: number; total: number; importedIds: string[] }
    > = {
      salary: { count: 0, total: 0, importedIds: [] },
      other_income: { count: 0, total: 0, importedIds: [] },
      expense: { count: 0, total: 0, importedIds: [] },
      investment: { count: 0, total: 0, importedIds: [] },
      transfer: { count: 0, total: 0, importedIds: [] },
    };
    for (const e of scopedEntries) {
      stats[e.bucket].count += 1;
      stats[e.bucket].total += e.amount;
      if (existingIds.has(e.id)) stats[e.bucket].importedIds.push(e.id);
    }
    return stats;
  }, [scopedEntries, existingIds]);

  const selectedEntries = useMemo(
    () => scopedEntries.filter((e) => selectedBuckets.has(e.bucket)),
    [scopedEntries, selectedBuckets]
  );

  const newEntriesCount = useMemo(
    () => selectedEntries.filter((e) => !existingIds.has(e.id)).length,
    [selectedEntries, existingIds]
  );

  if (!open) return null;

  const toggleBucket = (id: StatementImportBucket) => {
    setSelectedBuckets((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirmImport = async () => {
    if (selectedEntries.length === 0) return;
    setBusy(true);
    setConfirmRemoveAll(false);
    setError('');
    setProgressLabel('Importing entries...');
    setProgress({ done: 0, total: newEntriesCount });
    try {
      await onImport(selectedEntries, (written, total) =>
        setProgress({ done: written, total })
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import statement entries.');
    } finally {
      setBusy(false);
      setProgress(null);
      setProgressLabel('');
    }
  };

  const handleRemoveIds = async (ids: string[], label: string) => {
    if (ids.length === 0) return;
    setBusy(true);
    setConfirmRemoveAll(false);
    setError('');
    setProgressLabel(label);
    setProgress({ done: 0, total: ids.length });
    try {
      await onRemoveImported(ids, (deleted, total) =>
        setProgress({ done: deleted, total })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove imported entries.');
    } finally {
      setBusy(false);
      setProgress(null);
      setProgressLabel('');
    }
  };

  const displayCurrency: CurrencyCode = 'INR';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stmt-import-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-[#0D6E5C] shrink-0" />
            <div className="min-w-0">
              <h2
                id="stmt-import-title"
                className="font-display text-base font-semibold text-slate-900 truncate"
              >
                {STATEMENT_META.label}
              </h2>
              <p className="text-xs text-slate-500">
                {STATEMENT_META.periodLabel} · {STATEMENT_META.totalCount} verified entries
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          {currency !== 'INR' && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              These amounts are in INR. Switch your currency to INR in the sidebar for ₹ formatting.
            </p>
          )}

          <div className="flex items-center justify-between gap-3">
            <label htmlFor="stmt-month" className="text-xs font-medium text-slate-700">
              Date range
            </label>
            <select
              id="stmt-month"
              value={monthFilter}
              onChange={(e) => {
                setMonthFilter(e.target.value);
                setConfirmRemoveAll(false);
              }}
              disabled={busy}
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            >
              <option value="all">All months ({STATEMENT_META.periodLabel})</option>
              {statementMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            {BUCKET_META.map((b) => {
              const st = bucketStats[b.id];
              const checked = selectedBuckets.has(b.id);
              const importedCount = st.importedIds.length;
              const allIn = st.count > 0 && importedCount === st.count;
              return (
                <div
                  key={b.id}
                  className={`p-3 rounded-lg border transition-colors ${
                    checked
                      ? 'border-[#0D6E5C]/50 bg-[#ECF5F3]/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBucket(b.id)}
                      disabled={busy}
                      className="mt-0.5 accent-[#0D6E5C] w-4 h-4 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-medium text-slate-900">
                          {b.label}{' '}
                          <span className="text-xs font-normal text-slate-500">
                            ({st.count})
                          </span>
                        </span>
                        <span
                          className={`font-mono text-xs font-semibold font-tabular whitespace-nowrap ${
                            b.id === 'salary' || b.id === 'other_income'
                              ? 'text-[#0D6E5C]'
                              : 'text-slate-700'
                          }`}
                        >
                          {formatCurrency(st.total, displayCurrency)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{b.hint}</p>
                    </div>
                  </label>
                  {importedCount > 0 && (
                    <div className="mt-2 pl-7 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#0D6E5C] inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        {allIn
                          ? `${importedCount} imported`
                          : `${importedCount} of ${st.count} already imported`}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleRemoveIds(
                            st.importedIds,
                            `Removing ${importedCount} ${b.label.toLowerCase()}...`
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Remove ({importedCount})
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-500">
            Re-running import safely skips entries already in your ledger. Account numbers, IFSC
            codes, and UPI hashes were stripped.
          </p>

          {progress && progress.total > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>{progressLabel || 'Processing...'}</span>
                <span className="font-mono font-tabular">
                  {progress.done} / {progress.total}
                </span>
              </div>
              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0D6E5C] transition-all"
                  style={{ width: `${Math.min(100, (progress.done / progress.total) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
            >
              {error}
            </p>
          )}

          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              {allImportedIdsInScope.length > 0 &&
                (confirmRemoveAll ? (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleRemoveIds(
                          allImportedIdsInScope,
                          `Removing ${allImportedIdsInScope.length} imported entries...`
                        )
                      }
                      className="px-3 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-lg cursor-pointer"
                    >
                      Confirm remove ({allImportedIdsInScope.length})
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmRemoveAll(false)}
                      className="text-xs text-slate-600 hover:underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmRemoveAll(true)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:bg-red-50 px-2.5 py-1.5 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove imported ({allImportedIdsInScope.length})
                  </button>
                ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmImport()}
                disabled={busy || newEntriesCount === 0}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {busy
                  ? 'Working...'
                  : newEntriesCount === 0
                    ? 'All selected imported'
                    : `Import ${newEntriesCount} ${newEntriesCount === 1 ? 'entry' : 'entries'}`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
