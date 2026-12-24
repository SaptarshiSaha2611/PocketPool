import { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type {
  CurrencyCode,
  CustomCategoryKind,
  CustomCategoryRecord,
  ExpenseCategory,
  IncomeCategory,
  JointAccountRecord,
  QuickPresetRecord,
  RecurringTargetType,
} from '../../types';
import type { QuickPresetInput } from '../../lib/firestoreService';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  MAX_AMOUNT,
  MAX_NOTES_LENGTH,
  MAX_TITLE_LENGTH,
} from '../../lib/validation';
import { CategorySelect } from '../CategorySelect';

interface QuickPresetModalProps {
  open: boolean;
  onClose: () => void;
  editingPreset: QuickPresetRecord | null;
  currency: CurrencyCode;
  jointAccounts: JointAccountRecord[];
  customCategories: CustomCategoryRecord[];
  onCreate: (input: QuickPresetInput) => Promise<void>;
  onUpdate: (presetId: string, input: QuickPresetInput) => Promise<void>;
  onDelete: (preset: QuickPresetRecord) => Promise<void>;
  onAddCategory: (name: string, kind: CustomCategoryKind) => Promise<CustomCategoryRecord>;
  onRenameCategory: (category: CustomCategoryRecord, newName: string) => Promise<string>;
  onDeleteCategory: (category: CustomCategoryRecord) => Promise<void>;
}

export function QuickPresetModal({
  open,
  onClose,
  editingPreset,
  currency,
  jointAccounts,
  customCategories,
  onCreate,
  onUpdate,
  onDelete,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
}: QuickPresetModalProps) {
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ExpenseCategory | IncomeCategory>('Dining');
  const [targetType, setTargetType] = useState<RecurringTargetType>('personal');
  const [targetAccountId, setTargetAccountId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingPreset) {
      setType(editingPreset.type);
      setTitle(editingPreset.title);
      setAmount(String(editingPreset.amount));
      setCategory(editingPreset.category);
      const validJoint =
        editingPreset.targetType === 'joint' &&
        editingPreset.targetAccountId &&
        jointAccounts.some((a) => a.id === editingPreset.targetAccountId);
      setTargetType(validJoint ? 'joint' : 'personal');
      setTargetAccountId(validJoint ? editingPreset.targetAccountId : jointAccounts[0]?.id || '');
      setNotes(editingPreset.notes || '');
    } else {
      setType('expense');
      setTitle('');
      setAmount('');
      setCategory('Dining');
      setTargetType('personal');
      setTargetAccountId(jointAccounts[0]?.id || '');
      setNotes('');
    }
    setError('');
    setSubmitting(false);
  }, [open, editingPreset, jointAccounts]);

  if (!open) return null;

  const handleTypeChange = (nextType: 'expense' | 'income') => {
    setType(nextType);
    const list = nextType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
    if (!list.includes(category)) {
      setCategory(nextType === 'expense' ? 'Dining' : 'Salary');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a button label (for example, Lunch or Sunday Snacks).');
      return;
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }
    if (numericAmount > MAX_AMOUNT) {
      setError(`Amount cannot exceed ${MAX_AMOUNT.toLocaleString()}.`);
      return;
    }

    const chosenJoint =
      targetType === 'joint' ? jointAccounts.find((a) => a.id === targetAccountId) : undefined;
    if (targetType === 'joint' && !chosenJoint) {
      setError('Choose a joint account or switch to Personal ledger.');
      return;
    }

    const payload: QuickPresetInput = {
      type,
      title: cleanTitle,
      amount: numericAmount,
      category,
      targetType: chosenJoint ? 'joint' : 'personal',
      targetAccountId: chosenJoint ? chosenJoint.id : '',
      targetAccountName: chosenJoint ? chosenJoint.name : '',
      notes: notes.trim(),
    };

    setSubmitting(true);
    try {
      if (editingPreset) {
        await onUpdate(editingPreset.id, payload);
      } else {
        await onCreate(payload);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save quick button.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingPreset) return;
    setSubmitting(true);
    setError('');
    try {
      await onDelete(editingPreset);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove quick button.');
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-preset-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <h2
            id="quick-preset-modal-title"
            className="font-display text-base font-semibold text-slate-900"
          >
            {editingPreset ? 'Edit quick button' : 'New quick button'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          <p className="text-xs text-slate-500">
            Save your frequent amount and category once. One tap on Overview logs it for today.
          </p>

          {/* Type switch */}
          <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => handleTypeChange('expense')}
              className={`py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                type === 'expense'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Expense
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('income')}
              className={`py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                type === 'income'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Income
            </button>
          </div>

          <div>
            <label
              htmlFor="qp-title"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Button name
            </label>
            <input
              id="qp-title"
              type="text"
              maxLength={MAX_TITLE_LENGTH}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Lunch or Sunday Snacks"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0D6E5C]"
              autoFocus
            />
          </div>

          <div>
            <label
              htmlFor="qp-amount"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Amount ({currency})
            </label>
            <input
              id="qp-amount"
              type="number"
              step="0.01"
              min="0.01"
              max={MAX_AMOUNT}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="60"
              className="w-full px-3 py-2 text-sm font-mono font-tabular bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0D6E5C]"
            />
          </div>

          <CategorySelect
            id="qp-category"
            label="Category"
            value={category}
            onChange={(next) => setCategory(next as ExpenseCategory | IncomeCategory)}
            builtInOptions={type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES}
            kind={type}
            customCategories={customCategories}
            onAddCategory={onAddCategory}
            onRenameCategory={onRenameCategory}
            onDeleteCategory={onDeleteCategory}
          />

          {jointAccounts.length > 0 && (
            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700">Save to</span>
              <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTargetType('personal')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    targetType === 'personal'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Personal ledger
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTargetType('joint');
                    if (!targetAccountId && jointAccounts[0]) {
                      setTargetAccountId(jointAccounts[0].id);
                    }
                  }}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    targetType === 'joint'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Joint account
                </button>
              </div>
              {targetType === 'joint' && (
                <select
                  aria-label="Target joint account"
                  value={targetAccountId}
                  onChange={(e) => setTargetAccountId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0D6E5C]"
                >
                  {jointAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="qp-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Notes (optional)
            </label>
            <input
              id="qp-notes"
              type="text"
              maxLength={MAX_NOTES_LENGTH}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Office canteen"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0D6E5C]"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-between gap-3 border-t border-slate-100">
            {editingPreset ? (
              <button
                type="button"
                onClick={() => void handleDelete()}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {submitting ? 'Saving...' : editingPreset ? 'Save changes' : 'Save button'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
