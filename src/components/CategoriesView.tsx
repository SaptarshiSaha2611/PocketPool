import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  FolderPlus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Tag,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CustomCategoryKind,
  CustomCategoryRecord,
  CurrencyCode,
  TransactionRecord,
} from '../types';
import { formatCurrency } from '../lib/accounting';
import {
  EXPENSE_CATEGORIES,
  formatCategoryPath,
  getCategoryBadgeColor,
  INCOME_CATEGORIES,
  MAX_CATEGORY_LENGTH,
  splitCategoryPath,
  validateCategoryName,
} from '../lib/validation';
import {
  buildCategoryTree,
  createVirtualBuiltInRecord,
  filterCategoryTree,
  getActiveCustomCategories,
  getHiddenBuiltInRecords,
  isVirtualBuiltInRecord,
} from './categories/categoryTree';

interface CategoriesViewProps {
  customCategories: CustomCategoryRecord[];
  transactions: TransactionRecord[];
  currency: CurrencyCode;
  onAddCategory: (name: string, kind: CustomCategoryKind) => Promise<CustomCategoryRecord>;
  onRenameCategory: (category: CustomCategoryRecord, newName: string) => Promise<string>;
  onDeleteCategory: (
    category: CustomCategoryRecord,
    childCategoryIds?: string[]
  ) => Promise<void>;
  onRestoreBuiltInCategories?: (kind: CustomCategoryKind) => Promise<void>;
  onNavigateToTransactions?: (categoryFilter?: string) => void;
}

export function CategoriesView({
  customCategories,
  transactions,
  currency,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onRestoreBuiltInCategories,
  onNavigateToTransactions,
}: CategoriesViewProps) {
  const [activeKind, setActiveKind] = useState<CustomCategoryKind>('expense');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [addParentModalOpen, setAddParentModalOpen] = useState(false);
  const [newParentName, setNewParentName] = useState('');
  const [newParentInitialSub, setNewParentInitialSub] = useState('');
  const [addParentError, setAddParentError] = useState('');
  const [addParentBusy, setAddParentBusy] = useState(false);

  const [addSubModalTarget, setAddSubModalTarget] = useState<string | null>(null);
  const [newSubName, setNewSubName] = useState('');
  const [addSubError, setAddSubError] = useState('');
  const [addSubBusy, setAddSubBusy] = useState(false);

  const [editingTarget, setEditingTarget] = useState<{
    record: CustomCategoryRecord;
    parentPrefix?: string;
    displayName: string;
    isSub: boolean;
  } | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editError, setEditError] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<{
    record: CustomCategoryRecord;
    displayName: string;
    isSub: boolean;
    parentName: string;
    childCategoryIds?: string[];
  } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);

  // Built-in categories based on active kind
  const builtInOptions = activeKind === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  const matchingCustom = useMemo(
    () => customCategories.filter((c) => c.kind === activeKind),
    [customCategories, activeKind]
  );

  const activeCustom = useMemo(
    () => getActiveCustomCategories(matchingCustom),
    [matchingCustom]
  );

  const hiddenBuiltIns = useMemo(
    () => getHiddenBuiltInRecords(customCategories, activeKind),
    [customCategories, activeKind]
  );

  const categoryTree = useMemo(
    () => buildCategoryTree(builtInOptions, matchingCustom, '', new Set()),
    [builtInOptions, matchingCustom]
  );

  const filteredTree = useMemo(
    () => filterCategoryTree(categoryTree, searchQuery),
    [categoryTree, searchQuery]
  );

  // Compute transaction usage counts and totals
  const usageStats = useMemo(() => {
    const parentStats: Record<string, { count: number; total: number }> = {};
    const exactStats: Record<string, { count: number; total: number }> = {};

    for (const tx of transactions) {
      if (!tx.category) continue;
      const { parent } = splitCategoryPath(tx.category);
      const parentKey = parent.toLowerCase();
      const exactKey = tx.category.toLowerCase();

      // Track exact
      if (!exactStats[exactKey]) exactStats[exactKey] = { count: 0, total: 0 };
      exactStats[exactKey].count += 1;
      exactStats[exactKey].total += tx.amount;

      // Track parent
      if (!parentStats[parentKey]) parentStats[parentKey] = { count: 0, total: 0 };
      parentStats[parentKey].count += 1;
      parentStats[parentKey].total += tx.amount;
    }

    return { parentStats, exactStats };
  }, [transactions]);

  // Overall metrics
  const totalParents = categoryTree.length;
  const totalSubcategories = categoryTree.reduce((acc, node) => acc + node.subcategories.length, 0);
  const totalCustom = activeCustom.length;

  // Handlers for Add Parent
  const handleOpenAddParent = () => {
    setNewParentName('');
    setNewParentInitialSub('');
    setAddParentError('');
    setAddParentModalOpen(true);
  };

  const handleSaveAddParent = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddParentError('');
    const cleanParent = newParentName.trim().replace(/:/g, ' ');
    const err = validateCategoryName(cleanParent);
    if (err) {
      setAddParentError(err);
      return;
    }

    const dup = categoryTree.find((n) => n.parent.toLowerCase() === cleanParent.toLowerCase());
    if (dup && !newParentInitialSub.trim()) {
      setAddParentError(`Category "${dup.parent}" already exists.`);
      return;
    }

    setAddParentBusy(true);
    try {
      if (!dup) {
        await onAddCategory(cleanParent, activeKind);
      }
      if (newParentInitialSub.trim()) {
        const cleanSub = newParentInitialSub.trim().replace(/:/g, ' ');
        const fullSub = formatCategoryPath(cleanParent, cleanSub);
        const subErr = validateCategoryName(fullSub);
        if (!subErr) {
          await onAddCategory(fullSub, activeKind);
        }
      }
      setAddParentModalOpen(false);
      setNewParentName('');
      setNewParentInitialSub('');
    } catch (e) {
      setAddParentError(e instanceof Error ? e.message : 'Could not add category.');
    } finally {
      setAddParentBusy(false);
    }
  };

  // Handlers for Add Subcategory
  const handleOpenAddSub = (parentName: string) => {
    setAddSubModalTarget(parentName);
    setNewSubName('');
    setAddSubError('');
  };

  const handleSaveAddSub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addSubModalTarget) return;
    setAddSubError('');
    const cleanSub = newSubName.trim().replace(/:/g, ' ');
    if (!cleanSub) {
      setAddSubError('Please enter a subcategory name.');
      return;
    }
    const fullPath = formatCategoryPath(addSubModalTarget, cleanSub);
    const err = validateCategoryName(fullPath);
    if (err) {
      setAddSubError(err);
      return;
    }
    const dup = activeCustom.find((c) => c.name.toLowerCase() === fullPath.toLowerCase());
    if (dup) {
      setAddSubError(`Subcategory "${cleanSub}" already exists under ${addSubModalTarget}.`);
      return;
    }

    setAddSubBusy(true);
    try {
      await onAddCategory(fullPath, activeKind);
      setAddSubModalTarget(null);
      setNewSubName('');
    } catch (e) {
      setAddSubError(e instanceof Error ? e.message : 'Could not add subcategory.');
    } finally {
      setAddSubBusy(false);
    }
  };

  // Handlers for Edit
  const handleOpenEdit = (
    record: CustomCategoryRecord,
    displayName: string,
    isSub: boolean,
    parentPrefix?: string
  ) => {
    setEditingTarget({ record, parentPrefix, displayName, isSub });
    setEditDraft(displayName);
    setEditError('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTarget) return;
    setEditError('');
    const cleanDraft = editDraft.trim().replace(/:/g, ' ');
    if (!cleanDraft) {
      setEditError('Name cannot be empty.');
      return;
    }
    const nextFull = editingTarget.parentPrefix
      ? formatCategoryPath(editingTarget.parentPrefix, cleanDraft)
      : cleanDraft;
    const err = validateCategoryName(nextFull);
    if (err) {
      setEditError(err);
      return;
    }
    if (nextFull === editingTarget.record.name) {
      setEditingTarget(null);
      return;
    }

    setEditBusy(true);
    try {
      await onRenameCategory(editingTarget.record, nextFull);
      setEditingTarget(null);
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Could not rename category.');
    } finally {
      setEditBusy(false);
    }
  };

  // Handlers for Delete
  const handleOpenDelete = (
    record: CustomCategoryRecord,
    displayName: string,
    isSub: boolean,
    parentName: string,
    childCategoryIds: string[] = []
  ) => {
    setDeleteConfirmTarget({ record, displayName, isSub, parentName, childCategoryIds });
    setDeleteError('');
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmTarget) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await onDeleteCategory(
        deleteConfirmTarget.record,
        deleteConfirmTarget.childCategoryIds || []
      );
      setDeleteConfirmTarget(null);
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'Could not delete category.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleRestoreDefaults = async () => {
    if (!onRestoreBuiltInCategories || hiddenBuiltIns.length === 0) return;
    setRestoreBusy(true);
    try {
      await onRestoreBuiltInCategories(activeKind);
    } finally {
      setRestoreBusy(false);
    }
  };

  // Usage info for delete confirmation modal
  const deleteTargetUsage = useMemo(() => {
    if (!deleteConfirmTarget) return 0;
    const key = deleteConfirmTarget.record.name.toLowerCase();
    if (deleteConfirmTarget.isSub) {
      return usageStats.exactStats[key]?.count || 0;
    }
    return usageStats.parentStats[key]?.count || 0;
  }, [deleteConfirmTarget, usageStats]);

  return (
    <div className="space-y-6">
      {/* Top Header & Kind Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold font-display text-slate-900 tracking-tight flex items-center gap-2">
            <Tags className="w-5 h-5 text-[#0D6E5C]" />
            <span>Categories &amp; Subcategories</span>
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Create, rename, and delete built-in or custom categories and subcategories for your ledger.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenAddParent}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Add category</span>
        </button>
      </div>

      {/* Kind Toggle Tabs & Stats */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        {/* Toggle between Expense and Income */}
        <div className="inline-flex p-1 bg-slate-100 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveKind('expense');
              setSearchQuery('');
            }}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
              activeKind === 'expense'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Expense Categories
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveKind('income');
              setSearchQuery('');
            }}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
              activeKind === 'income'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Income Categories
          </button>
        </div>

        {/* Counters summary */}
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 font-medium">
          <div>
            <span className="font-semibold text-slate-900 font-mono font-tabular mr-1">
              {totalParents}
            </span>
            Categories
          </div>
          <span className="text-slate-300">·</span>
          <div>
            <span className="font-semibold text-slate-900 font-mono font-tabular mr-1">
              {totalSubcategories}
            </span>
            Subcategories
          </div>
          <span className="text-slate-300">·</span>
          <div>
            <span className="font-semibold text-[#0D6E5C] font-mono font-tabular mr-1">
              {totalCustom}
            </span>
            Custom
          </div>
          {onRestoreBuiltInCategories && hiddenBuiltIns.length > 0 && (
            <>
              <span className="text-slate-300">·</span>
              <button
                type="button"
                disabled={restoreBusy}
                onClick={() => void handleRestoreDefaults()}
                className="inline-flex items-center gap-1.5 text-[#0D6E5C] hover:text-[#0A5748] font-semibold hover:underline disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {restoreBusy
                    ? 'Restoring...'
                    : `Restore defaults (${hiddenBuiltIns.length})`}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Search Input */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={`Search ${activeKind} categories or subcategories...`}
          className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C] focus:outline-none focus:ring-1 focus:ring-[#0D6E5C]/20"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 rounded-full"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Categories Cards Grid */}
      {filteredTree.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <div className="w-11 h-11 mx-auto rounded-full bg-slate-100 text-slate-500 flex items-center justify-center">
            <Tags className="w-5 h-5" />
          </div>
          <h3 className="text-base font-semibold text-slate-900">
            {searchQuery ? `No category matches "${searchQuery}"` : 'No categories found'}
          </h3>
          <p className="text-sm text-slate-500 max-w-sm mx-auto">
            {searchQuery
              ? 'Try another search term or click below to add it as a new category.'
              : 'Add your first custom category to get started.'}
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={handleOpenAddParent}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{searchQuery ? `Add "${searchQuery}"` : 'Add category'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredTree.map((node) => {
            const pKey = node.parent.toLowerCase();
            const parentUsage = usageStats.parentStats[pKey] || { count: 0, total: 0 };
            const initial = (node.parent[0] || 'C').toUpperCase();
            const isCustomParent = Boolean(node.customParentRecord);
            const parentRecord =
              node.customParentRecord ?? createVirtualBuiltInRecord(activeKind, node.parent);
            const childIds = node.subcategories.map((s) => s.record.id);

            return (
              <div
                key={node.parent}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 hover:border-slate-300 transition-colors shadow-xs"
              >
                {/* Parent Category Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-full text-white font-bold text-base flex items-center justify-center shrink-0 shadow-xs"
                      style={{ backgroundColor: node.color }}
                    >
                      {initial}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900 truncate">
                          {node.parent}
                        </h3>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded-md border ${
                            isCustomParent
                              ? 'bg-emerald-50 text-[#0D6E5C] border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {isCustomParent ? 'Custom' : 'Built-in'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                        <span className="font-mono font-tabular">
                          {parentUsage.count} {parentUsage.count === 1 ? 'entry' : 'entries'}
                        </span>
                        {parentUsage.total > 0 && (
                          <>
                            <span>·</span>
                            <span className="font-mono font-tabular font-medium text-slate-700">
                              {formatCurrency(parentUsage.total, currency)}
                            </span>
                          </>
                        )}
                        {onNavigateToTransactions && parentUsage.count > 0 && (
                          <>
                            <span>·</span>
                            <button
                              type="button"
                              onClick={() => onNavigateToTransactions(node.parent)}
                              className="text-[#0D6E5C] hover:underline cursor-pointer"
                            >
                              View entries
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Parent Actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenAddSub(node.parent)}
                      title={`Add subcategory to ${node.parent}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] rounded-lg transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Subcategory</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenEdit(parentRecord, node.parent, false)}
                      aria-label={`Edit ${node.parent}`}
                      title={`Edit ${node.parent}`}
                      className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleOpenDelete(parentRecord, node.parent, false, node.parent, childIds)
                      }
                      aria-label={`Delete ${node.parent}`}
                      title={`Delete ${node.parent}`}
                      className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Subcategories section */}
                <div className="pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                      Subcategories ({node.subcategories.length})
                    </span>
                  </div>

                  {node.subcategories.length === 0 ? (
                    <div className="py-2.5 px-3 bg-slate-50/70 border border-dashed border-slate-200 rounded-lg flex items-center justify-between text-xs text-slate-500">
                      <span>No subcategories yet under {node.parent}.</span>
                      <button
                        type="button"
                        onClick={() => handleOpenAddSub(node.parent)}
                        className="text-[#0D6E5C] font-medium hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add one</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {node.subcategories.map((sub) => {
                        const subKey = sub.name.toLowerCase();
                        const subUsage = usageStats.exactStats[subKey] || { count: 0, total: 0 };

                        return (
                          <div
                            key={sub.record.id}
                            className="flex items-center justify-between gap-3 px-3 py-2 bg-slate-50 hover:bg-slate-100/80 rounded-lg transition-colors group"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Tag className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="text-sm font-medium text-slate-800 truncate">
                                {sub.subName}
                              </span>
                              <span className="text-[11px] text-slate-400 font-mono font-tabular shrink-0">
                                ({subUsage.count} {subUsage.count === 1 ? 'entry' : 'entries'})
                              </span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenEdit(sub.record, sub.subName, true, node.parent)
                                }
                                aria-label={`Rename ${sub.subName}`}
                                title={`Rename ${sub.subName}`}
                                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-white rounded cursor-pointer transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenDelete(sub.record, sub.subName, true, node.parent)
                                }
                                aria-label={`Delete ${sub.subName}`}
                                title={`Delete ${sub.subName}`}
                                className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* --- MODAL: Add Category --- */}
      {addParentModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          onClick={() => !addParentBusy && setAddParentModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Add category"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xl"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
              <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-[#0D6E5C]" />
                <span>Add {activeKind === 'expense' ? 'Expense' : 'Income'} Category</span>
              </h3>
              <button
                type="button"
                disabled={addParentBusy}
                onClick={() => setAddParentModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAddParent} className="p-5 space-y-4">
              <div>
                <label
                  htmlFor="new-category-name"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Category name
                </label>
                <input
                  id="new-category-name"
                  type="text"
                  required
                  maxLength={MAX_CATEGORY_LENGTH}
                  value={newParentName}
                  onChange={(e) => {
                    setNewParentName(e.target.value);
                    if (addParentError) setAddParentError('');
                  }}
                  placeholder={
                    activeKind === 'expense'
                      ? 'e.g., Automobile, Investments, Pets'
                      : 'e.g., Rental, Dividends, Bonus'
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C] focus:outline-none"
                  autoFocus
                />
              </div>

              <div>
                <label
                  htmlFor="new-category-sub"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  First subcategory (optional)
                </label>
                <input
                  id="new-category-sub"
                  type="text"
                  maxLength={30}
                  value={newParentInitialSub}
                  onChange={(e) => setNewParentInitialSub(e.target.value)}
                  placeholder="e.g., Fuel, Dog Food, House Rent"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C] focus:outline-none"
                />
                <p className="text-xs text-slate-500 mt-1">
                  You can also add more subcategories anytime from the category card.
                </p>
              </div>

              {newParentName.trim() && (
                <div className="flex items-center gap-2 p-2.5 bg-slate-50 rounded-lg border border-slate-200/80">
                  <div
                    className="w-6 h-6 rounded-full text-white font-bold text-xs flex items-center justify-center shrink-0"
                    style={{ backgroundColor: getCategoryBadgeColor(newParentName.trim()) }}
                  >
                    {newParentName.trim()[0]?.toUpperCase()}
                  </div>
                  <span className="text-xs text-slate-700 font-medium truncate">
                    Preview: {newParentName.trim()}
                    {newParentInitialSub.trim() ? `:${newParentInitialSub.trim()}` : ''}
                  </span>
                </div>
              )}

              {addParentError && (
                <p role="alert" className="text-xs text-red-700 bg-red-50 p-2.5 rounded-lg border border-red-100">
                  {addParentError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={addParentBusy}
                  onClick={() => setAddParentModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addParentBusy || !newParentName.trim()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {addParentBusy ? 'Saving...' : 'Save category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- MODAL: Add Subcategory --- */}
      {addSubModalTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          onClick={() => !addSubBusy && setAddSubModalTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Add subcategory"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xl"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
              <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Tag className="w-4 h-4 text-[#0D6E5C]" />
                <span>Add Subcategory to &ldquo;{addSubModalTarget}&rdquo;</span>
              </h3>
              <button
                type="button"
                disabled={addSubBusy}
                onClick={() => setAddSubModalTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAddSub} className="p-5 space-y-4">
              <div>
                <label
                  htmlFor="new-subcategory-name"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Subcategory name
                </label>
                <input
                  id="new-subcategory-name"
                  type="text"
                  required
                  maxLength={Math.max(8, MAX_CATEGORY_LENGTH - addSubModalTarget.length - 1)}
                  value={newSubName}
                  onChange={(e) => {
                    setNewSubName(e.target.value);
                    if (addSubError) setAddSubError('');
                  }}
                  placeholder="e.g., Electronics, Vegetables, Fuel, Electricity"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C] focus:outline-none"
                  autoFocus
                />
              </div>

              {newSubName.trim() && (
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/80 text-xs text-slate-700">
                  Full category path:{' '}
                  <span className="font-semibold text-slate-900">
                    {addSubModalTarget}:{newSubName.trim()}
                  </span>
                </div>
              )}

              {addSubError && (
                <p role="alert" className="text-xs text-red-700 bg-red-50 p-2.5 rounded-lg border border-red-100">
                  {addSubError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={addSubBusy}
                  onClick={() => setAddSubModalTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addSubBusy || !newSubName.trim()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {addSubBusy ? 'Saving...' : 'Add subcategory'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- MODAL: Edit / Rename --- */}
      {editingTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          onClick={() => !editBusy && setEditingTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit category"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xl"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
              <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Pencil className="w-4 h-4 text-[#0D6E5C]" />
                <span>
                  Rename {editingTarget.isSub ? 'Subcategory' : 'Category'}
                </span>
              </h3>
              <button
                type="button"
                disabled={editBusy}
                onClick={() => setEditingTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
              <div>
                <label
                  htmlFor="edit-category-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  New name
                </label>
                <input
                  id="edit-category-input"
                  type="text"
                  required
                  maxLength={
                    editingTarget.parentPrefix
                      ? Math.max(8, MAX_CATEGORY_LENGTH - editingTarget.parentPrefix.length - 1)
                      : MAX_CATEGORY_LENGTH
                  }
                  value={editDraft}
                  onChange={(e) => {
                    setEditDraft(e.target.value);
                    if (editError) setEditError('');
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C] focus:outline-none"
                  autoFocus
                />
                <p className="text-xs text-slate-500 mt-1.5">
                  Renaming updates all matching transactions, budgets, and recurring rules
                  automatically.
                </p>
              </div>

              {editError && (
                <p role="alert" className="text-xs text-red-700 bg-red-50 p-2.5 rounded-lg border border-red-100">
                  {editError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={editBusy}
                  onClick={() => setEditingTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editBusy || !editDraft.trim() || editDraft.trim() === editingTarget.displayName}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {editBusy ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- MODAL: Delete Confirmation --- */}
      {deleteConfirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          onClick={() => !deleteBusy && setDeleteConfirmTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Delete confirmation"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xl"
          >
            <div className="p-5 space-y-4">
              <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>

              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Delete &ldquo;{deleteConfirmTarget.displayName}&rdquo;?
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Are you sure you want to delete this{' '}
                  {deleteConfirmTarget.isSub
                    ? 'subcategory'
                    : isVirtualBuiltInRecord(deleteConfirmTarget.record)
                      ? 'built-in category'
                      : 'category'}
                  ?
                </p>

                {!deleteConfirmTarget.isSub &&
                  (deleteConfirmTarget.childCategoryIds?.length || 0) > 0 && (
                    <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
                      This will also remove{' '}
                      <span className="font-semibold text-slate-900">
                        {deleteConfirmTarget.childCategoryIds!.length}{' '}
                        {deleteConfirmTarget.childCategoryIds!.length === 1
                          ? 'subcategory'
                          : 'subcategories'}
                      </span>{' '}
                      under {deleteConfirmTarget.displayName}.
                    </div>
                  )}

                {isVirtualBuiltInRecord(deleteConfirmTarget.record) && (
                  <p className="mt-2 text-xs text-slate-500">
                    This hides the default category for your account. You can restore it anytime
                    using &ldquo;Restore defaults&rdquo;.
                  </p>
                )}

                {deleteTargetUsage > 0 && (
                  <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 space-y-1">
                    <p className="font-semibold text-amber-900">
                      Note: {deleteTargetUsage} {deleteTargetUsage === 1 ? 'transaction uses' : 'transactions use'} this category.
                    </p>
                    <p>
                      Past transactions will keep their recorded name, but this category will no
                      longer appear as a selection option for new entries.
                    </p>
                  </div>
                )}
              </div>

              {deleteError && (
                <p role="alert" className="text-xs text-red-700 bg-red-50 p-2.5 rounded-lg border border-red-100">
                  {deleteError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => setDeleteConfirmTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={handleConfirmDelete}
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {deleteBusy ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
