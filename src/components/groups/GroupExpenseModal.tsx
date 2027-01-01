import { useEffect, useMemo, useState } from 'react';
import { Calendar, Check, ChevronDown, StickyNote, X } from 'lucide-react';
import type {
  CurrencyCode,
  GroupMemberRecord,
  GroupRecord,
  SplitEntry,
  SplitMethod,
  TransactionCategory,
  TransactionRecord,
} from '../../types';
import {
  CURRENCIES,
  distributeEqualSplits,
  distributePercentSplits,
  EXPENSE_CATEGORIES,
  MAX_AMOUNT,
  MAX_SPLITS,
  roundMoney,
  todayIsoDate,
  validateSplits,
} from '../../lib/validation';
import { formatCurrency } from '../../lib/accounting';
import type { TransactionInput } from '../../lib/firestoreService';
import { getExpenseCategoryTile, getGroupTypeMeta } from './groupIcons';

interface GroupExpenseModalProps {
  open: boolean;
  group: GroupRecord;
  members: GroupMemberRecord[];
  currency: CurrencyCode;
  selfName: string;
  editingTx?: TransactionRecord | null;
  onClose: () => void;
  onSave: (input: TransactionInput, editingTx?: TransactionRecord | null) => Promise<void>;
}

interface Participant {
  memberId: string;
  memberName: string;
  memberEmail: string;
  isSelf: boolean;
}

export function GroupExpenseModal({
  open,
  group,
  members,
  currency,
  selfName,
  editingTx,
  onClose,
  onSave,
}: GroupExpenseModalProps) {
  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [category, setCategory] = useState<TransactionCategory>('Other');
  const [date, setDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [showNotes, setShowNotes] = useState(false);

  const [paidByMemberId, setPaidByMemberId] = useState('self');
  const [splitMethod, setSplitMethod] = useState<'equal' | 'exact' | 'percentage'>('equal');
  const [includedIds, setIncludedIds] = useState<string[]>(['self']);
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>({});
  const [percentages, setPercentages] = useState<Record<string, string>>({});
  const [fullOwedMode, setFullOwedMode] = useState<'none' | 'you_owed_full' | 'other_owed_full'>('none');

  const [panel, setPanel] = useState<'none' | 'split' | 'custom_split' | 'categories'>('none');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const participants = useMemo<Participant[]>(
    () =>
      members.length > 0
        ? members.map((m) => ({
            memberId: m.isSelf ? 'self' : m.id,
            memberName: m.isSelf ? selfName : m.name,
            memberEmail: (m.email || '').trim().toLowerCase(),
            isSelf: m.isSelf,
          }))
        : [{ memberId: 'self', memberName: selfName, memberEmail: '', isSelf: true }],
    [members, selfName]
  );

  useEffect(() => {
    if (!open) return;
    setError('');
    setPanel('none');

    if (editingTx) {
      setTitle(editingTx.title);
      setAmountStr(String(editingTx.amount));
      setCategory(editingTx.category);
      setDate(editingTx.date);
      setNotes(editingTx.notes || '');
      setShowNotes(Boolean(editingTx.notes));
      setFullOwedMode('none');
      setSplitMethod(
        editingTx.splitMethod === 'exact' || editingTx.splitMethod === 'percentage'
          ? editingTx.splitMethod
          : 'equal'
      );

      const resolveKey = (rawId: string, rawEmail?: string, isSelf?: boolean) => {
        if (isSelf || rawId === 'self') return 'self';
        const emailLower = (rawEmail || (rawId.includes('@') ? rawId : '')).trim().toLowerCase();
        const matched = members.find(
          (m) =>
            m.id === rawId || (emailLower && (m.email || '').trim().toLowerCase() === emailLower)
        );
        return matched ? (matched.isSelf ? 'self' : matched.id) : rawId;
      };

      setPaidByMemberId(
        resolveKey(
          editingTx.paidByMemberId || 'self',
          editingTx.paidByMemberEmail,
          editingTx.paidByMemberId === 'self'
        )
      );

      if (editingTx.splits.length > 0) {
        const resolvedKeys = editingTx.splits.map((s) =>
          resolveKey(s.memberId, s.memberEmail, s.isSelf)
        );
        setIncludedIds(resolvedKeys);
        const ex: Record<string, string> = {};
        const pct: Record<string, string> = {};
        editingTx.splits.forEach((s, idx) => {
          const key = resolvedKeys[idx];
          ex[key] = String(s.amount);
          pct[key] =
            editingTx.amount > 0 ? String(roundMoney((s.amount / editingTx.amount) * 100)) : '0';
        });
        setExactAmounts(ex);
        setPercentages(pct);
      } else {
        setIncludedIds(participants.map((p) => p.memberId).slice(0, MAX_SPLITS));
        setExactAmounts({});
        setPercentages({});
      }
      return;
    }

    setTitle('');
    setAmountStr('');
    setCategory('Other');
    setDate(todayIsoDate());
    setNotes('');
    setShowNotes(false);
    setPaidByMemberId('self');
    setSplitMethod(group.defaultSplit || 'equal');
    setFullOwedMode('none');
    setIncludedIds(participants.map((p) => p.memberId).slice(0, MAX_SPLITS));
    setExactAmounts({});
    setPercentages({});
    // Intentionally omit members/participants so live snapshots don't reset user edits mid-entry
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingTx, group.id]);

  const activeParticipants = useMemo(
    () => participants.filter((p) => includedIds.includes(p.memberId)).slice(0, MAX_SPLITS),
    [participants, includedIds]
  );

  const amountNum = useMemo(() => {
    const parsed = parseFloat(amountStr);
    return Number.isFinite(parsed) && parsed > 0 ? roundMoney(parsed) : 0;
  }, [amountStr]);

  const computedSplits = useMemo<SplitEntry[]>(() => {
    if (amountNum <= 0 || activeParticipants.length === 0) return [];
    if (splitMethod === 'equal') {
      return distributeEqualSplits(amountNum, activeParticipants);
    }
    if (splitMethod === 'exact') {
      if (fullOwedMode === 'you_owed_full' && activeParticipants.length === 2) {
        return activeParticipants.map((p) => ({
          memberId: p.memberId,
          memberName: p.memberName,
          isSelf: p.isSelf,
          amount: p.isSelf ? 0 : amountNum,
        }));
      }
      if (fullOwedMode === 'other_owed_full' && activeParticipants.length === 2) {
        return activeParticipants.map((p) => ({
          memberId: p.memberId,
          memberName: p.memberName,
          isSelf: p.isSelf,
          amount: p.isSelf ? amountNum : 0,
        }));
      }
      return activeParticipants.map((p) => ({
        memberId: p.memberId,
        memberName: p.memberName,
        isSelf: p.isSelf,
        amount: roundMoney(Math.max(0, parseFloat(exactAmounts[p.memberId] || '0') || 0)),
      }));
    }
    return distributePercentSplits(
      amountNum,
      activeParticipants.map((p) => ({
        ...p,
        percent: Math.max(0, parseFloat(percentages[p.memberId] || '0') || 0),
      }))
    );
  }, [amountNum, activeParticipants, splitMethod, fullOwedMode, exactAmounts, percentages]);

  const otherParticipants = participants.filter((p) => !p.isSelf);
  const singleOther = otherParticipants.length === 1 ? otherParticipants[0] : null;

  const currentPreset = useMemo(() => {
    if (!singleOther) return null;
    const paidBySelf = paidByMemberId === 'self';
    const selfSplit = computedSplits.find((s) => s.isSelf);
    const otherSplit = computedSplits.find((s) => !s.isSelf);

    if (splitMethod === 'equal' && includedIds.length === 2) {
      return paidBySelf ? 'you_paid_equal' : 'other_paid_equal';
    }
    if (splitMethod === 'exact' && includedIds.length === 2) {
      if (fullOwedMode === 'you_owed_full') return 'you_owed_full';
      if (fullOwedMode === 'other_owed_full') return 'other_owed_full';
      if (amountNum > 0) {
        if (
          paidBySelf &&
          (selfSplit?.amount ?? -1) <= 0.005 &&
          Math.abs((otherSplit?.amount ?? 0) - amountNum) <= 0.02
        ) {
          return 'you_owed_full';
        }
        if (
          !paidBySelf &&
          (otherSplit?.amount ?? -1) <= 0.005 &&
          Math.abs((selfSplit?.amount ?? 0) - amountNum) <= 0.02
        ) {
          return 'other_owed_full';
        }
      }
    }
    return null;
  }, [singleOther, paidByMemberId, splitMethod, includedIds, computedSplits, fullOwedMode, amountNum]);

  const splitSummaryText = useMemo(() => {
    const payer = participants.find((p) => p.memberId === paidByMemberId);
    const payerLabel = payer?.isSelf ? 'you' : payer?.memberName || 'you';
    if (currentPreset === 'you_owed_full') return 'You are owed the full amount.';
    if (currentPreset === 'other_owed_full' && singleOther) {
      return `${singleOther.memberName} is owed the full amount.`;
    }
    if (splitMethod === 'equal') return `Paid by ${payerLabel} and split equally.`;
    if (splitMethod === 'percentage') return `Paid by ${payerLabel} and split by %.`;
    return `Paid by ${payerLabel} and split by exact amounts.`;
  }, [participants, paidByMemberId, currentPreset, singleOther, splitMethod]);

  if (!open) return null;

  const currencySymbol = CURRENCIES.find((c) => c.code === currency)?.symbol ?? currency;
  const catTile = getExpenseCategoryTile(category, false);
  const CatIcon = catTile.icon;
  const groupMeta = getGroupTypeMeta(group.category);
  const GroupIcon = groupMeta.icon;
  const halfAmount = amountNum > 0 ? roundMoney(amountNum / 2) : 0;
  const splitSum = roundMoney(computedSplits.reduce((acc, s) => acc + s.amount, 0));

  const applyPreset = (
    preset: 'you_paid_equal' | 'you_owed_full' | 'other_paid_equal' | 'other_owed_full'
  ) => {
    if (!singleOther) return;
    setIncludedIds(['self', singleOther.memberId]);
    if (preset === 'you_paid_equal') {
      setPaidByMemberId('self');
      setSplitMethod('equal');
      setFullOwedMode('none');
    } else if (preset === 'you_owed_full') {
      setPaidByMemberId('self');
      setSplitMethod('exact');
      setFullOwedMode('you_owed_full');
      setExactAmounts({ self: '0', [singleOther.memberId]: String(amountNum || '') });
    } else if (preset === 'other_paid_equal') {
      setPaidByMemberId(singleOther.memberId);
      setSplitMethod('equal');
      setFullOwedMode('none');
    } else {
      setPaidByMemberId(singleOther.memberId);
      setSplitMethod('exact');
      setFullOwedMode('other_owed_full');
      setExactAmounts({ self: String(amountNum || ''), [singleOther.memberId]: '0' });
    }
    setPanel('none');
  };

  const toggleParticipant = (memberId: string) => {
    setFullOwedMode('none');
    setIncludedIds((prev) => {
      if (prev.includes(memberId)) {
        return prev.length === 1 ? prev : prev.filter((id) => id !== memberId);
      }
      return prev.length >= MAX_SPLITS ? prev : [...prev, memberId];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      setError('Enter a description.');
      return;
    }
    if (amountNum <= 0 || amountNum > MAX_AMOUNT) {
      setError(`Enter an amount between 0.01 and ${MAX_AMOUNT.toLocaleString()}.`);
      return;
    }
    if (activeParticipants.length < 2) {
      setError('Add at least one more person to this group before splitting.');
      return;
    }
    if (splitMethod === 'percentage') {
      const pctSum = roundMoney(
        activeParticipants.reduce(
          (sum, p) => sum + (parseFloat(percentages[p.memberId] || '0') || 0),
          0
        )
      );
      if (Math.abs(pctSum - 100) > 0.1) {
        setError(`Percentages add up to ${pctSum.toFixed(1)}%. They must equal 100%.`);
        return;
      }
    }

    const splitError = validateSplits(amountNum, computedSplits);
    if (splitError) {
      setError(splitError);
      return;
    }

    const payer = participants.find((p) => p.memberId === paidByMemberId) ?? participants[0];
    const emailById = new Map(participants.map((p) => [p.memberId, p.memberEmail]));
    const personalShare = computedSplits.find((s) => s.isSelf)?.amount ?? 0;

    const payload: TransactionInput = {
      type: 'expense',
      title: title.trim(),
      amount: amountNum,
      personalShare,
      category,
      date,
      notes: notes.trim(),
      isShared: true,
      groupId: group.id,
      groupName: group.name,
      paidByMemberId: payer.memberId,
      paidByMemberName: payer.memberName,
      paidByMemberEmail: payer.memberEmail,
      splitMethod: splitMethod as SplitMethod,
      splits: computedSplits.map((s) => ({
        ...s,
        memberEmail: emailById.get(s.memberId) || '',
      })),
      settlementCounterpartyId: '',
      settlementCounterpartyName: '',
      settlementCounterpartyEmail: '',
      settlementDirection: 'none',
      paymentMode: 'none',
      creditCardId: '',
      creditCardName: '',
    };

    setSaving(true);
    try {
      await onSave(payload, editingTx);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="group-expense-title"
        className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden my-8"
      >
        <form onSubmit={handleSubmit}>
          {/* Header */}
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="p-1.5 -ml-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <h2
                id="group-expense-title"
                className="font-display text-base font-semibold text-slate-900"
              >
                {editingTx ? 'Edit group expense' : 'Add group expense'}
              </h2>
            </div>

            <button
              type="submit"
              disabled={saving}
              aria-label="Save expense"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <Check className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>

          {/* Context strip: With you and: All of <Group> */}
          <div className="px-5 py-3 bg-slate-50/80 border-b border-slate-100 flex items-center gap-2 text-xs text-slate-600">
            <span>With</span>
            <strong className="text-slate-900">you</strong>
            <span>and:</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 truncate">
              <span
                className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${groupMeta.bgClass}`}
              >
                <GroupIcon className={`w-3 h-3 ${groupMeta.iconClass}`} />
              </span>
              {singleOther ? singleOther.memberName : `All of ${group.name}`}
            </span>
          </div>

          {/* Minimal Splitwise-style inputs */}
          <div className="px-5 py-6 space-y-5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setPanel((p) => (p === 'categories' ? 'none' : 'categories'))}
                aria-label={`Category: ${category}`}
                title={`Category: ${category}`}
                className={`w-12 h-12 rounded-xl border border-slate-200 flex items-center justify-center shrink-0 hover:border-[#0D6E5C] transition-colors cursor-pointer ${catTile.bgClass}`}
              >
                <CatIcon className={`w-6 h-6 ${catTile.iconClass}`} />
              </button>
              <div className="flex-1 min-w-0 border-b border-slate-300 focus-within:border-[#0D6E5C] pb-1.5">
                <input
                  type="text"
                  required
                  autoFocus={!editingTx}
                  maxLength={120}
                  placeholder="Enter a description"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full text-base text-slate-900 placeholder:text-slate-400 bg-transparent outline-none"
                />
              </div>
            </div>

            {panel === 'categories' && (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                {EXPENSE_CATEGORIES.map((c) => {
                  const tile = getExpenseCategoryTile(c, false);
                  const Icon = tile.icon;
                  const active = category === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        setCategory(c);
                        setPanel('none');
                      }}
                      className={`flex flex-col items-center gap-1 p-2 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                        active
                          ? 'border-[#0D6E5C] bg-[#ECF5F3] text-[#0D6E5C]'
                          : 'border-transparent bg-white text-slate-700 hover:border-slate-200'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${active ? 'text-[#0D6E5C]' : tile.iconClass}`} />
                      <span className="truncate w-full text-center">{c}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0 font-mono text-lg font-semibold text-slate-700">
                {currencySymbol}
              </div>
              <div className="flex-1 min-w-0 border-b border-slate-300 focus-within:border-[#0D6E5C] pb-1.5">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  className="w-full text-2xl font-mono font-semibold font-tabular text-slate-900 placeholder:text-slate-300 bg-transparent outline-none"
                />
              </div>
            </div>

            {/* Central tappable split sentence button */}
            <div className="pt-1 text-center space-y-3">
              <button
                type="button"
                onClick={() =>
                  setPanel((p) => {
                    if (p === 'split' || p === 'custom_split') return 'none';
                    return singleOther ? 'split' : 'custom_split';
                  })
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:border-[#0D6E5C] rounded-lg transition-colors cursor-pointer"
              >
                <span>{splitSummaryText}</span>
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              {panel === 'split' && singleOther && (
                <div className="text-left bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50/80">
                    <p className="text-xs font-semibold text-slate-600">
                      How was this expense split?
                    </p>
                  </div>
                  {(
                    [
                      {
                        key: 'you_paid_equal' as const,
                        label: 'You paid, split equally.',
                        sub:
                          amountNum > 0
                            ? `${singleOther.memberName} owes you ${formatCurrency(halfAmount, currency)}`
                            : `${singleOther.memberName} owes you half`,
                        tone: 'positive',
                      },
                      {
                        key: 'you_owed_full' as const,
                        label: 'You are owed the full amount.',
                        sub:
                          amountNum > 0
                            ? `${singleOther.memberName} owes you ${formatCurrency(amountNum, currency)}`
                            : `${singleOther.memberName} owes you the full amount`,
                        tone: 'positive',
                      },
                      {
                        key: 'other_paid_equal' as const,
                        label: `${singleOther.memberName} paid, split equally.`,
                        sub:
                          amountNum > 0
                            ? `You owe ${singleOther.memberName} ${formatCurrency(halfAmount, currency)}`
                            : `You owe ${singleOther.memberName} half`,
                        tone: 'negative',
                      },
                      {
                        key: 'other_owed_full' as const,
                        label: `${singleOther.memberName} is owed the full amount.`,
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
                        onClick={() => applyPreset(opt.key)}
                        className={`w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors cursor-pointer ${
                          active ? 'bg-[#ECF5F3]/60' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900">{opt.label}</p>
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
                    onClick={() => setPanel('custom_split')}
                    className="w-full px-4 py-2.5 text-center text-xs font-medium text-[#0D6E5C] hover:bg-slate-50 cursor-pointer"
                  >
                    More options
                  </button>
                </div>
              )}

              {panel === 'custom_split' && (
                <div className="text-left p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="grp-exp-payer" className="text-xs font-medium text-slate-700">
                      Paid by
                    </label>
                    <select
                      id="grp-exp-payer"
                      value={paidByMemberId}
                      onChange={(e) => {
                        setFullOwedMode('none');
                        setPaidByMemberId(e.target.value);
                      }}
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                    >
                      {participants.map((p) => (
                        <option key={p.memberId} value={p.memberId}>
                          {p.isSelf ? `${p.memberName} (you)` : p.memberName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
                    {(['equal', 'exact', 'percentage'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setFullOwedMode('none');
                          setSplitMethod(m);
                        }}
                        className={`flex-1 py-1 text-xs font-medium rounded capitalize cursor-pointer ${
                          splitMethod === m
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {m === 'percentage' ? '%' : m}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    {participants.map((p) => {
                      const checked = includedIds.includes(p.memberId);
                      const row = computedSplits.find((s) => s.memberId === p.memberId);
                      return (
                        <div
                          key={p.memberId}
                          className="flex items-center justify-between gap-2 py-1"
                        >
                          <label className="flex items-center gap-2 text-sm text-slate-800 cursor-pointer min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleParticipant(p.memberId)}
                              className="w-4 h-4 accent-[#0D6E5C] rounded"
                            />
                            <span className="truncate">
                              {p.isSelf ? `${p.memberName} (you)` : p.memberName}
                            </span>
                          </label>
                          {checked && splitMethod === 'equal' && (
                            <span className="font-mono text-xs font-tabular text-slate-700 shrink-0">
                              {formatCurrency(row?.amount ?? 0, currency)}
                            </span>
                          )}
                          {checked && splitMethod === 'exact' && (
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0.00"
                              value={exactAmounts[p.memberId] ?? ''}
                              onChange={(e) => {
                                setFullOwedMode('none');
                                setExactAmounts((prev) => ({
                                  ...prev,
                                  [p.memberId]: e.target.value,
                                }));
                              }}
                              className="w-24 px-2 py-1 text-right text-xs font-mono font-tabular bg-white border border-slate-200 rounded focus:border-[#0D6E5C]"
                            />
                          )}
                          {checked && splitMethod === 'percentage' && (
                            <div className="flex items-center gap-1 shrink-0">
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                max="100"
                                placeholder="0"
                                value={percentages[p.memberId] ?? ''}
                                onChange={(e) => {
                                  setFullOwedMode('none');
                                  setPercentages((prev) => ({
                                    ...prev,
                                    [p.memberId]: e.target.value,
                                  }));
                                }}
                                className="w-16 px-2 py-1 text-right text-xs font-mono font-tabular bg-white border border-slate-200 rounded focus:border-[#0D6E5C]"
                              />
                              <span className="text-xs text-slate-500">%</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {amountNum > 0 && splitMethod === 'exact' && (
                    <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-xs">
                      <span className="text-slate-500">Total allocated</span>
                      <span
                        className={`font-mono font-tabular ${
                          Math.abs(splitSum - amountNum) <= 0.02
                            ? 'text-[#0D6E5C]'
                            : 'text-red-700'
                        }`}
                      >
                        {formatCurrency(splitSum, currency)} / {formatCurrency(amountNum, currency)}
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setPanel('none')}
                    className="w-full py-1.5 text-xs font-medium text-[#0D6E5C] hover:underline cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              )}
            </div>

            {showNotes && (
              <textarea
                rows={2}
                maxLength={500}
                placeholder="Add a note (optional)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C] resize-none"
              />
            )}

            {error && (
              <p role="alert" className="text-xs text-red-700 text-center">
                {error}
              </p>
            )}
          </div>

          {/* Bottom Splitwise-style utility bar */}
          <div className="px-5 py-3 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
              <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bg-transparent text-xs font-mono text-slate-700 outline-none cursor-pointer"
              />
            </label>

            <button
              type="button"
              onClick={() => setShowNotes((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                showNotes || notes
                  ? 'text-[#0D6E5C] bg-[#ECF5F3]'
                  : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              <StickyNote className="w-3.5 h-3.5" />
              {notes ? 'Note added' : 'Add note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
