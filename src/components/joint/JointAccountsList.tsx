import { Landmark, Plus } from 'lucide-react';
import type { CurrencyCode, JointAccountMemberRecord, JointAccountRecord } from '../../types';
import { computeJointAccountSummary, formatCurrency } from '../../lib/accounting';

interface JointAccountsListProps {
  accounts: JointAccountRecord[];
  membersByAccount: Record<string, JointAccountMemberRecord[]>;
  summariesByAccount: Map<string, ReturnType<typeof computeJointAccountSummary>>;
  currency: CurrencyCode;
  onSelectAccount: (accountId: string) => void;
  onOpenCreate: () => void;
}

export function JointAccountsList({
  accounts,
  membersByAccount,
  summariesByAccount,
  currency,
  onSelectAccount,
  onOpenCreate,
}: JointAccountsListProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Pool salaries or transfers into a shared account and track every expense paid from it.
        </p>
        <button
          type="button"
          onClick={onOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New joint account
        </button>
      </div>

      {accounts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 sm:p-14 text-center max-w-2xl mx-auto">
          <div className="w-11 h-11 rounded-lg bg-[#ECF5F3] text-[#0D6E5C] flex items-center justify-center mx-auto mb-4">
            <Landmark className="w-5 h-5" />
          </div>
          <h2 className="font-display text-xl font-semibold text-slate-900 mb-2">
            No joint accounts yet
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-7">
            Create a shared joint account and invite your partner by email. Both of you can log
            salary deposits sent to the account, see who contributed what, and track every rupee or
            dollar spent from the pool in real time.
          </p>
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create first joint account
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {accounts.map((acc) => {
            const summary = summariesByAccount.get(acc.id)!;
            const memCount = (membersByAccount[acc.id] || []).length || acc.memberEmails.length;
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => onSelectAccount(acc.id)}
                className="text-left bg-white border border-slate-200 hover:border-[#0D6E5C] rounded-xl p-5 transition-colors cursor-pointer flex flex-col gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-semibold text-slate-900 truncate">
                      {acc.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {acc.institution || 'Shared pooled account'}
                      <span aria-hidden="true"> · </span>
                      <span>{memCount} members</span>
                    </p>
                  </div>
                  <Landmark className="w-4 h-4 text-[#0D6E5C] shrink-0 mt-1" />
                </div>

                <div>
                  <p className="text-xs text-slate-500">Current pool balance</p>
                  <p
                    className={`font-mono text-2xl font-semibold font-tabular mt-0.5 ${
                      summary.currentBalance >= 0 ? 'text-slate-900' : 'text-red-700'
                    }`}
                  >
                    {formatCurrency(summary.currentBalance, currency)}
                  </p>
                  {summary.totalOwedToMembers > 0.005 && (
                    <p className="text-xs font-medium text-amber-800 mt-1">
                      Owed to members: {formatCurrency(summary.totalOwedToMembers, currency)}
                    </p>
                  )}
                </div>

                <div
                  className={`pt-3 border-t border-slate-100 grid gap-3 text-xs ${
                    summary.totalWithdrawals > 0 ? 'grid-cols-3' : 'grid-cols-2'
                  }`}
                >
                  <div>
                    <p className="text-slate-500">Deposits</p>
                    <p className="font-mono font-tabular font-medium text-[#0D6E5C] mt-0.5">
                      +{formatCurrency(summary.totalDeposits, currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Spending</p>
                    <p className="font-mono font-tabular font-medium text-slate-900 mt-0.5">
                      {formatCurrency(summary.totalExpenses, currency)}
                    </p>
                  </div>
                  {summary.totalWithdrawals > 0 && (
                    <div>
                      <p className="text-slate-500">Withdrawals</p>
                      <p className="font-mono font-tabular font-medium text-slate-700 mt-0.5">
                        {formatCurrency(summary.totalWithdrawals, currency)}
                      </p>
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
