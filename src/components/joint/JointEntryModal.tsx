import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type {
  CurrencyCode,
  CustomCategoryKind,
  CustomCategoryRecord,
  JointAccountEntryRecord,
  JointAccountEntryType,
  JointAccountRecord,
  JointEntryCategory,
  RecurringFrequency,
} from '../../types';
import {
  EXPENSE_CATEGORIES,
  isJointPoolExpense,
  JOINT_DEPOSIT_CATEGORIES,
  JOINT_POOL_MEMBER_ID,
  JOINT_POOL_MEMBER_NAME,
  JOINT_WITHDRAWAL_CATEGORIES,
  todayIsoDate,
} from '../../lib/validation';
import type { JointAccountEntryInput } from '../../lib/firestoreService';
import { CategorySelect } from '../CategorySelect';
import {
  getActiveCustomCategories,
  getVisibleBuiltInOptions,
} from '../categories/categoryTree';
import { RecurringToggleSection } from '../transactions/RecurringToggleSection';

export interface JointMemberOption {
  key: string;
  memberId: string;
  name: string;
  email: string;
  isSelf: boolean;
}

interface JointEntryModalProps {
  open: boolean;
  account: JointAccountRecord;
  initialType: JointAccountEntryType;
  editingEntry: JointAccountEntryRecord | null;
  memberOptions: JointMemberOption[];
  currency: CurrencyCode;
  customCategories: CustomCategoryRecord[];
  onAddCategory: (name: string, kind: CustomCategoryKind) => Promise<CustomCategoryRecord>;
  onRenameCategory: (category: CustomCategoryRecord, newName: string) => Promise<string>;
  onDeleteCategory: (category: CustomCategoryRecord) => Promise<void>;
  onOpenManageCategories?: () => void;
  onSave: (
    input: JointAccountEntryInput,
    editId?: string,
    recurring?: { frequency: RecurringFrequency }
  ) => Promise<void>;
  onClose: () => void;
}

function defaultCategoryForType(type: JointAccountEntryType): JointEntryCategory {
  if (type === 'deposit') return 'Salary';
  if (type === 'withdrawal') return 'Transfer';
  return 'Groceries';
}

function categoriesForType(type: JointAccountEntryType): JointEntryCategory[] {
  if (type === 'deposit') return JOINT_DEPOSIT_CATEGORIES;
  if (type === 'withdrawal') return JOINT_WITHDRAWAL_CATEGORIES;
  return EXPENSE_CATEGORIES;
}

function resolveDefaultJointCategory(
  type: JointAccountEntryType,
  customCategories: CustomCategoryRecord[]
): JointEntryCategory {
  const kind: CustomCategoryKind = type === 'deposit' ? 'income' : 'expense';
  const visibleBuiltIns = getVisibleBuiltInOptions(
    categoriesForType(type),
    customCategories,
    kind
  );
  const preferred = defaultCategoryForType(type);
  if (visibleBuiltIns.some((c) => c.toLowerCase() === preferred.toLowerCase())) {
    return preferred;
  }
  const activeCustom = getActiveCustomCategories(customCategories).filter(
    (c) => c.kind === kind
  );
  if (activeCustom.length > 0) return activeCustom[0].name;
  if (visibleBuiltIns.length > 0) return visibleBuiltIns[0];
  return preferred;
}

export function JointEntryModal({
  open,
  account,
  initialType,
  editingEntry,
  memberOptions,
  currency,
  customCategories,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onOpenManageCategories,
  onSave,
  onClose,
}: JointEntryModalProps) {
  const customCategoriesRef = useRef(customCategories);
  customCategoriesRef.current = customCategories;

  const [type, setType] = useState<JointAccountEntryType>(initialType);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<JointEntryCategory>(
    resolveDefaultJointCategory(initialType, customCategories)
  );
  const [date, setDate] = useState(todayIsoDate());
  const [memberKey, setMemberKey] = useState('self');
  const [notes, setNotes] = useState('');
  const [makeRecurring, setMakeRecurring] = useState(false);
  const [recurringFreq, setRecurringFreq] = useState<RecurringFrequency>('monthly');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingEntry) {
      setType(editingEntry.type);
      setTitle(editingEntry.title);
      setAmount(String(editingEntry.amount));
      setCategory(editingEntry.category);
      setDate(editingEntry.date);
      setNotes(editingEntry.notes);
      if (isJointPoolExpense(editingEntry)) {
        setMemberKey(JOINT_POOL_MEMBER_ID);
      } else {
        const matched = memberOptions.find(
          (o) =>
            (editingEntry.memberEmail &&
              o.email.toLowerCase() === editingEntry.memberEmail.toLowerCase()) ||
            o.memberId === editingEntry.memberId
        );
        setMemberKey(matched ? matched.key : memberOptions[0]?.key || 'self');
      }
    } else {
      setType(initialType);
      setTitle('');
      setAmount('');
      setCategory(resolveDefaultJointCategory(initialType, customCategoriesRef.current));
      setDate(todayIsoDate());
      setNotes('');
      if (initialType === 'expense') {
        setMemberKey(JOINT_POOL_MEMBER_ID);
      } else {
        const selfOpt = memberOptions.find((o) => o.isSelf) ?? memberOptions[0];
        setMemberKey(selfOpt?.key || 'self');
      }
    }
    setMakeRecurring(false);
    setRecurringFreq('monthly');
    setError(null);
  }, [open, editingEntry, initialType, memberOptions]);

  if (!open) return null;

  const handleTypeChange = (next: JointAccountEntryType) => {
    setType(next);
    const nextKind: CustomCategoryKind = next === 'deposit' ? 'income' : 'expense';
    const allowed = [
      ...getVisibleBuiltInOptions(categoriesForType(next), customCategories, nextKind),
      ...getActiveCustomCategories(customCategories)
        .filter((c) => c.kind === nextKind)
        .map((c) => c.name),
    ];
    if (!allowed.some((c) => c.toLowerCase() === category.toLowerCase())) {
      setCategory(resolveDefaultJointCategory(next, customCategories));
    }
    if (next === 'expense' && !editingEntry) {
      setMemberKey(JOINT_POOL_MEMBER_ID);
    } else if (next !== 'expense' && memberKey === JOINT_POOL_MEMBER_ID) {
      const selfOpt = memberOptions.find((o) => o.isSelf) ?? memberOptions[0];
      setMemberKey(selfOpt?.key || 'self');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = Number(amount);
    if (!title.trim()) {
      setError('Please enter a short description.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Please enter an amount greater than 0.');
      return;
    }
    const isPool = type === 'expense' && memberKey === JOINT_POOL_MEMBER_ID;
    const chosen = isPool
      ? {
          memberId: JOINT_POOL_MEMBER_ID,
          name: JOINT_POOL_MEMBER_NAME,
          email: '',
        }
      : memberOptions.find((o) => o.key === memberKey) ?? memberOptions[0];

    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          accountId: account.id,
          accountName: account.name,
          type,
          title: title.trim(),
          amount: parsedAmount,
          category,
          date,
          notes: notes.trim(),
          memberId: chosen.memberId,
          memberName: chosen.name,
          memberEmail: chosen.email,
        },
        editingEntry?.id,
        !editingEntry && type !== 'withdrawal' && makeRecurring
          ? { frequency: recurringFreq }
          : undefined
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save entry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="joint-entry-modal-title"
        className="relative z-10 w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3
            id="joint-entry-modal-title"
            className="font-display text-base font-semibold text-slate-900"
          >
            {editingEntry
              ? 'Edit joint account entry'
              : type === 'deposit'
                ? 'Add deposit / salary'
                : type === 'expense'
                  ? 'Log joint spending'
                  : 'Record withdrawal'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'deposit', label: 'Deposit' },
                { id: 'expense', label: 'Spending' },
                { id: 'withdrawal', label: 'Withdrawal' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => handleTypeChange(t.id)}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  type === t.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div>
            <label htmlFor="je-title" className="block text-xs font-medium text-slate-700 mb-1">
              Description
            </label>
            <input
              id="je-title"
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                type === 'deposit'
                  ? 'e.g., Monthly salary transfer'
                  : type === 'expense'
                    ? 'e.g., Rent, groceries, utility bill'
                    : 'e.g., Transfer to personal savings'
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="je-amount" className="block text-xs font-medium text-slate-700 mb-1">
                Amount ({currency})
              </label>
              <input
                id="je-amount"
                type="number"
                required
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>

            <div>
              <label htmlFor="je-date" className="block text-xs font-medium text-slate-700 mb-1">
                Date
              </label>
              <input
                id="je-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <CategorySelect
                id="je-cat"
                label="Category"
                value={category}
                onChange={(next) => setCategory(next as JointEntryCategory)}
                builtInOptions={categoriesForType(type)}
                kind={type === 'deposit' ? 'income' : 'expense'}
                customCategories={customCategories}
                onAddCategory={onAddCategory}
                onRenameCategory={onRenameCategory}
                onDeleteCategory={onDeleteCategory}
                onOpenManageCategories={onOpenManageCategories}
                compact
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Shared with {account.name} members only
              </p>
            </div>

            <div>
              <label htmlFor="je-member" className="block text-xs font-medium text-slate-700 mb-1">
                {type === 'deposit' ? 'Sent by' : type === 'expense' ? 'Paid by' : 'Withdrawn by'}
              </label>
              <select
                id="je-member"
                value={memberKey}
                onChange={(e) => setMemberKey(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              >
                {type === 'expense' && (
                  <option value={JOINT_POOL_MEMBER_ID}>Jointly paid (from pool)</option>
                )}
                {memberOptions.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.isSelf ? `${m.name} (You)` : m.name}
                    {type === 'expense' ? ' — extra from own pocket' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {type === 'expense' && (
            <p className="text-[11px] text-slate-500 -mt-2">
              {memberKey === JOINT_POOL_MEMBER_ID
                ? 'Deducts from the joint account balance.'
                : `Tracked as extra paid by ${memberOptions.find((o) => o.key === memberKey)?.name || 'member'} — does not reduce the pool balance, and is deducted from their personal cash flow until reimbursed.`}
            </p>
          )}

          {!editingEntry && type !== 'withdrawal' && (
            <RecurringToggleSection
              enabled={makeRecurring}
              onToggle={() => setMakeRecurring((prev) => !prev)}
              frequency={recurringFreq}
              onChangeFrequency={setRecurringFreq}
              date={date}
              borderClassName="pt-3 border-t border-slate-100"
              description={`Auto-add this ${type === 'deposit' ? 'deposit' : 'spending'} to ${account.name} every cycle`}
            />
          )}

          <div>
            <label htmlFor="je-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Notes (optional)
            </label>
            <textarea
              id="je-notes"
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any reference number or note"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            />
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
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
              className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : editingEntry ? 'Save changes' : 'Save entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
