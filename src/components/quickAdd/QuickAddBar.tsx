import { useState } from 'react';
import { Pencil, Plus, Zap } from 'lucide-react';
import type {
  CurrencyCode,
  CustomCategoryKind,
  CustomCategoryRecord,
  JointAccountRecord,
  QuickPresetRecord,
} from '../../types';
import type { QuickPresetInput } from '../../lib/firestoreService';
import { formatCurrency } from '../../lib/accounting';
import { QuickPresetModal } from './QuickPresetModal';

interface QuickAddBarProps {
  presets: QuickPresetRecord[];
  currency: CurrencyCode;
  busyPresetId: string | null;
  jointAccounts: JointAccountRecord[];
  customCategories: CustomCategoryRecord[];
  onRunPreset: (preset: QuickPresetRecord) => Promise<void>;
  onCreatePreset: (input: QuickPresetInput) => Promise<void>;
  onUpdatePreset: (presetId: string, input: QuickPresetInput) => Promise<void>;
  onDeletePreset: (preset: QuickPresetRecord) => Promise<void>;
  onAddCategory: (name: string, kind: CustomCategoryKind) => Promise<CustomCategoryRecord>;
  onRenameCategory: (category: CustomCategoryRecord, newName: string) => Promise<string>;
  onDeleteCategory: (category: CustomCategoryRecord) => Promise<void>;
}

export function QuickAddBar({
  presets,
  currency,
  busyPresetId,
  jointAccounts,
  customCategories,
  onRunPreset,
  onCreatePreset,
  onUpdatePreset,
  onDeletePreset,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
}: QuickAddBarProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPreset, setEditingPreset] = useState<QuickPresetRecord | null>(null);

  const openCreate = () => {
    setEditingPreset(null);
    setModalOpen(true);
  };

  const openEdit = (preset: QuickPresetRecord) => {
    setEditingPreset(preset);
    setModalOpen(true);
  };

  return (
    <>
      <section className="bg-white border border-slate-200 rounded-xl px-4 py-3.5 sm:px-5 sm:py-4">
        <div className="flex items-center justify-between gap-3 mb-2.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Zap className="w-3.5 h-3.5 text-[#0D6E5C] shrink-0" />
            <h2 className="text-xs font-semibold text-slate-800">Quick add</h2>
            <span className="text-xs text-slate-400 hidden sm:inline">
              · One tap saves for today
            </span>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0D6E5C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New button</span>
          </button>
        </div>

        {presets.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Save daily or frequent entries like Lunch or Sunday Snacks for one-tap logging.
            </span>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add first button</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {presets.map((preset) => {
              const isBusy = busyPresetId === preset.id;
              const isIncome = preset.type === 'income';
              const isJoint = preset.targetType === 'joint' && Boolean(preset.targetAccountId);
              return (
                <div
                  key={preset.id}
                  className="inline-flex items-stretch rounded-lg border border-slate-200 bg-slate-50/70 hover:border-[#0D6E5C]/50 hover:bg-[#ECF5F3]/60 transition-colors overflow-hidden max-w-full"
                >
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void onRunPreset(preset)}
                    title={`Log ${preset.title} (${formatCurrency(preset.amount, currency)}) for today`}
                    className="inline-flex items-center gap-2 px-3 py-2 text-left disabled:opacity-60 cursor-pointer min-w-0"
                  >
                    <span className="text-xs font-medium text-slate-900 truncate max-w-[160px]">
                      {isBusy ? 'Saving...' : preset.title}
                    </span>
                    <span
                      className={`font-mono text-xs font-semibold font-tabular whitespace-nowrap ${
                        isIncome ? 'text-[#0D6E5C]' : 'text-slate-700'
                      }`}
                    >
                      {isIncome ? '+' : ''}
                      {formatCurrency(preset.amount, currency)}
                    </span>
                    {isJoint && preset.targetAccountName && (
                      <span className="text-[11px] text-slate-500 border-l border-slate-200 pl-2 truncate max-w-[96px]">
                        {preset.targetAccountName}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(preset)}
                    aria-label={`Edit ${preset.title}`}
                    title={`Edit ${preset.title}`}
                    className="px-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100/90 border-l border-slate-200/80 transition-colors cursor-pointer shrink-0"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <QuickPresetModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingPreset(null);
        }}
        editingPreset={editingPreset}
        currency={currency}
        jointAccounts={jointAccounts}
        customCategories={customCategories}
        onCreate={onCreatePreset}
        onUpdate={onUpdatePreset}
        onDelete={onDeletePreset}
        onAddCategory={onAddCategory}
        onRenameCategory={onRenameCategory}
        onDeleteCategory={onDeleteCategory}
      />
    </>
  );
}
