import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type {
  CreditCardRecord,
  CurrencyCode,
  CustomCategoryKind,
  CustomCategoryRecord,
  FriendRecord,
  GroupMemberRecord,
  GroupRecord,
  PaymentMode,
  RecurringFrequency,
  SplitEntry,
  SplitMethod,
  TransactionCategory,
  TransactionRecord,
  TransactionType,
} from '../types';
import {
  distributeEqualSplits,
  distributePercentSplits,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  MAX_AMOUNT,
  MAX_SPLITS,
  roundMoney,
  todayIsoDate,
  validateSplits,
} from '../lib/validation';
import type { TransactionInput } from '../lib/firestoreService';
import { CategorySelect } from './CategorySelect';
import {
  SplitExpenseSection,
  type QuickSplitPreset,
  type SplitParticipant,
} from './transactions/SplitExpenseSection';
import { RecurringToggleSection } from './transactions/RecurringToggleSection';
import { PaymentModeSection } from './transactions/PaymentModeSection';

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
  defaultPaymentMode?: PaymentMode;
  defaultCreditCardId?: string;
  customCategories: CustomCategoryRecord[];
  onAddCategory: (name: string, kind: CustomCategoryKind) => Promise<CustomCategoryRecord>;
  onRenameCategory: (category: CustomCategoryRecord, newName: string) => Promise<string>;
  onDeleteCategory: (category: CustomCategoryRecord) => Promise<void>;
  creditCards: CreditCardRecord[];
  onAddCreditCard: (name: string) => Promise<CreditCardRecord>;
  onDeleteCreditCard: (card: CreditCardRecord) => Promise<void>;
  onOpenManageCategories?: () => void;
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
  defaultPaymentMode,
  defaultCreditCardId,
  customCategories,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  creditCards,
  onAddCreditCard,
  onDeleteCreditCard,
  onOpenManageCategories,
}: AddTransactionModalProps) {
  const [txType, setTxType] = useState<'expense' | 'income'>(defaultMode);
  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [category, setCategory] = useState<TransactionCategory>('Dining');
  const [date, setDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('none');
  const [creditCardId, setCreditCardId] = useState('');
  const [creditCardName, setCreditCardName] = useState('');

  // Shared split state
  const [isShared, setIsShared] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [splitMethod, setSplitMethod] = useState<'equal' | 'exact' | 'percentage'>('equal');
  const [paidByMemberId, setPaidByMemberId] = useState('self');
  const [includedIds, setIncludedIds] = useState<string[]>(['self']);
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>({});
  const [percentages, setPercentages] = useState<Record<string, string>>({});
  const [fullOwedMode, setFullOwedMode] = useState<'none' | 'you_owed_full' | 'other_owed_full'>('none');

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
      setPaymentMode(editingTx.paymentMode || 'none');
      setCreditCardId(editingTx.creditCardId || '');
      setCreditCardName(editingTx.creditCardName || '');
      setIsShared(editingTx.isShared);
      setSelectedGroupId(editingTx.groupId || '');
      setFullOwedMode('none');
      setSplitMethod(
        editingTx.splitMethod === 'exact' || editingTx.splitMethod === 'percentage'
          ? editingTx.splitMethod
          : 'equal'
      );
      const editGroupMems = editingTx.groupId ? groupMembers[editingTx.groupId] || [] : [];
      const resolveEditMemberKey = (rawId: string, rawEmail?: string, isSelf?: boolean) => {
        if (isSelf || rawId === 'self') return 'self';
        const emailLower = (rawEmail || (rawId.includes('@') ? rawId : '')).trim().toLowerCase();
        const matched = editGroupMems.find(
          (m) =>
            m.id === rawId ||
            (emailLower && (m.email || '').trim().toLowerCase() === emailLower)
        );
        return matched ? (matched.isSelf ? 'self' : matched.id) : rawId;
      };
      setPaidByMemberId(
        resolveEditMemberKey(
          editingTx.paidByMemberId || 'self',
          editingTx.paidByMemberEmail,
          editingTx.paidByMemberId === 'self'
        )
      );
      if (editingTx.splits.length > 0) {
        const resolvedKeys = editingTx.splits.map((s) =>
          resolveEditMemberKey(s.memberId, s.memberEmail, s.isSelf)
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
        setIncludedIds(['self']);
        setExactAmounts({});
        setPercentages({});
      }
      return;
    }

    setTxType(defaultMode);
    setTitle('');
    setAmountStr('');
    setCategory(defaultMode === 'income' ? 'Salary' : 'Dining');
    setDate(todayIsoDate());
    setNotes('');
    const matchedCard = defaultCreditCardId
      ? creditCards.find((c) => c.id === defaultCreditCardId)
      : undefined;
    setPaymentMode(defaultPaymentMode ?? (matchedCard ? 'credit_card' : 'none'));
    setCreditCardId(matchedCard?.id || '');
    setCreditCardName(matchedCard?.name || '');
    setIsShared(Boolean(defaultGroupId || defaultFriendId));
    setSelectedGroupId(defaultGroupId || '');
    const defGroup = defaultGroupId ? groups.find((g) => g.id === defaultGroupId) : undefined;
    setSplitMethod(defGroup?.defaultSplit || 'equal');
    setFullOwedMode('none');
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
  }, [
    open,
    editingTx,
    defaultGroupId,
    defaultFriendId,
    defaultMode,
    defaultPaymentMode,
    defaultCreditCardId,
    // Intentionally omit creditCards and groupMembers so adding a card inline never resets form inputs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ]);

  const availableParticipants = useMemo<SplitParticipant[]>(() => {
    if (selectedGroupId && groupMembers[selectedGroupId]) {
      return groupMembers[selectedGroupId].map((m) => ({
        memberId: m.isSelf ? 'self' : m.id,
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
  }, [selectedGroupId, groupMembers, friends, selfName]);

  const activeParticipants = useMemo(
    () => availableParticipants.filter((p) => includedIds.includes(p.memberId)).slice(0, MAX_SPLITS),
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
  }, [txType, isShared, amountNum, activeParticipants, splitMethod, exactAmounts, percentages, fullOwedMode]);

  const previewPersonalShare = useMemo(() => {
    if (txType === 'income') return 0;
    if (!isShared) return amountNum;
    return computedSplits.find((s) => s.isSelf)?.amount ?? 0;
  }, [txType, isShared, amountNum, computedSplits]);

  const previewCashOutflow = useMemo(() => {
    if (txType === 'income') return 0;
    return !isShared || paidByMemberId === 'self' ? amountNum : 0;
  }, [txType, isShared, paidByMemberId, amountNum]);

  const previewIouDelta = useMemo(
    () => (txType !== 'expense' || !isShared ? 0 : roundMoney(previewCashOutflow - previewPersonalShare)),
    [txType, isShared, previewCashOutflow, previewPersonalShare]
  );

  const handleGroupChange = (newGroupId: string) => {
    setSelectedGroupId(newGroupId);
    setPaidByMemberId('self');
    setFullOwedMode('none');
    const grp = newGroupId ? groups.find((g) => g.id === newGroupId) : undefined;
    if (grp?.defaultSplit) setSplitMethod(grp.defaultSplit);
    if (newGroupId && groupMembers[newGroupId]) {
      setIncludedIds(
        groupMembers[newGroupId].map((m) => (m.isSelf ? 'self' : m.id)).slice(0, MAX_SPLITS)
      );
    } else {
      setIncludedIds(friends.length > 0 ? ['self', friends[0].id] : ['self']);
    }
  };

  const handleApplyQuickSplit = (preset: QuickSplitPreset, otherMemberId: string) => {
    setIncludedIds(['self', otherMemberId]);
    if (preset === 'you_paid_equal') {
      setPaidByMemberId('self');
      setSplitMethod('equal');
      setFullOwedMode('none');
    } else if (preset === 'you_owed_full') {
      setPaidByMemberId('self');
      setSplitMethod('exact');
      setFullOwedMode('you_owed_full');
      setExactAmounts({ self: '0', [otherMemberId]: String(amountNum || '') });
    } else if (preset === 'other_paid_equal') {
      setPaidByMemberId(otherMemberId);
      setSplitMethod('equal');
      setFullOwedMode('none');
    } else if (preset === 'other_owed_full') {
      setPaidByMemberId(otherMemberId);
      setSplitMethod('exact');
      setFullOwedMode('other_owed_full');
      setExactAmounts({ self: String(amountNum || ''), [otherMemberId]: '0' });
    }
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

  const handleToggleShared = () => {
    const next = !isShared;
    setIsShared(next);
    if (next && includedIds.length < 2) {
      if (selectedGroupId && groupMembers[selectedGroupId]) {
        setIncludedIds(groupMembers[selectedGroupId].map((m) => (m.isSelf ? 'self' : m.id)));
      } else if (friends.length > 0) {
        setIncludedIds(['self', friends[0].id]);
      }
    }
  };

  const handleTypeSwitch = (nextType: 'expense' | 'income') => {
    setTxType(nextType);
    if (nextType === 'income') {
      setIsShared(false);
      setCategory(INCOME_CATEGORIES[0]);
      setPaymentMode('none');
      setCreditCardId('');
      setCreditCardName('');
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

    if (txType === 'expense' && paymentMode === 'credit_card' && !creditCardId) {
      setError('Please select or add a credit card.');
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
    const emailById = new Map(availableParticipants.map((p) => [p.memberId, p.memberEmail]));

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
      paymentMode: txType === 'expense' ? paymentMode : 'none',
      creditCardId: txType === 'expense' && paymentMode === 'credit_card' ? creditCardId : '',
      creditCardName: txType === 'expense' && paymentMode === 'credit_card' ? creditCardName : '',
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
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            {(['expense', 'income'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => handleTypeSwitch(type)}
                className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer capitalize ${
                  txType === type
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {type}
              </button>
            ))}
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
                onOpenManageCategories={onOpenManageCategories}
              />
            </div>
          </div>

          {txType === 'expense' && (
            <PaymentModeSection
              paymentMode={paymentMode}
              creditCardId={creditCardId}
              creditCardName={creditCardName}
              creditCards={creditCards}
              onChangePaymentMode={setPaymentMode}
              onSelectCreditCard={(id, name) => {
                setCreditCardId(id);
                setCreditCardName(name);
              }}
              onAddCreditCard={onAddCreditCard}
              onDeleteCreditCard={onDeleteCreditCard}
            />
          )}

          {txType === 'expense' && (
            <SplitExpenseSection
              isShared={isShared}
              onToggleShared={handleToggleShared}
              groups={groups}
              selectedGroupId={selectedGroupId}
              onChangeGroup={handleGroupChange}
              paidByMemberId={paidByMemberId}
              onChangePayer={(id) => {
                setFullOwedMode('none');
                setPaidByMemberId(id);
              }}
              splitMethod={splitMethod}
              onChangeSplitMethod={(m) => {
                setFullOwedMode('none');
                setSplitMethod(m);
              }}
              availableParticipants={availableParticipants}
              includedIds={includedIds}
              onToggleParticipant={toggleParticipant}
              computedSplits={computedSplits}
              exactAmounts={exactAmounts}
              onChangeExactAmount={(memberId, val) => {
                setFullOwedMode('none');
                setExactAmounts((prev) => ({ ...prev, [memberId]: val }));
              }}
              percentages={percentages}
              onChangePercentage={(memberId, val) => {
                setFullOwedMode('none');
                setPercentages((prev) => ({ ...prev, [memberId]: val }));
              }}
              onApplyQuickSplit={handleApplyQuickSplit}
              amountNum={amountNum}
              previewCashOutflow={previewCashOutflow}
              previewPersonalShare={previewPersonalShare}
              previewIouDelta={previewIouDelta}
              currency={currency}
            />
          )}

          {!editingTx && !isShared && (
            <RecurringToggleSection
              enabled={makeRecurring}
              onToggle={() => setMakeRecurring((prev) => !prev)}
              frequency={recurringFreq}
              onChangeFrequency={setRecurringFreq}
              date={date}
              description={`Auto-add this ${txType} every cycle without re-entering it`}
            />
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
