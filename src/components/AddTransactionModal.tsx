import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type {
  CurrencyCode,
  CustomCategoryKind,
  CustomCategoryRecord,
  FriendRecord,
  GroupMemberRecord,
  GroupRecord,
  RecurringFrequency,
  SplitEntry,
  SplitMethod,
  TransactionCategory,
  TransactionRecord,
  TransactionType,
} from '../types';
import {
  advanceRecurringDate,
  distributeEqualSplits,
  distributePercentSplits,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  MAX_AMOUNT,
  MAX_SPLITS,
  RECURRING_FREQUENCIES,
  roundMoney,
  todayIsoDate,
  validateSplits,
} from '../lib/validation';
import { formatCurrency, formatDisplayDate } from '../lib/accounting';
import type { TransactionInput } from '../lib/firestoreService';
import { CategorySelect } from './CategorySelect';

interface AddTransactionModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (
    input: TransactionInput,
    editId?: string,
    recurring?: { frequency: RecurringFrequency }
  ) => Promise<void>;
  currency: CurrencyCode;
  selfName: string;
  groups: GroupRecord[];
  groupMembers: Record<string, GroupMemberRecord[]>;
  friends: FriendRecord[];
  editingTx?: TransactionRecord | null;
  defaultGroupId?: string;
  defaultFriendId?: string;
  defaultMode?: 'expense' | 'income';
  customCategories: CustomCategoryRecord[];
  onAddCategory: (name: string, kind: CustomCategoryKind) => Promise<CustomCategoryRecord>;
  onRenameCategory: (category: CustomCategoryRecord, newName: string) => Promise<string>;
  onDeleteCategory: (category: CustomCategoryRecord) => Promise<void>;
}

interface Participant {
  memberId: string;
  memberName: string;
  memberEmail: string;
  isSelf: boolean;
}

export function AddTransactionModal({
  open,
  onClose,
  onSave,
  currency,
  selfName,
  groups,
  groupMembers,
  friends,
  editingTx,
  defaultGroupId,
  defaultFriendId,
  defaultMode = 'expense',
  customCategories,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
}: AddTransactionModalProps) {
  const [txType, setTxType] = useState<'expense' | 'income'>(defaultMode);
  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [category, setCategory] = useState<TransactionCategory>('Dining');
  const [date, setDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');

  // Shared split state
  const [isShared, setIsShared] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [splitMethod, setSplitMethod] = useState<'equal' | 'exact' | 'percentage'>('equal');
  const [paidByMemberId, setPaidByMemberId] = useState('self');
  const [includedIds, setIncludedIds] = useState<string[]>(['self']);
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>({});
  const [percentages, setPercentages] = useState<Record<string, string>>({});

  // Recurring schedule state (for new non-shared entries)
  const [makeRecurring, setMakeRecurring] = useState(false);
  const [recurringFreq, setRecurringFreq] = useState<RecurringFrequency>('monthly');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editingTx) {
      setTxType(editingTx.type === 'income' ? 'income' : 'expense');
      setTitle(editingTx.title);
      setAmountStr(String(editingTx.amount));
      setCategory(editingTx.category);
      setDate(editingTx.date);
      setNotes(editingTx.notes);
      setIsShared(editingTx.isShared);
      setSelectedGroupId(editingTx.groupId || '');
      setSplitMethod(
        editingTx.splitMethod === 'exact' || editingTx.splitMethod === 'percentage'
          ? editingTx.splitMethod
          : 'equal'
      );
      setPaidByMemberId(editingTx.paidByMemberId || 'self');
      if (editingTx.splits.length > 0) {
        setIncludedIds(editingTx.splits.map((s) => (s.isSelf ? 'self' : s.memberId)));
        const ex: Record<string, string> = {};
        const pct: Record<string, string> = {};
        for (const s of editingTx.splits) {
          const key = s.isSelf ? 'self' : s.memberId;
          ex[key] = String(s.amount);
          pct[key] = editingTx.amount > 0 ? String(roundMoney((s.amount / editingTx.amount) * 100)) : '0';
        }
        setExactAmounts(ex);
        setPercentages(pct);
      } else {
        setIncludedIds(['self']);
        setExactAmounts({});
        setPercentages({});
      }
    } else {
      setTxType(defaultMode);
      setTitle('');
      setAmountStr('');
      setCategory(defaultMode === 'income' ? 'Salary' : 'Dining');
      setDate(todayIsoDate());
      setNotes('');
      const startShared = Boolean(defaultGroupId || defaultFriendId);
      setIsShared(startShared);
      setSelectedGroupId(defaultGroupId || '');
      setSplitMethod('equal');
      setPaidByMemberId('self');
      if (defaultGroupId) {
        const mems = groupMembers[defaultGroupId] || [];
        const ids = mems.length > 0 ? mems.map((m) => (m.isSelf ? 'self' : m.id)) : ['self'];
        setIncludedIds(ids.slice(0, MAX_SPLITS));
      } else if (defaultFriendId) {
        setIncludedIds(['self', defaultFriendId]);
      } else {
        setIncludedIds(['self']);
      }
      setExactAmounts({});
      setPercentages({});
      setMakeRecurring(false);
      setRecurringFreq('monthly');
    }
  }, [open, editingTx, defaultGroupId, defaultFriendId, defaultMode, groupMembers]);

  // Available participants based on whether a group is selected or direct friend split
  const availableParticipants = useMemo<Participant[]>(() => {
    if (selectedGroupId && groupMembers[selectedGroupId]) {
      const groupObj = groups.find((g) => g.id === selectedGroupId);
      return groupMembers[selectedGroupId].map((m) => ({
        memberId: m.isSelf
          ? 'self'
          : groupObj?.isCollaborative && m.email
            ? m.email.trim().toLowerCase()
            : m.id,
        memberName: m.isSelf ? selfName : m.name,
        memberEmail: (m.email || '').trim().toLowerCase(),
        isSelf: m.isSelf,
      }));
    }
    return [
      { memberId: 'self', memberName: selfName, memberEmail: '', isSelf: true },
      ...friends.map((f) => ({
        memberId: f.id,
        memberName: f.name,
        memberEmail: (f.email || '').trim().toLowerCase(),
        isSelf: false,
      })),
    ];
  }, [selectedGroupId, groupMembers, groups, friends, selfName]);

  const activeParticipants = useMemo(
    () =>
      availableParticipants.filter((p) => includedIds.includes(p.memberId)).slice(0, MAX_SPLITS),
    [availableParticipants, includedIds]
  );

  const amountNum = useMemo(() => {
    const parsed = parseFloat(amountStr);
    return Number.isFinite(parsed) && parsed > 0 ? roundMoney(parsed) : 0;
  }, [amountStr]);

  const computedSplits = useMemo<SplitEntry[]>(() => {
    if (txType !== 'expense' || !isShared || amountNum <= 0 || activeParticipants.length === 0) {
      return [];
    }
    if (splitMethod === 'equal') {
      return distributeEqualSplits(amountNum, activeParticipants);
    }
    if (splitMethod === 'exact') {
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
  }, [txType, isShared, amountNum, activeParticipants, splitMethod, exactAmounts, percentages]);

  const previewPersonalShare = useMemo(() => {
    if (txType === 'income') return 0;
    if (!isShared) return amountNum;
    const mine = computedSplits.find((s) => s.isSelf);
    return mine ? mine.amount : 0;
  }, [txType, isShared, amountNum, computedSplits]);

  const previewCashOutflow = useMemo(() => {
    if (txType === 'income') return 0;
    if (!isShared || paidByMemberId === 'self') return amountNum;
    return 0;
  }, [txType, isShared, paidByMemberId, amountNum]);

  const previewIouDelta = useMemo(() => {
    if (txType !== 'expense' || !isShared) return 0;
    return roundMoney(previewCashOutflow - previewPersonalShare);
  }, [txType, isShared, previewCashOutflow, previewPersonalShare]);

  const handleGroupChange = (newGroupId: string) => {
    setSelectedGroupId(newGroupId);
    setPaidByMemberId('self');
    if (newGroupId && groupMembers[newGroupId]) {
      setIncludedIds(groupMembers[newGroupId].map((m) => (m.isSelf ? 'self' : m.id)).slice(0, MAX_SPLITS));
    } else {
      setIncludedIds(friends.length > 0 ? ['self', friends[0].id] : ['self']);
    }
  };

  const toggleParticipant = (memberId: string) => {
    setIncludedIds((prev) => {
      if (prev.includes(memberId)) {
        if (prev.length === 1) return prev;
        return prev.filter((id) => id !== memberId);
      }
      if (prev.length >= MAX_SPLITS) return prev;
      return [...prev, memberId];
    });
  };

  const handleTypeSwitch = (nextType: 'expense' | 'income') => {
    setTxType(nextType);
    if (nextType === 'income') {
      setIsShared(false);
      setCategory(INCOME_CATEGORIES[0]);
    } else {
      setCategory(EXPENSE_CATEGORIES[2]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      setError('Please enter a short description.');
      return;
    }
    if (amountNum <= 0 || amountNum > MAX_AMOUNT) {
      setError(`Amount must be between 0.01 and ${MAX_AMOUNT.toLocaleString()}.`);
      return;
    }

    if (txType === 'expense' && isShared) {
      if (activeParticipants.length < 2) {
        setError('Select at least two people to split a shared expense.');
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
    }

    const selectedGroup = groups.find((g) => g.id === selectedGroupId);
    const payer = availableParticipants.find((p) => p.memberId === paidByMemberId);

    const emailById = new Map<string, string>();
    for (const p of availableParticipants) {
      emailById.set(p.memberId, p.memberEmail);
    }

    const payload: TransactionInput = {
      type: txType as TransactionType,
      title: title.trim(),
      amount: amountNum,
      personalShare: txType === 'expense' ? (isShared ? previewPersonalShare : amountNum) : 0,
      category,
      date,
      notes: notes.trim(),
      isShared: txType === 'expense' ? isShared : false,
      groupId: txType === 'expense' && isShared ? selectedGroupId : '',
      groupName: txType === 'expense' && isShared && selectedGroup ? selectedGroup.name : '',
      paidByMemberId: txType === 'expense' && isShared && payer ? payer.memberId : 'self',
      paidByMemberName: txType === 'expense' && isShared && payer ? payer.memberName : selfName,
      paidByMemberEmail: txType === 'expense' && isShared && payer ? payer.memberEmail : '',
      splitMethod: (txType === 'expense' && isShared ? splitMethod : 'none') as SplitMethod,
      splits:
        txType === 'expense' && isShared
          ? computedSplits.map((s) => ({
              ...s,
              memberEmail: emailById.get(s.memberId) || '',
            }))
          : [],
      settlementCounterpartyId: '',
      settlementCounterpartyName: '',
      settlementCounterpartyEmail: '',
      settlementDirection: 'none',
    };

    setSaving(true);
    try {
      const recurringOpt =
        !editingTx && !isShared && makeRecurring ? { frequency: recurringFreq } : undefined;
      await onSave(payload, editingTx?.id, recurringOpt);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save entry.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const categories = txType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const splitSum = roundMoney(computedSplits.reduce((acc, s) => acc + s.amount, 0));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tx-modal-title"
        className="w-full max-w-xl bg-white border border-slate-200 rounded-xl overflow-hidden my-8"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 id="tx-modal-title" className="font-display text-lg font-semibold text-slate-900">
            {editingTx ? 'Edit transaction' : 'Add transaction'}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Expense vs Income toggle */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => handleTypeSwitch('expense')}
              className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                txType === 'expense'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Expense
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('income')}
              className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                txType === 'income'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Income
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="tx-title" className="block text-xs font-medium text-slate-700 mb-1.5">
                Description
              </label>
              <input
                id="tx-title"
                type="text"
                required
                maxLength={120}
                placeholder={txType === 'income' ? 'e.g. Monthly salary' : 'e.g. Dinner at Bistro Nine'}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>

            <div>
              <label htmlFor="tx-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                Total amount ({currency})
              </label>
              <input
                id="tx-amount"
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="0.00"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>

            <div>
              <label htmlFor="tx-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                Date
              </label>
              <input
                id="tx-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>

            <div className="sm:col-span-2">
              <CategorySelect
                id="tx-category"
                label="Category"
                value={category}
                onChange={(next) => setCategory(next as TransactionCategory)}
                builtInOptions={categories}
                kind={txType}
                customCategories={customCategories}
                onAddCategory={onAddCategory}
                onRenameCategory={onRenameCategory}
                onDeleteCategory={onDeleteCategory}
              />
            </div>
          </div>

          {/* Shared Expense Toggle & Split Controls */}
          {txType === 'expense' && (
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-900">Split this expense</p>
                  <p className="text-xs text-slate-500">
                    Counts only your personal share toward budgets
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isShared}
                  onClick={() => {
                    const next = !isShared;
                    setIsShared(next);
                    if (next && includedIds.length < 2) {
                      if (selectedGroupId && groupMembers[selectedGroupId]) {
                        setIncludedIds(
                          groupMembers[selectedGroupId].map((m) => (m.isSelf ? 'self' : m.id))
                        );
                      } else if (friends.length > 0) {
                        setIncludedIds(['self', friends[0].id]);
                      }
                    }
                  }}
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
                        onChange={(e) => handleGroupChange(e.target.value)}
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
                        onChange={(e) => setPaidByMemberId(e.target.value)}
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

                  {/* Split Method Segmented Control */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700">Split method</span>
                    <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
                      {(['equal', 'exact', 'percentage'] as const).map((method) => (
                        <button
                          key={method}
                          type="button"
                          onClick={() => setSplitMethod(method)}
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
                                onChange={() => toggleParticipant(p.memberId)}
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
                                onChange={(e) =>
                                  setExactAmounts((prev) => ({
                                    ...prev,
                                    [p.memberId]: e.target.value,
                                  }))
                                }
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
                                  onChange={(e) =>
                                    setPercentages((prev) => ({
                                      ...prev,
                                      [p.memberId]: e.target.value,
                                    }))
                                  }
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
                              Math.abs(splitSum - amountNum) <= 0.02
                                ? 'text-[#0D6E5C]'
                                : 'text-red-700'
                            }`}
                          >
                            {formatCurrency(splitSum, currency)} / {formatCurrency(amountNum, currency)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Real-time Reconciliation Preview */}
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
          )}

          {/* Recurring toggle (new non-shared entries) */}
          {!editingTx && !isShared && (
            <div className="pt-4 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-900">Repeat automatically</p>
                  <p className="text-xs text-slate-500">
                    Auto-add this {txType} every cycle without re-entering it
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={makeRecurring}
                  onClick={() => setMakeRecurring((prev) => !prev)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                    makeRecurring ? 'bg-[#0D6E5C]' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      makeRecurring ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {makeRecurring && (
                <div className="space-y-2 bg-slate-50/80 p-3.5 rounded-lg border border-slate-200/80">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {RECURRING_FREQUENCIES.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setRecurringFreq(opt.value)}
                        className={`py-1.5 px-2 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                          recurringFreq === opt.value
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
                        advanceRecurringDate(date, recurringFreq, Number(date.slice(8, 10)) || 1)
                      )}
                    </span>
                    .
                  </p>
                </div>
              )}
            </div>
          )}

          <div>
            <label htmlFor="tx-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
              Notes (optional)
            </label>
            <textarea
              id="tx-notes"
              rows={2}
              maxLength={500}
              placeholder="Receipt details or split context..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C] resize-none"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : editingTx ? 'Save changes' : 'Save entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
