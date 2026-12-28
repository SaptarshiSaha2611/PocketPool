import type { CustomCategoryKind, CustomCategoryRecord } from '../../types';
import {
  formatCategoryPath,
  getCategoryBadgeColor,
  makeSafeCategorySlug,
  splitCategoryPath,
} from '../../lib/validation';

export const BUILT_IN_VIRTUAL_PREFIX = 'builtin_virtual_';

export interface SubGroupItem {
  name: string;
  subName: string;
  record: CustomCategoryRecord;
}

export interface CategoryGroupNode {
  parent: string;
  color: string;
  isBuiltIn: boolean;
  customParentRecord?: CustomCategoryRecord;
  subcategories: SubGroupItem[];
}

export function createVirtualBuiltInRecord(
  kind: CustomCategoryKind,
  name: string
): CustomCategoryRecord {
  const cleanName = name.trim();
  return {
    id: `${BUILT_IN_VIRTUAL_PREFIX}${kind}_${makeSafeCategorySlug(cleanName)}`,
    ownerId: '',
    name: cleanName,
    kind,
    isBuiltInVirtual: true,
  };
}

export function isVirtualBuiltInRecord(record: CustomCategoryRecord): boolean {
  return Boolean(record.isBuiltInVirtual) || record.id.startsWith(BUILT_IN_VIRTUAL_PREFIX);
}

export function getActiveCustomCategories(
  records: CustomCategoryRecord[]
): CustomCategoryRecord[] {
  return records.filter((c) => !c.hidden);
}

export function getHiddenBuiltInRecords(
  records: CustomCategoryRecord[],
  kind?: CustomCategoryKind
): CustomCategoryRecord[] {
  return records.filter((c) => Boolean(c.hidden) && (!kind || c.kind === kind));
}

export function getVisibleBuiltInOptions(
  builtInOptions: string[],
  customCategories: CustomCategoryRecord[],
  kind?: CustomCategoryKind
): string[] {
  const hiddenKeys = new Set(
    getHiddenBuiltInRecords(customCategories, kind).map((c) => c.name.trim().toLowerCase())
  );
  return builtInOptions.filter((b) => !hiddenKeys.has(splitCategoryPath(b).parent.toLowerCase()));
}

export function buildCategoryTree(
  builtInOptions: string[],
  matchingCustom: CustomCategoryRecord[],
  value: string,
  hiddenSet: Set<string>
): CategoryGroupNode[] {
  const activeCustom = matchingCustom.filter((c) => !c.hidden);
  const deletedBuiltInKeys = new Set(
    matchingCustom.filter((c) => c.hidden).map((c) => c.name.trim().toLowerCase())
  );
  const valueParentKey = value ? splitCategoryPath(value).parent.toLowerCase() : '';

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
    const parent = splitCategoryPath(b).parent;
    const key = parent.toLowerCase();
    if (deletedBuiltInKeys.has(key) && key !== valueParentKey) continue;
    ensureNode(parent, true);
  }
  if (value) {
    ensureNode(splitCategoryPath(value).parent, false);
  }
  for (const rec of activeCustom) {
    const { parent, sub } = splitCategoryPath(rec.name);
    const key = parent.toLowerCase();
    if (sub && deletedBuiltInKeys.has(key) && key !== valueParentKey) continue;
    const node = ensureNode(parent, false);
    if (!sub) {
      node.customParentRecord = rec;
    } else if (!node.subcategories.some((s) => s.subName.toLowerCase() === sub.toLowerCase())) {
      node.subcategories.push({
        name: formatCategoryPath(node.parent, sub),
        subName: sub,
        record: rec,
      });
    }
  }

  return Array.from(map.values())
    .filter((node) => {
      const parentHidden =
        hiddenSet.has(node.parent.toLowerCase()) && node.parent.toLowerCase() !== value.toLowerCase();
      node.subcategories = node.subcategories
        .filter(
          (s) => !hiddenSet.has(s.name.toLowerCase()) || s.name.toLowerCase() === value.toLowerCase()
        )
        .sort((a, b) => a.subName.localeCompare(b.subName));
      return !parentHidden || node.subcategories.length > 0;
    })
    .sort((a, b) => a.parent.localeCompare(b.parent));
}

export function filterCategoryTree(
  tree: CategoryGroupNode[],
  searchQuery: string
): CategoryGroupNode[] {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return tree;
  const out: CategoryGroupNode[] = [];
  for (const node of tree) {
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
}
