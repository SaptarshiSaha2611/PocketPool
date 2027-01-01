import {
  CreditCard,
  Landmark,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  PieChart,
  Repeat,
  Tags,
  TrendingUp,
  UserRoundCheck,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AppView, CurrencyCode } from '../types';
import { CURRENCIES } from '../lib/validation';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  user: User;
  currency: CurrencyCode;
  onChangeCurrency: (currency: CurrencyCode) => void;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  pendingRecurringCount?: number;
  overBudgetCount?: number;
}

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', icon: ListOrdered },
  { id: 'budgets', label: 'Budgets', icon: PieChart },
  { id: 'cards', label: 'Credit Cards', icon: CreditCard },
  { id: 'rds', label: 'Investments', icon: TrendingUp },
  { id: 'categories', label: 'Categories', icon: Tags },
  { id: 'recurring', label: 'Recurring', icon: Repeat },
  { id: 'groups', label: 'Groups', icon: Users },
  { id: 'joint', label: 'Joint Accounts', icon: Landmark },
  { id: 'friends', label: 'Friends', icon: UserRoundCheck },
];

export function Sidebar({
  activeView,
  onSelectView,
  user,
  currency,
  onChangeCurrency,
  onSignOut,
  mobileOpen,
  onCloseMobile,
  pendingRecurringCount = 0,
  overBudgetCount = 0,
}: SidebarProps) {
  const handleNav = (view: AppView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const displayName = user.displayName || user.email?.split('@')[0] || 'Account';
  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const content = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-[248px]">
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-100">
        <button
          type="button"
          onClick={() => handleNav('overview')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          PocketPool
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-[#ECF5F3] text-[#0D6E5C]'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="flex-1 text-left">{item.label}</span>
              {item.id === 'recurring' && pendingRecurringCount > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 inline-flex items-center justify-center text-[11px] font-mono font-semibold text-white bg-[#0D6E5C] rounded-full leading-none">
                  {pendingRecurringCount > 99 ? '99+' : pendingRecurringCount}
                </span>
              )}
              {item.id === 'budgets' && overBudgetCount > 0 && (
                <span
                  aria-label={`${overBudgetCount} ${overBudgetCount === 1 ? 'budget' : 'budgets'} exceeded`}
                  className="min-w-[20px] h-5 px-1.5 inline-flex items-center justify-center text-[11px] font-mono font-semibold text-white bg-rose-600 rounded-full leading-none"
                >
                  {overBudgetCount > 99 ? '99+' : overBudgetCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-100 space-y-3.5">
        <PWAInstallButton />
        <div>
          <label htmlFor="currency-select" className="block text-xs text-slate-500 mb-1.5">
            Currency
          </label>
          <select
            id="currency-select"
            value={currency}
            onChange={(e) => onChangeCurrency(e.target.value as CurrencyCode)}
            className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:border-[#0D6E5C] focus:bg-white transition-colors"
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} ({c.symbol}) · {c.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3 pt-1">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-semibold text-slate-700 shrink-0">
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900 truncate">{displayName}</p>
            <p className="text-xs text-slate-500 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{content}</aside>
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
