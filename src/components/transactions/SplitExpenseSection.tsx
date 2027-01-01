import { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import type { CurrencyCode, GroupRecord, SplitEntry } from '../../types';
import { formatCurrency } from '../../lib/accounting';
import { roundMoney } from '../../lib/validation';

export interface SplitParticipant {
  memberId: string;
  memberName: string;
  memberEmail: string;
  isSelf: boolean;
}

export type QuickSplitPreset =
  | 'you_paid_equal'
  | 'you_owed_full'
  | 'other_paid_equal'
  | 'other_owed_full';

interface SplitExpenseSectionProps {
  isShared: boolean;
  onToggleShared: () => void;
  groups: GroupRecord[];
  selectedGroupId: string;
  onChangeGroup: (groupId: string) => void;
  paidByMemberId: string;
  onChangePayer: (memberId: string) => void;
  splitMethod: 'equal' | 'exact' | 'percentage';
  onChangeSplitMethod: (method: 'equal' | 'exact' | 'percentage') => void;
  availableParticipants: SplitParticipant[];
  includedIds: string[];
  onToggleParticipant: (memberId: string) => void;
  computedSplits: SplitEntry[];
  exactAmounts: Record<string, string>;
  onChangeExactAmount: (memberId: string, val: string) => void;
  percentages: Record<string, string>;
  onChangePercentage: (memberId: string, val: string) => void;
  onApplyQuickSplit?: (preset: QuickSplitPreset, otherMemberId: string) => void;
  amountNum: number;
  previewCashOutflow: number;
  previewPersonalShare: number;
  previewIouDelta: number;
  currency: CurrencyCode;
}

export function SplitExpenseSection({
  isShared,
  onToggleShared,
  groups,
  selectedGroupId,
  onChangeGroup,
  paidByMemberId,
  onChangePayer,
  splitMethod,
  onChangeSplitMethod,
  availableParticipants,
  includedIds,
  onToggleParticipant,
  computedSplits,
  exactAmounts,
  onChangeExactAmount,
  percentages,
  onChangePercentage,
  onApplyQuickSplit,
  amountNum,
  previewCashOutflow,
  previewPersonalShare,
  previewIouDelta,
  currency,
}: SplitExpenseSectionProps) {
  const [showQuickPicker, setShowQuickPicker] = useState(false);
  const [showAdvancedEditor, setShowAdvancedEditor] = useState(false);
  const splitSum = roundMoney(computedSplits.reduce((acc, s) => acc + s.amount, 0));

  const selfParticipant = availableParticipants.find((p) => p.isSelf);
  const otherParticipants = availableParticipants.filter((p) => !p.isSelf);
  const isTwoPersonContext = Boolean(selfParticipant) && otherParticipants.length === 1;
  const singleOther = isTwoPersonContext ? otherParticipants[0] : null;

  const currentPreset = useMemo<QuickSplitPreset | null>(() => {
    if (!singleOther || !selfParticipant) return null;
    const paidBySelf = paidByMemberId === 'self';
    const selfSplit = computedSplits.find((s) => s.isSelf);
    const otherSplit = computedSplits.find((s) => !s.isSelf);

    if (splitMethod === 'equal' && includedIds.length === 2) {
      return paidBySelf ? 'you_paid_equal' : 'other_paid_equal';
    }
    if (splitMethod === 'exact' && includedIds.length === 2 && amountNum > 0) {
      if (paidBySelf && (selfSplit?.amount ?? -1) <= 0.005 && Math.abs((otherSplit?.amount ?? 0) - amountNum) <= 0.02) {
        return 'you_owed_full';
      }
      if (!paidBySelf && (otherSplit?.amount ?? -1) <= 0.005 && Math.abs((selfSplit?.amount ?? 0) - amountNum) <= 0.02) {
        return 'other_owed_full';
      }
    }
    return null;
  }, [singleOther, selfParticipant, paidByMemberId, splitMethod, includedIds, computedSplits, amountNum]);

  const summaryLabel = useMemo(() => {
    const payer = availableParticipants.find((p) => p.memberId === paidByMemberId);
    const payerLabel = payer?.isSelf ? 'you' : payer?.memberName || 'you';
    if (currentPreset === 'you_owed_full') return 'You are owed the full amount.';
    if (currentPreset === 'other_owed_full' && singleOther) {
      return `${singleOther.memberName} is owed the full amount.`;
    }
    if (splitMethod === 'equal') {
      return `Paid by ${payerLabel} and split equally.`;
    }
    if (splitMethod === 'percentage') {
      return `Paid by ${payerLabel} and split by %.`;
    }
    return `Paid by ${payerLabel} and split by exact amounts.`;
  }, [availableParticipants, paidByMemberId, currentPreset, singleOther, splitMethod]);

  const halfAmount = amountNum > 0 ? roundMoney(amountNum / 2) : 0;

  return (
    <div className="pt-4 border-t border-slate-100 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-slate-900">Split this expense</p>
          <p className="text-xs text-slate-500">Counts only your personal share toward budgets</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={isShared}
          onClick={onToggleShared}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
            isShared ? 'bg-[#0D6E5C]' : 'bg-slate-200'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              isShared ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {isShared && (
        <div className="space-y-4 bg-slate-50/80 p-4 rounded-lg border border-slate-200/80">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tx-group" className="block text-xs font-medium text-slate-700 mb-1">
                Group
              </label>
              <select
                id="tx-group"
                value={selectedGroupId}
                onChange={(e) => {
                  onChangeGroup(e.target.value);
                  setShowQuickPicker(false);
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              >
                <option value="">Direct split (no group)</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tx-payer" className="block text-xs font-medium text-slate-700 mb-1">
                Paid by
              </label>
              <select
                id="tx-payer"
                value={paidByMemberId}
                onChange={(e) => onChangePayer(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              >
                {availableParticipants.map((p) => (
                  <option key={p.memberId} value={p.memberId}>
                    {p.isSelf ? `${p.memberName} (You)` : p.memberName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Splitwise-style tappable split summary button */}
          {singleOther && onApplyQuickSplit ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowQuickPicker((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:border-[#0D6E5C] rounded-lg transition-colors cursor-pointer"
              >
                <span className="truncate">{summaryLabel}</span>
                {showQuickPicker ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                )}
              </button>

              {showQuickPicker && (
                <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-50/80">
                    <p className="text-xs font-semibold text-slate-600">
                      How was this expense split?
                    </p>
                  </div>
                  {(
                    [
                      {
                        key: 'you_paid_equal' as const,
                        title: 'You paid, split equally.',
                        sub:
                          amountNum > 0
                            ? `${singleOther.memberName} owes you ${formatCurrency(halfAmount, currency)}`
                            : `${singleOther.memberName} owes you half`,
                        tone: 'positive',
                      },
                      {
                        key: 'you_owed_full' as const,
                        title: 'You are owed the full amount.',
                        sub:
                          amountNum > 0
                            ? `${singleOther.memberName} owes you ${formatCurrency(amountNum, currency)}`
                            : `${singleOther.memberName} owes you the full amount`,
                        tone: 'positive',
                      },
                      {
                        key: 'other_paid_equal' as const,
                        title: `${singleOther.memberName} paid, split equally.`,
                        sub:
                          amountNum > 0
                            ? `You owe ${singleOther.memberName} ${formatCurrency(halfAmount, currency)}`
                            : `You owe ${singleOther.memberName} half`,
                        tone: 'negative',
                      },
                      {
                        key: 'other_owed_full' as const,
                        title: `${singleOther.memberName} is owed the full amount.`,
                        sub:
                          amountNum > 0
                            ? `You owe ${singleOther.memberName} ${formatCurrency(amountNum, currency)}`
                            : `You owe ${singleOther.memberName} the full amount`,
                        tone: 'negative',
                      },
                    ] as const
                  ).map((opt) => {
                    const active = currentPreset === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          onApplyQuickSplit(opt.key, singleOther.memberId);
                          setShowQuickPicker(false);
                          setShowAdvancedEditor(false);
                        }}
                        className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors cursor-pointer ${
                          active ? 'bg-[#ECF5F3]/60' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">{opt.title}</p>
                          <p
                            className={`text-xs font-mono font-tabular mt-0.5 ${
                              opt.tone === 'positive' ? 'text-[#0D6E5C]' : 'text-red-700'
                            }`}
                          >
                            {opt.sub}
                          </p>
                        </div>
                        {active && <Check className="w-4 h-4 text-[#0D6E5C] shrink-0" />}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickPicker(false);
                      setShowAdvancedEditor(true);
                    }}
                    className="w-full px-3.5 py-2.5 text-center text-xs font-medium text-[#0D6E5C] hover:bg-slate-50 cursor-pointer"
                  >
                    More options (custom exact / % split)
                  </button>
                </div>
              )}
            </div>
          ) : null}

          {(!singleOther || !onApplyQuickSplit || showAdvancedEditor) && (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">Split method</span>
                <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
                  {(['equal', 'exact', 'percentage'] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => onChangeSplitMethod(method)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer capitalize ${
                        splitMethod === method
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {method === 'percentage' ? '%' : method}
                    </button>
                  ))}
                </div>
              </div>

              {availableParticipants.length < 2 ? (
                <p className="text-xs text-amber-800">
                  Add a friend in Friends or create a group with members first to split this bill.
                </p>
              ) : (
                <div className="space-y-2">
                  {availableParticipants.map((p) => {
                    const checked = includedIds.includes(p.memberId);
                    const splitRow = computedSplits.find((s) => s.memberId === p.memberId);
                    return (
                      <div
                        key={p.memberId}
                        className="flex items-center justify-between gap-3 py-1.5 border-b border-slate-200/60 last:border-b-0"
                      >
                        <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => onToggleParticipant(p.memberId)}
                            className="w-4 h-4 accent-[#0D6E5C] rounded"
                          />
                          <span className="truncate">
                            {p.isSelf ? `${p.memberName} (You)` : p.memberName}
                          </span>
                        </label>

                        {checked && splitMethod === 'equal' && (
                          <span className="font-mono text-xs font-tabular text-slate-700 shrink-0">
                            {formatCurrency(splitRow?.amount ?? 0, currency)}
                          </span>
                        )}

                        {checked && splitMethod === 'exact' && (
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0.00"
                            value={exactAmounts[p.memberId] ?? ''}
                            onChange={(e) => onChangeExactAmount(p.memberId, e.target.value)}
                            className="w-24 px-2 py-1 text-right text-xs font-mono font-tabular bg-white border border-slate-200 rounded focus:border-[#0D6E5C]"
                          />
                        )}

                        {checked && splitMethod === 'percentage' && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              max="100"
                              placeholder="0"
                              value={percentages[p.memberId] ?? ''}
                              onChange={(e) => onChangePercentage(p.memberId, e.target.value)}
                              className="w-16 px-2 py-1 text-right text-xs font-mono font-tabular bg-white border border-slate-200 rounded focus:border-[#0D6E5C]"
                            />
                            <span className="text-xs text-slate-500">%</span>
                            <span className="font-mono text-xs font-tabular text-slate-500 w-16 text-right">
                              {formatCurrency(splitRow?.amount ?? 0, currency)}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {amountNum > 0 && splitMethod === 'exact' && (
                    <div className="flex items-center justify-between pt-1 text-xs">
                      <span className="text-slate-500">Allocated sum</span>
                      <span
                        className={`font-mono font-tabular ${
                          Math.abs(splitSum - amountNum) <= 0.02 ? 'text-[#0D6E5C]' : 'text-red-700'
                        }`}
                      >
                        {formatCurrency(splitSum, currency)} / {formatCurrency(amountNum, currency)}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {amountNum > 0 && (
            <div className="pt-3 border-t border-slate-200 grid grid-cols-3 gap-2 text-xs">
              <div>
                <span className="block text-slate-500">Cash outflow</span>
                <span className="font-mono font-tabular font-medium text-slate-900">
                  {formatCurrency(previewCashOutflow, currency)}
                </span>
              </div>
              <div>
                <span className="block text-slate-500">Budget share</span>
                <span className="font-mono font-tabular font-medium text-slate-900">
                  {formatCurrency(previewPersonalShare, currency)}
                </span>
              </div>
              <div>
                <span className="block text-slate-500">IOU impact</span>
                <span
                  className={`font-mono font-tabular font-medium ${
                    previewIouDelta > 0.005
                      ? 'text-[#0D6E5C]'
                      : previewIouDelta < -0.005
                        ? 'text-red-700'
                        : 'text-slate-700'
                  }`}
                >
                  {previewIouDelta > 0.005
                    ? `+${formatCurrency(previewIouDelta, currency)}`
                    : previewIouDelta < -0.005
                      ? `-${formatCurrency(Math.abs(previewIouDelta), currency)}`
                      : formatCurrency(0, currency)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
