import type { CustomCategoryRecord } from '../../types';
import {
  formatCategoryPath,
  getCategoryBadgeColor,
  splitCategoryPath,
} from '../../lib/validation';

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

export function buildCategoryTree(
  builtInOptions: string[],
  matchingCustom: CustomCategoryRecord[],
  value: string,
  hiddenSet: Set<string>
): CategoryGroupNode[] {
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
    ensureNode(splitCategoryPath(b).parent, true);
  }
  if (value) {
    ensureNode(splitCategoryPath(value).parent, false);
  }
  for (const rec of matchingCustom) {
    const { parent, sub } = splitCategoryPath(rec.name);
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
