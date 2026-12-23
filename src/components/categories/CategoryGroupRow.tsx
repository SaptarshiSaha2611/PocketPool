import { Check, ChevronDown, ChevronRight, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { CustomCategoryRecord } from '../../types';
import { MAX_CATEGORY_LENGTH } from '../../lib/validation';
import type { CategoryGroupNode } from './categoryTree';

interface CategoryGroupRowProps {
  node: CategoryGroupNode;
  value: string;
  isExpanded: boolean;
  isParentSelectable: boolean;
  fallbackCategory: string;
  editingRecordId: string | null;
  editDraft: string;
  addingSub: boolean;
  newSubName: string;
  busy: boolean;
  onToggleExpand: (parentKey: string) => void;
  onSelect: (category: string) => void;
  onStartRename: (rec: CustomCategoryRecord, initialText: string) => void;
  onCancelRename: () => void;
  onChangeEditDraft: (val: string) => void;
  onSubmitRename: (rec: CustomCategoryRecord, parentPrefix?: string) => void;
  onDelete: (rec: CustomCategoryRecord, fallback: string) => void;
  onOpenAddSub: (parent: string) => void;
  onCloseAddSub: () => void;
  onChangeNewSubName: (val: string) => void;
  onSubmitAddSub: (parent: string) => void;
}

export function CategoryGroupRow({
  node,
  value,
  isExpanded,
  isParentSelectable,
  fallbackCategory,
  editingRecordId,
  editDraft,
  addingSub,
  newSubName,
  busy,
  onToggleExpand,
  onSelect,
  onStartRename,
  onCancelRename,
  onChangeEditDraft,
  onSubmitRename,
  onDelete,
  onOpenAddSub,
  onCloseAddSub,
  onChangeNewSubName,
  onSubmitAddSub,
}: CategoryGroupRowProps) {
  const key = node.parent.toLowerCase();
  const isSelectedParent = value.toLowerCase() === key;
  const isEditingParent = Boolean(
    node.customParentRecord && editingRecordId === node.customParentRecord.id
  );

  return (
    <div>
      <div
        className={`flex items-center gap-3 px-4 py-2.5 transition-colors ${
          isSelectedParent ? 'bg-[#ECF5F3]/70' : 'hover:bg-slate-50'
        }`}
      >
        <button
          type="button"
          onClick={() => onToggleExpand(key)}
          aria-label={isExpanded ? `Collapse ${node.parent}` : `Expand ${node.parent}`}
          className="w-8 h-8 rounded-full text-white text-sm font-semibold flex items-center justify-center shrink-0 cursor-pointer"
          style={{ backgroundColor: node.color }}
        >
          {node.parent[0]?.toUpperCase() || 'C'}
        </button>

        {isEditingParent && node.customParentRecord ? (
          <div className="flex-1 flex items-center gap-1.5 min-w-0">
            <input
              type="text"
              maxLength={MAX_CATEGORY_LENGTH}
              value={editDraft}
              onChange={(e) => onChangeEditDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onSubmitRename(node.customParentRecord!);
                }
              }}
              className="flex-1 min-w-0 px-2 py-1 text-sm border border-[#0D6E5C] rounded focus:outline-none"
              autoFocus
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => onSubmitRename(node.customParentRecord!)}
              aria-label="Save category name"
              className="p-1 text-[#0D6E5C] hover:bg-[#ECF5F3] rounded cursor-pointer"
            >
              <Check className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onCancelRename}
              aria-label="Cancel rename"
              className="p-1 text-slate-400 hover:bg-slate-100 rounded cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!isParentSelectable}
            onClick={() => {
              if (isParentSelectable) onSelect(node.parent);
            }}
            className="flex-1 min-w-0 text-left flex items-center gap-2 py-0.5 cursor-pointer disabled:cursor-default disabled:opacity-60"
          >
            <span
              className={`text-sm font-medium truncate ${
                isSelectedParent ? 'text-[#0D6E5C]' : 'text-slate-900'
              }`}
            >
              {node.parent}
            </span>
            {node.subcategories.length > 0 && (
              <span className="text-[11px] text-slate-400 shrink-0 font-tabular">
                {node.subcategories.length}
              </span>
            )}
            {isSelectedParent && <Check className="w-3.5 h-3.5 text-[#0D6E5C] shrink-0" />}
          </button>
        )}

        {!isEditingParent && (
          <div className="flex items-center gap-0.5 shrink-0">
            {node.customParentRecord && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onStartRename(node.customParentRecord!, node.parent)}
                  aria-label={`Rename ${node.parent}`}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onDelete(node.customParentRecord!, fallbackCategory)}
                  aria-label={`Delete ${node.parent}`}
                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onToggleExpand(key)}
              aria-label={
                isExpanded
                  ? `Collapse ${node.parent} subcategories`
                  : `Expand ${node.parent} subcategories`
              }
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded cursor-pointer"
            >
              {isExpanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
            </button>
          </div>
        )}
      </div>

      {isExpanded && (
        <div className="bg-slate-50/70 border-t border-slate-100 divide-y divide-slate-100/80">
          {node.subcategories.map((sub) => {
            const isSubSelected = value.toLowerCase() === sub.name.toLowerCase();
            const isEditingSub = editingRecordId === sub.record.id;
            return (
              <div
                key={sub.record.id}
                className={`flex items-center justify-between gap-2 pl-15 pr-4 py-2 ${
                  isSubSelected ? 'bg-[#ECF5F3]' : 'hover:bg-slate-100/70'
                }`}
              >
                {isEditingSub ? (
                  <div className="flex-1 flex items-center gap-1.5 min-w-0">
                    <input
                      type="text"
                      maxLength={MAX_CATEGORY_LENGTH - node.parent.length - 1}
                      value={editDraft}
                      onChange={(e) => onChangeEditDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          onSubmitRename(sub.record, node.parent);
                        }
                      }}
                      className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-[#0D6E5C] rounded focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onSubmitRename(sub.record, node.parent)}
                      aria-label="Save subcategory name"
                      className="p-1 text-[#0D6E5C] hover:bg-white rounded cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onCancelRename}
                      aria-label="Cancel rename"
                      className="p-1 text-slate-400 hover:bg-white rounded cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onSelect(sub.name)}
                      className="flex-1 min-w-0 text-left flex items-center gap-2 text-sm text-slate-700 hover:text-[#0D6E5C] cursor-pointer"
                    >
                      <span
                        className={`truncate ${
                          isSubSelected ? 'font-medium text-[#0D6E5C]' : ''
                        }`}
                      >
                        {sub.subName}
                      </span>
                      {isSubSelected && <Check className="w-3.5 h-3.5 text-[#0D6E5C] shrink-0" />}
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onStartRename(sub.record, sub.subName)}
                        aria-label={`Rename ${sub.subName}`}
                        className="p-1 text-slate-400 hover:text-slate-700 hover:bg-white rounded cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDelete(sub.record, node.parent)}
                        aria-label={`Delete ${sub.subName}`}
                        className="p-1 text-slate-400 hover:text-red-700 hover:bg-white rounded cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}

          {addingSub ? (
            <div className="pl-15 pr-4 py-2 flex items-center gap-2">
              <input
                type="text"
                maxLength={Math.max(8, MAX_CATEGORY_LENGTH - node.parent.length - 1)}
                value={newSubName}
                onChange={(e) => onChangeNewSubName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onSubmitAddSub(node.parent);
                  }
                }}
                placeholder={`Subcategory under ${node.parent}...`}
                className="flex-1 min-w-0 px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-md focus:border-[#0D6E5C] focus:outline-none"
                autoFocus
              />
              <button
                type="button"
                disabled={busy || !newSubName.trim()}
                onClick={() => onSubmitAddSub(node.parent)}
                className="px-2.5 py-1 text-xs font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-50 rounded-md cursor-pointer"
              >
                Add
              </button>
              <button
                type="button"
                onClick={onCloseAddSub}
                aria-label="Cancel add subcategory"
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAddSub(node.parent)}
              className="w-full pl-15 pr-4 py-2 text-left text-xs font-medium text-[#0D6E5C] hover:bg-[#ECF5F3]/60 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add subcategory to {node.parent}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
