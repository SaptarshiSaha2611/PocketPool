import { roundMoney, splitCategoryPath } from '../../lib/validation';

export interface SubcategorySlice {
  id: string;
  parentName: string;
  name: string; // Full label shown in tooltip (e.g. "Shopping:Clothes" or "Shopping (General)")
  subName: string; // Short label shown under parent legend (e.g. "Clothes" or "General")
  amount: number;
  count: number;
  pct: number; // Percentage of total expense or income
  color: string;
  isOtherBucket?: boolean;
}

export interface ParentCategorySlice {
  name: string;
  amount: number;
  count: number;
  pct: number; // Percentage of total expense or income
  color: string;
  hasExplicitSubcategories: boolean;
  subcategories: SubcategorySlice[];
  isOtherBucket?: boolean;
}

export interface BreakdownDonutData {
  total: number;
  hasAnySubcategory: boolean;
  slices: ParentCategorySlice[];
  subSlices: SubcategorySlice[];
}

export const DONUT_COLORS = [
  '#0D6E5C', // Emerald
  '#0284C7', // Cerulean blue
  '#D97706', // Warm amber
  '#DC2626', // Crimson
  '#334155', // Deep slate
  '#7C3AED', // Violet
  '#94A3B8', // Muted gray (Other)
];

export const SUB_DONUT_COLORS = [
  '#2563EB', // Royal blue
  '#EA580C', // Burnt orange
  '#7C3AED', // Violet
  '#E11D48', // Rose crimson
  '#CA8A04', // Ochre gold
  '#0891B2', // Cyan
  '#DB2777', // Berry pink
  '#4F46E5', // Indigo
  '#65A30D', // Leaf green
  '#0284C7', // Sky blue
  '#D97706', // Amber
  '#64748B', // Slate
];

export function computeBreakdownDonutData(
  items: Array<{ category: string; amount: number }>,
  maxVisible = 6
): BreakdownDonutData {
  interface SubAcc {
    subKey: string;
    subName: string;
    isDirect: boolean;
    amount: number;
    count: number;
  }
  interface ParentAcc {
    parentName: string;
    amount: number;
    count: number;
    hasExplicitSub: boolean;
    subs: Map<string, SubAcc>;
  }

  const byParent = new Map<string, ParentAcc>();
  let grandTotal = 0;

  for (const item of items) {
    if (!Number.isFinite(item.amount) || item.amount <= 0) continue;
    const { parent, sub } = splitCategoryPath(item.category);
    const parentKey = parent.toLowerCase();
    let parentAcc = byParent.get(parentKey);
    if (!parentAcc) {
      parentAcc = {
        parentName: parent,
        amount: 0,
        count: 0,
        hasExplicitSub: false,
        subs: new Map(),
      };
      byParent.set(parentKey, parentAcc);
    }

    parentAcc.amount += item.amount;
    parentAcc.count += 1;
    grandTotal += item.amount;

    const isDirect = !sub;
    if (!isDirect) parentAcc.hasExplicitSub = true;
    const subKey = isDirect ? '__direct__' : sub.toLowerCase();
    const subLabel = isDirect ? 'General' : sub;
    const prevSub = parentAcc.subs.get(subKey);
    if (prevSub) {
      prevSub.amount += item.amount;
      prevSub.count += 1;
    } else {
      parentAcc.subs.set(subKey, {
        subKey,
        subName: subLabel,
        isDirect,
        amount: item.amount,
        count: 1,
      });
    }
  }

  const roundedTotal = roundMoney(grandTotal);
  const toPct = (amt: number) => (grandTotal > 0 ? roundMoney((amt / grandTotal) * 100) : 0);

  const sortedParents = Array.from(byParent.values()).sort((a, b) => b.amount - a.amount);
  const topParents = sortedParents.length <= maxVisible ? sortedParents : sortedParents.slice(0, maxVisible);
  const restParents = sortedParents.length <= maxVisible ? [] : sortedParents.slice(maxVisible);

  const slices: ParentCategorySlice[] = [];
  const subSlices: SubcategorySlice[] = [];
  let hasAnySubcategory = false;
  let subColorCursor = 0;
  let lastSubColor = '';

  const pickDistinctSubColor = (parentColor: string): string => {
    const parentLower = parentColor.toLowerCase();
    for (let attempt = 0; attempt < SUB_DONUT_COLORS.length; attempt += 1) {
      const candidate = SUB_DONUT_COLORS[(subColorCursor + attempt) % SUB_DONUT_COLORS.length];
      if (candidate.toLowerCase() !== parentLower && candidate.toLowerCase() !== lastSubColor) {
        subColorCursor = (subColorCursor + attempt + 1) % SUB_DONUT_COLORS.length;
        lastSubColor = candidate.toLowerCase();
        return candidate;
      }
    }
    const fallback = SUB_DONUT_COLORS[subColorCursor % SUB_DONUT_COLORS.length];
    subColorCursor = (subColorCursor + 1) % SUB_DONUT_COLORS.length;
    lastSubColor = fallback.toLowerCase();
    return fallback;
  };

  topParents.forEach((p, idx) => {
    const color = DONUT_COLORS[idx % (DONUT_COLORS.length - 1)];
    const parentAmount = roundMoney(p.amount);
    const sortedSubs = Array.from(p.subs.values()).sort((a, b) => b.amount - a.amount);

    if (p.hasExplicitSub) {
      hasAnySubcategory = true;
    }

    const builtSubs: SubcategorySlice[] = sortedSubs.map((s) => {
      const subAmount = roundMoney(s.amount);
      const subColor = p.hasExplicitSub ? pickDistinctSubColor(color) : color;
      if (!p.hasExplicitSub) {
        lastSubColor = color.toLowerCase();
      }
      const fullLabel = s.isDirect
        ? p.hasExplicitSub
          ? `${p.parentName} (General)`
          : p.parentName
        : `${p.parentName}:${s.subName}`;
      return {
        id: `${p.parentName}__${s.subKey}`,
        parentName: p.parentName,
        name: fullLabel,
        subName: s.subName,
        amount: subAmount,
        count: s.count,
        pct: toPct(subAmount),
        color: subColor,
      };
    });

    slices.push({
      name: p.parentName,
      amount: parentAmount,
      count: p.count,
      pct: toPct(parentAmount),
      color,
      hasExplicitSubcategories: p.hasExplicitSub,
      subcategories: p.hasExplicitSub ? builtSubs : [],
    });

    for (const subSlice of builtSubs) {
      subSlices.push(subSlice);
    }
  });

  if (restParents.length > 0) {
    const restAmount = roundMoney(restParents.reduce((sum, r) => sum + r.amount, 0));
    const restCount = restParents.reduce((sum, r) => sum + r.count, 0);
    const otherColor = DONUT_COLORS[DONUT_COLORS.length - 1];
    const otherLabel = `Other (${restParents.length})`;

    const otherSubs: SubcategorySlice[] = [];
    let restHasExplicitSub = false;
    for (const rp of restParents) {
      if (rp.hasExplicitSub) restHasExplicitSub = true;
      const sortedSubs = Array.from(rp.subs.values()).sort((a, b) => b.amount - a.amount);
      for (const s of sortedSubs) {
        const subAmount = roundMoney(s.amount);
        otherSubs.push({
          id: `other__${rp.parentName}__${s.subKey}`,
          parentName: otherLabel,
          name: s.isDirect ? rp.parentName : `${rp.parentName}:${s.subName}`,
          subName: s.isDirect ? rp.parentName : `${rp.parentName}:${s.subName}`,
          amount: subAmount,
          count: s.count,
          pct: toPct(subAmount),
          color: otherColor,
          isOtherBucket: true,
        });
      }
    }

    const otherSlice: ParentCategorySlice = {
      name: otherLabel,
      amount: restAmount,
      count: restCount,
      pct: toPct(restAmount),
      color: otherColor,
      hasExplicitSubcategories: restHasExplicitSub,
      subcategories: restHasExplicitSub ? otherSubs.sort((a, b) => b.amount - a.amount) : [],
      isOtherBucket: true,
    };

    slices.push(otherSlice);
    subSlices.push({
      id: '__other_bucket__',
      parentName: otherLabel,
      name: otherLabel,
      subName: otherLabel,
      amount: restAmount,
      count: restCount,
      pct: toPct(restAmount),
      color: otherColor,
      isOtherBucket: true,
    });
  }

  return {
    total: roundedTotal,
    hasAnySubcategory,
    slices,
    subSlices,
  };
}
