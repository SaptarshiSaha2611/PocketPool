import {
  ArrowLeftRight,
  CalendarHeart,
  Car,
  Heart,
  HeartPulse,
  Home,
  List,
  Plane,
  Receipt,
  Repeat,
  ShoppingBag,
  Sparkles,
  Utensils,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { GroupCategory } from '../../types';
import { splitCategoryPath } from '../../lib/validation';

export interface GroupTypeMeta {
  icon: LucideIcon;
  bgClass: string;
  iconClass: string;
  bannerBg: string;
}

export const GROUP_TYPE_META: Record<GroupCategory, GroupTypeMeta> = {
  Trip: {
    icon: Plane,
    bgClass: 'bg-sky-100',
    iconClass: 'text-sky-700',
    bannerBg: 'bg-[#0F5B78]',
  },
  Home: {
    icon: Home,
    bgClass: 'bg-amber-100',
    iconClass: 'text-amber-700',
    bannerBg: 'bg-[#7A5312]',
  },
  Couple: {
    icon: Heart,
    bgClass: 'bg-rose-100',
    iconClass: 'text-rose-700',
    bannerBg: 'bg-[#882848]',
  },
  Dining: {
    icon: Utensils,
    bgClass: 'bg-orange-100',
    iconClass: 'text-orange-700',
    bannerBg: 'bg-[#8B3F16]',
  },
  Event: {
    icon: CalendarHeart,
    bgClass: 'bg-violet-100',
    iconClass: 'text-violet-700',
    bannerBg: 'bg-[#52307C]',
  },
  Other: {
    icon: List,
    bgClass: 'bg-[#E1F1EE]',
    iconClass: 'text-[#0D6E5C]',
    bannerBg: 'bg-[#0D6E5C]',
  },
};

export function getGroupTypeMeta(category: GroupCategory): GroupTypeMeta {
  return GROUP_TYPE_META[category] ?? GROUP_TYPE_META.Other;
}

export function getExpenseCategoryTile(category: string, isSettlement: boolean): {
  icon: LucideIcon;
  bgClass: string;
  iconClass: string;
} {
  if (isSettlement) {
    return {
      icon: ArrowLeftRight,
      bgClass: 'bg-[#ECF5F3]',
      iconClass: 'text-[#0D6E5C]',
    };
  }
  const parent = splitCategoryPath(category).parent.toLowerCase();
  if (parent.includes('dining') || parent.includes('food')) {
    return { icon: Utensils, bgClass: 'bg-orange-50', iconClass: 'text-orange-700' };
  }
  if (parent.includes('grocer')) {
    return { icon: ShoppingBag, bgClass: 'bg-emerald-50', iconClass: 'text-emerald-700' };
  }
  if (parent.includes('housing') || parent.includes('rent')) {
    return { icon: Home, bgClass: 'bg-amber-50', iconClass: 'text-amber-700' };
  }
  if (parent.includes('transport') || parent.includes('car') || parent.includes('fuel') || parent.includes('petrol')) {
    return { icon: Car, bgClass: 'bg-rose-50', iconClass: 'text-rose-700' };
  }
  if (parent.includes('travel') || parent.includes('trip')) {
    return { icon: Plane, bgClass: 'bg-sky-50', iconClass: 'text-sky-700' };
  }
  if (parent.includes('utilit') || parent.includes('bill')) {
    return { icon: Zap, bgClass: 'bg-yellow-50', iconClass: 'text-yellow-700' };
  }
  if (parent.includes('health') || parent.includes('medic')) {
    return { icon: HeartPulse, bgClass: 'bg-teal-50', iconClass: 'text-teal-700' };
  }
  if (parent.includes('shop')) {
    return { icon: ShoppingBag, bgClass: 'bg-indigo-50', iconClass: 'text-indigo-700' };
  }
  if (parent.includes('entertain')) {
    return { icon: Sparkles, bgClass: 'bg-violet-50', iconClass: 'text-violet-700' };
  }
  if (parent.includes('subscri')) {
    return { icon: Repeat, bgClass: 'bg-slate-100', iconClass: 'text-slate-700' };
  }
  return { icon: Receipt, bgClass: 'bg-slate-100', iconClass: 'text-slate-600' };
}
