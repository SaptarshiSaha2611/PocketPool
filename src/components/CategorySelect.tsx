import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ExternalLink, Plus, Search, X } from 'lucide-react';
import type { CustomCategoryKind, CustomCategoryRecord } from '../types';
import {
  formatCategoryPath,
  getCategoryBadgeColor,
  MAX_CATEGORY_LENGTH,
  splitCategoryPath,
  validateCategoryName,
} from '../lib/validation';
import {
  buildCategoryTree,
  filterCategoryTree,
  getActiveCustomCategories,
  getVisibleBuiltInOptions,
} from './categories/categoryTree';
import { CategoryGroupRow } from './categories/CategoryGroupRow';

interface CategorySelectProps {
  id: string;
  label?: string;
  value: string;
  onChange: (category: string) => void;
  builtInOptions: string[];
  kind: CustomCategoryKind;
  customCategories: CustomCategoryRecord[];
  onAddCategory: (name: string, kind: CustomCategoryKind) => Promise<CustomCategoryRecord>;
  onRenameCategory: (category: CustomCategoryRecord, newName: string) => Promise<string>;
  onDeleteCategory: (category: CustomCategoryRecord) => Promise<void>;
  disabled?: boolean;
  hiddenOptions?: string[];
  compact?: boolean;
  onOpenManageCategories?: () => void;
}

export function CategorySelect({
  id,
  label = 'Category',
  value,
  onChange,
  builtInOptions,
  kind,
  customCategories,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  disabled = false,
  hiddenOptions,
  compact = false,
  onOpenManageCategories,
}: CategorySelectProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedParents, setExpandedParents] = useState<Set<string>>(new Set());

  const [addingParent, setAddingParent] = useState(false);
  const [newParentName, setNewParentName] = useState('');
  const [addingSubFor, setAddingSubFor] = useState<string | null>(null);
  const [newSubName, setNewSubName] = useState('');
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const matchingCustom = useMemo(
    () => customCategories.filter((c) => c.kind === kind),
    [customCategories, kind]
  );

  const hiddenSet = useMemo(
    () => new Set((hiddenOptions || []).map((h) => h.trim().toLowerCase())),
    [hiddenOptions]
  );

  const activeCustom = useMemo(
    () => getActiveCustomCategories(matchingCustom),
    [matchingCustom]
  );

  const visibleBuiltInOptions = useMemo(
    () => getVisibleBuiltInOptions(builtInOptions, matchingCustom, kind),
    [builtInOptions, matchingCustom, kind]
  );

  const categoryTree = useMemo(
    () => buildCategoryTree(builtInOptions, matchingCustom, value, hiddenSet),
    [builtInOptions, matchingCustom, value, hiddenSet]
  );

  const filteredTree = useMemo(
    () => filterCategoryTree(categoryTree, searchQuery),
    [categoryTree, searchQuery]
  );

  useEffect(() => {
    if (!pickerOpen) return;
    setError('');
    setSearchQuery('');
    setAddingParent(false);
    setAddingSubFor(null);
    setEditingRecordId(null);
    setExpandedParents(value ? new Set([splitCategoryPath(value).parent.toLowerCase()]) : new Set());
  }, [pickerOpen, value]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (editingRecordId) setEditingRecordId(null);
      else if (addingSubFor) setAddingSubFor(null);
      else if (addingParent) setAddingParent(false);
      else setPickerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickerOpen, editingRecordId, addingSubFor, addingParent]);

  const toggleExpand = (parentKey: string) => {
    setExpandedParents((prev) => {
      const next = new Set(prev);
      if (next.has(parentKey)) next.delete(parentKey);
      else next.add(parentKey);
      return next;
    });
  };

  const selectValue = (nextValue: string) => {
    onChange(nextValue);
    setPickerOpen(false);
  };

  const handleAddParent = async () => {
    setError('');
    const cleaned = newParentName.trim().replace(/:/g, ' ');
    const err = validateCategoryName(cleaned);
    if (err) {
      setError(err);
      return;
    }
    const existing = categoryTree.find((n) => n.parent.toLowerCase() === cleaned.toLowerCase());
    if (existing) {
      setExpandedParents((prev) => new Set(prev).add(existing.parent.toLowerCase()));
      setAddingParent(false);
      setNewParentName('');
      selectValue(existing.parent);
      return;
    }
    setBusy(true);
    try {
      const created = await onAddCategory(cleaned, kind);
      setNewParentName('');
      setAddingParent(false);
      setExpandedParents((prev) => new Set(prev).add(created.name.toLowerCase()));
      onChange(created.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add category.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSub = async (parentName: string) => {
    setError('');
    const cleanedSub = newSubName.trim().replace(/:/g, ' ');
    if (!cleanedSub) {
      setError('Please enter a subcategory name.');
      return;
    }
    const fullPath = formatCategoryPath(parentName, cleanedSub);
    const err = validateCategoryName(fullPath);
    if (err) {
      setError(err);
      return;
    }
    const dup = activeCustom.find((c) => c.name.toLowerCase() === fullPath.toLowerCase());
    if (dup) {
      setNewSubName('');
      setAddingSubFor(null);
      selectValue(dup.name);
      return;
    }
    setBusy(true);
    try {
      const created = await onAddCategory(fullPath, kind);
      setNewSubName('');
      setAddingSubFor(null);
      onChange(created.name);
      setPickerOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add subcategory.');
    } finally {
      setBusy(false);
    }
  };

  const handleRename = async (rec: CustomCategoryRecord, parentPrefix?: string) => {
    setError('');
    const cleanedPart = editDraft.trim().replace(/:/g, ' ');
    if (!cleanedPart) {
      setError('Name cannot be empty.');
      return;
    }
    const nextFull = parentPrefix ? formatCategoryPath(parentPrefix, cleanedPart) : cleanedPart;
    const err = validateCategoryName(nextFull);
    if (err) {
      setError(err);
      return;
    }
    if (nextFull === rec.name) {
      setEditingRecordId(null);
      return;
    }
    setBusy(true);
    try {
      const saved = await onRenameCategory(rec, nextFull);
      if (value === rec.name) onChange(saved);
      setEditingRecordId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not rename.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (rec: CustomCategoryRecord, fallback: string) => {
    setError('');
    setBusy(true);
    try {
      await onDeleteCategory(rec);
      if (value === rec.name) onChange(fallback);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete.');
    } finally {
      setBusy(false);
    }
  };

  const selectedParts = splitCategoryPath(value);
  const selectedColor = getCategoryBadgeColor(value || 'Other');
  const selectedInitial = (selectedParts.parent[0] || 'C').toUpperCase();

  return (
    <div>
      <label
        htmlFor={id}
        className={`block text-xs font-medium text-slate-700 ${compact ? 'mb-1' : 'mb-1.5'}`}
      >
        {label}
      </label>

      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => setPickerOpen(true)}
        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 hover:border-slate-300 disabled:bg-slate-50 disabled:cursor-not-allowed rounded-lg focus:border-[#0D6E5C] flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-6 h-6 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0"
            style={{ backgroundColor: selectedColor }}
            aria-hidden="true"
          >
            {selectedInitial}
          </span>
          <span className="truncate text-slate-900">
            {selectedParts.parent}
            {selectedParts.sub && (
              <>
                <span className="text-slate-400">:</span>
                <span className="text-slate-600">{selectedParts.sub}</span>
              </>
            )}
          </span>
        </span>
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      {pickerOpen && !disabled && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/50"
          onClick={() => setPickerOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Category and subcategory picker"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col max-h-[82vh] shadow-xl"
          >
            <div className="px-4 py-3 bg-[#0D6E5C] text-white flex items-center justify-between gap-3">
              <h3 className="font-display text-base font-semibold truncate">
                Category:Subcategory
              </h3>
              <div className="flex items-center gap-1 shrink-0">
                {onOpenManageCategories && (
                  <button
                    type="button"
                    onClick={() => {
                      setPickerOpen(false);
                      onOpenManageCategories();
                    }}
                    title="Open dedicated Categories tab for full management"
                    aria-label="Open dedicated Categories tab"
                    className="p-1.5 rounded-lg hover:bg-white/15 transition-colors cursor-pointer text-white/90 hover:text-white"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setNewParentName('');
                    setAddingParent((prev) => !prev);
                  }}
                  aria-label="Add new category"
                  title="Add new category"
                  className="p-1.5 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
                >
                  <Plus className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  aria-label="Close category picker"
                  className="p-1.5 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="px-3.5 py-2.5 border-b border-slate-100 bg-slate-50/70">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search categories or subcategories..."
                  className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C] focus:outline-none"
                />
              </div>
            </div>

            {addingParent && (
              <div className="px-3.5 py-3 border-b border-slate-200 bg-[#ECF5F3]/50 space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={MAX_CATEGORY_LENGTH}
                    value={newParentName}
                    onChange={(e) => {
                      setNewParentName(e.target.value);
                      if (error) setError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddParent();
                      }
                    }}
                    placeholder={
                      kind === 'income'
                        ? 'New category (e.g., Bonus, Rent)'
                        : 'New category (e.g., Automobile, Loan)'
                    }
                    className="flex-1 min-w-0 px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C] focus:outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    disabled={busy || !newParentName.trim()}
                    onClick={() => void handleAddParent()}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>
            )}

            {error && (
              <p role="alert" className="px-4 py-2 text-xs text-red-700 bg-red-50 border-b border-red-100">
                {error}
              </p>
            )}

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {filteredTree.length === 0 ? (
                <div className="py-10 px-6 text-center space-y-3">
                  <p className="text-sm text-slate-500">
                    No category matches &ldquo;{searchQuery}&rdquo;.
                  </p>
                  {searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setNewParentName(searchQuery.trim());
                        setAddingParent(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add &ldquo;{searchQuery.trim()}&rdquo;
                    </button>
                  )}
                </div>
              ) : (
                filteredTree.map((node) => {
                  const key = node.parent.toLowerCase();
                  const fallback =
                    visibleBuiltInOptions.find((b) => b.toLowerCase() !== key) ||
                    categoryTree.find((n) => n.parent.toLowerCase() !== key)?.parent ||
                    'Other';
                  return (
                    <CategoryGroupRow
                      key={node.parent}
                      node={node}
                      kind={kind}
                      value={value}
                      isExpanded={searchQuery.trim().length > 0 || expandedParents.has(key)}
                      isParentSelectable={!hiddenSet.has(key) || value.toLowerCase() === key}
                      fallbackCategory={fallback}
                      editingRecordId={editingRecordId}
                      editDraft={editDraft}
                      addingSub={addingSubFor === node.parent}
                      newSubName={newSubName}
                      busy={busy}
                      onToggleExpand={toggleExpand}
                      onSelect={selectValue}
                      onStartRename={(rec, text) => {
                        setError('');
                        setEditingRecordId(rec.id);
                        setEditDraft(text);
                      }}
                      onCancelRename={() => setEditingRecordId(null)}
                      onChangeEditDraft={setEditDraft}
                      onSubmitRename={(rec, prefix) => void handleRename(rec, prefix)}
                      onDelete={(rec, fallback) => void handleDelete(rec, fallback)}
                      onOpenAddSub={(parent) => {
                        setError('');
                        setNewSubName('');
                        setAddingSubFor(parent);
                      }}
                      onCloseAddSub={() => {
                        setAddingSubFor(null);
                        setNewSubName('');
                      }}
                      onChangeNewSubName={(val) => {
                        setNewSubName(val);
                        if (error) setError('');
                      }}
                      onSubmitAddSub={(parent) => void handleAddSub(parent)}
                    />
                  );
                })
              )}
            </div>

            {onOpenManageCategories && (
              <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">Need full edit/delete options?</span>
                <button
                  type="button"
                  onClick={() => {
                    setPickerOpen(false);
                    onOpenManageCategories();
                  }}
                  className="font-semibold text-[#0D6E5C] hover:text-[#0A5748] hover:underline cursor-pointer inline-flex items-center gap-1"
                >
                  <span>Open Categories tab</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
