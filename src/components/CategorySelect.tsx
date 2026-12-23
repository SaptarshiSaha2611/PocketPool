import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { CustomCategoryKind, CustomCategoryRecord } from '../types';
import {
  formatCategoryPath,
  getCategoryBadgeColor,
  MAX_CATEGORY_LENGTH,
  splitCategoryPath,
  validateCategoryName,
} from '../lib/validation';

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
  /** Option values to hide from selection (e.g. categories that already have a budget). */
  hiddenOptions?: string[];
  /** Compact spacing for side-by-side modal fields. */
  compact?: boolean;
}

interface SubGroupItem {
  name: string; // Full "Parent:Sub"
  subName: string; // Just "Sub"
  record: CustomCategoryRecord;
}

interface CategoryGroupNode {
  parent: string;
  color: string;
  isBuiltIn: boolean;
  customParentRecord?: CustomCategoryRecord;
  subcategories: SubGroupItem[];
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
}: CategorySelectProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedParents, setExpandedParents] = useState<Set<string>>(new Set());

  // Add top-level category state
  const [addingParent, setAddingParent] = useState(false);
  const [newParentName, setNewParentName] = useState('');

  // Add subcategory state (keyed by parent name)
  const [addingSubFor, setAddingSubFor] = useState<string | null>(null);
  const [newSubName, setNewSubName] = useState('');

  // Rename state (for either parent or sub CustomCategoryRecord)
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

  // Build hierarchical Category -> Subcategory tree sorted alphabetically
  const categoryTree = useMemo<CategoryGroupNode[]>(() => {
    const map = new Map<string, CategoryGroupNode>();
    const ensureNode = (parentRaw: string, isBuiltIn: boolean): CategoryGroupNode => {
      const parent = parentRaw.trim();
      const key = parent.toLowerCase();
      let existing = map.get(key);
      if (!existing) {
        existing = {
          parent,
          color: getCategoryBadgeColor(parent),
          isBuiltIn,
          subcategories: [],
        };
        map.set(key, existing);
      } else if (isBuiltIn) {
        existing.isBuiltIn = true;
      }
      return existing;
    };

    for (const b of builtInOptions) {
      const { parent } = splitCategoryPath(b);
      ensureNode(parent, true);
    }

    // Add current value parent if not already present (e.g. partner's joint category)
    if (value) {
      const { parent } = splitCategoryPath(value);
      ensureNode(parent, false);
    }

    for (const rec of matchingCustom) {
      const { parent, sub } = splitCategoryPath(rec.name);
      const node = ensureNode(parent, false);
      if (!sub) {
        node.customParentRecord = rec;
      } else {
        if (!node.subcategories.some((s) => s.subName.toLowerCase() === sub.toLowerCase())) {
          node.subcategories.push({
            name: formatCategoryPath(node.parent, sub),
            subName: sub,
            record: rec,
          });
        }
      }
    }

    const list = Array.from(map.values()).filter((node) => {
      const parentHidden =
        hiddenSet.has(node.parent.toLowerCase()) && node.parent.toLowerCase() !== value.toLowerCase();
      const visibleSubs = node.subcategories.filter(
        (s) => !hiddenSet.has(s.name.toLowerCase()) || s.name.toLowerCase() === value.toLowerCase()
      );
      node.subcategories = visibleSubs.sort((a, b) => a.subName.localeCompare(b.subName));
      return !parentHidden || node.subcategories.length > 0;
    });

    return list.sort((a, b) => a.parent.localeCompare(b.parent));
  }, [builtInOptions, matchingCustom, value, hiddenSet]);

  // Filter tree by search query (auto-expands matching parents while searching)
  const filteredTree = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return categoryTree;
    const out: CategoryGroupNode[] = [];
    for (const node of categoryTree) {
      const parentMatches = node.parent.toLowerCase().includes(q);
      const matchedSubs = node.subcategories.filter((s) => s.subName.toLowerCase().includes(q));
      if (parentMatches || matchedSubs.length > 0) {
        out.push({
          ...node,
          subcategories: parentMatches ? node.subcategories : matchedSubs,
        });
      }
    }
    return out;
  }, [categoryTree, searchQuery]);

  // Keep selected parent expanded when opening the picker
  useEffect(() => {
    if (!pickerOpen) return;
    setError('');
    setSearchQuery('');
    setAddingParent(false);
    setAddingSubFor(null);
    setEditingRecordId(null);
    if (value) {
      const { parent } = splitCategoryPath(value);
      setExpandedParents(new Set([parent.toLowerCase()]));
    } else {
      setExpandedParents(new Set());
    }
  }, [pickerOpen, value]);

  // Close picker on Escape if no inline edit is active
  useEffect(() => {
    if (!pickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (editingRecordId) {
          setEditingRecordId(null);
        } else if (addingSubFor) {
          setAddingSubFor(null);
        } else if (addingParent) {
          setAddingParent(false);
        } else {
          setPickerOpen(false);
        }
      }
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
    const dup = matchingCustom.find((c) => c.name.toLowerCase() === fullPath.toLowerCase());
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

  const startRename = (rec: CustomCategoryRecord, initialText: string) => {
    setError('');
    setEditingRecordId(rec.id);
    setEditDraft(initialText);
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
      if (value === rec.name) {
        onChange(saved);
      }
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
      if (value === rec.name) {
        onChange(fallback);
      }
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

      {/* Expandable Category:Subcategory Picker Overlay */}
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
            {/* Header */}
            <div className="px-4 py-3 bg-[#0D6E5C] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="font-display text-base font-semibold truncate">
                  Category:Subcategory
                </h3>
              </div>
              <div className="flex items-center gap-1 shrink-0">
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

            {/* Search bar */}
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

            {/* Inline Add Category Form */}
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

            {/* Accordion List */}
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
                  const isSearching = searchQuery.trim().length > 0;
                  const isExpanded = isSearching || expandedParents.has(key);
                  const isSelectedParent = value.toLowerCase() === key;
                  const isEditingParent =
                    node.customParentRecord && editingRecordId === node.customParentRecord.id;
                  const isAddingSub = addingSubFor === node.parent;
                  const isParentSelectable =
                    !hiddenSet.has(key) || value.toLowerCase() === key;

                  return (
                    <div key={node.parent}>
                      {/* Parent Row */}
                      <div
                        className={`flex items-center gap-3 px-4 py-2.5 transition-colors ${
                          isSelectedParent ? 'bg-[#ECF5F3]/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleExpand(key)}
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
                              onChange={(e) => setEditDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleRename(node.customParentRecord!);
                                }
                              }}
                              className="flex-1 min-w-0 px-2 py-1 text-sm border border-[#0D6E5C] rounded focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRename(node.customParentRecord!)}
                              aria-label="Save category name"
                              className="p-1 text-[#0D6E5C] hover:bg-[#ECF5F3] rounded cursor-pointer"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRecordId(null)}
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
                              if (isParentSelectable) selectValue(node.parent);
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
                            {isSelectedParent && (
                              <Check className="w-3.5 h-3.5 text-[#0D6E5C] shrink-0" />
                            )}
                          </button>
                        )}

                        {!isEditingParent && (
                          <div className="flex items-center gap-0.5 shrink-0">
                            {node.customParentRecord && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => startRename(node.customParentRecord!, node.parent)}
                                  aria-label={`Rename ${node.parent}`}
                                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleDelete(
                                      node.customParentRecord!,
                                      builtInOptions[0] || 'Other'
                                    )
                                  }
                                  aria-label={`Delete ${node.parent}`}
                                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleExpand(key)}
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

                      {/* Subcategory Children */}
                      {isExpanded && (
                        <div className="bg-slate-50/70 border-t border-slate-100 divide-y divide-slate-100/80">
                          {node.subcategories.map((sub) => {
                            const isSubSelected =
                              value.toLowerCase() === sub.name.toLowerCase();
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
                                      onChange={(e) => setEditDraft(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          void handleRename(sub.record, node.parent);
                                        }
                                      }}
                                      className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-[#0D6E5C] rounded focus:outline-none"
                                      autoFocus
                                    />
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleRename(sub.record, node.parent)}
                                      aria-label="Save subcategory name"
                                      className="p-1 text-[#0D6E5C] hover:bg-white rounded cursor-pointer"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingRecordId(null)}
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
                                      onClick={() => selectValue(sub.name)}
                                      className="flex-1 min-w-0 text-left flex items-center gap-2 text-sm text-slate-700 hover:text-[#0D6E5C] cursor-pointer"
                                    >
                                      <span
                                        className={`truncate ${
                                          isSubSelected ? 'font-medium text-[#0D6E5C]' : ''
                                        }`}
                                      >
                                        {sub.subName}
                                      </span>
                                      {isSubSelected && (
                                        <Check className="w-3.5 h-3.5 text-[#0D6E5C] shrink-0" />
                                      )}
                                    </button>
                                    <div className="flex items-center gap-0.5 shrink-0">
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => startRename(sub.record, sub.subName)}
                                        aria-label={`Rename ${sub.subName}`}
                                        className="p-1 text-slate-400 hover:text-slate-700 hover:bg-white rounded cursor-pointer"
                                      >
                                        <Pencil className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void handleDelete(sub.record, node.parent)}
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

                          {/* Inline + Add subcategory */}
                          {isAddingSub ? (
                            <div className="pl-15 pr-4 py-2 flex items-center gap-2">
                              <input
                                type="text"
                                maxLength={Math.max(8, MAX_CATEGORY_LENGTH - node.parent.length - 1)}
                                value={newSubName}
                                onChange={(e) => {
                                  setNewSubName(e.target.value);
                                  if (error) setError('');
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleAddSub(node.parent);
                                  }
                                }}
                                placeholder={`Subcategory under ${node.parent}...`}
                                className="flex-1 min-w-0 px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-md focus:border-[#0D6E5C] focus:outline-none"
                                autoFocus
                              />
                              <button
                                type="button"
                                disabled={busy || !newSubName.trim()}
                                onClick={() => void handleAddSub(node.parent)}
                                className="px-2.5 py-1 text-xs font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-50 rounded-md cursor-pointer"
                              >
                                Add
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAddingSubFor(null);
                                  setNewSubName('');
                                }}
                                aria-label="Cancel add subcategory"
                                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setError('');
                                setNewSubName('');
                                setAddingSubFor(node.parent);
                              }}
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
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
