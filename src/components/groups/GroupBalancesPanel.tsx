import { ArrowRight } from 'lucide-react';
import type {
  CurrencyCode,
  GroupMemberBalance,
  GroupMemberRecord,
  GroupRecord,
  SettlementDirection,
  SimplifiedTransfer,
} from '../../types';
import { formatCurrency } from '../../lib/accounting';

interface GroupBalancesPanelProps {
  group: GroupRecord;
  members: GroupMemberRecord[];
  memberBalances: GroupMemberBalance[];
  transfers: SimplifiedTransfer[];
  isSimplified: boolean;
  totalSpend: number;
  myTotalShare: number;
  currency: CurrencyCode;
  onSettleUp: (prefill: {
    counterpartyId: string;
    counterpartyName: string;
    counterpartyEmail?: string;
    amount: number;
    direction: SettlementDirection;
    groupId: string;
    groupName: string;
  }) => void;
}

export function GroupBalancesPanel({
  group,
  members,
  memberBalances,
  transfers,
  isSimplified,
  totalSpend,
  myTotalShare,
  currency,
  onSettleUp,
}: GroupBalancesPanelProps) {
  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Group balances
          </h3>
          <p className="text-xs text-slate-500">
            {isSimplified
              ? 'Simplified debts enabled — minimum transfers to settle everyone'
              : 'Direct debts — pairwise balances from individual expenses'}
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span>
            Total spend{' '}
            <strong className="font-mono font-tabular text-slate-900">
              {formatCurrency(totalSpend, currency)}
            </strong>
          </span>
          <span>
            Your share{' '}
            <strong className="font-mono font-tabular text-slate-900">
              {formatCurrency(myTotalShare, currency)}
            </strong>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
        {/* Transfers list */}
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 mb-3">
            {isSimplified ? 'Simplified transfers' : 'Direct transfers'}
          </p>
          {transfers.length === 0 ? (
            <p className="text-sm text-slate-500 py-3">
              Every member in this group is settled up.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {transfers.map((tr, idx) => {
                const involvesMe = tr.fromIsSelf || tr.toIsSelf;
                const counterpartyId = tr.fromIsSelf ? tr.toId : tr.fromId;
                const counterpartyName = tr.fromIsSelf ? tr.toName : tr.fromName;
                const direction: SettlementDirection = tr.fromIsSelf
                  ? 'paid_to_them'
                  : 'received_from_them';

                return (
                  <li key={`${tr.fromId}-${tr.toId}-${idx}`} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 text-sm">
                      <div className="flex items-center gap-1.5 text-slate-900 font-medium">
                        <span className="truncate">{tr.fromIsSelf ? 'You' : tr.fromName}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{tr.toIsSelf ? 'You' : tr.toName}</span>
                      </div>
                      <p
                        className={`font-mono text-xs font-tabular mt-0.5 ${
                          tr.toIsSelf
                            ? 'text-[#0D6E5C]'
                            : tr.fromIsSelf
                              ? 'text-red-700'
                              : 'text-slate-600'
                        }`}
                      >
                        {formatCurrency(tr.amount, currency)}
                      </p>
                    </div>

                    {involvesMe && (
                      <button
                        type="button"
                        onClick={() => {
                          const matchedMem = members.find(
                            (m) =>
                              m.id === counterpartyId ||
                              (m.email && m.email.toLowerCase() === counterpartyId.toLowerCase())
                          );
                          onSettleUp({
                            counterpartyId: matchedMem?.id || counterpartyId,
                            counterpartyName,
                            counterpartyEmail: matchedMem?.email || '',
                            amount: tr.amount,
                            direction,
                            groupId: group.id,
                            groupName: group.name,
                          });
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Settle
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Member net positions */}
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 mb-3">Member positions</p>
          <ul className="divide-y divide-slate-100">
            {memberBalances.map((mb) => {
              const getsBack = mb.netBalance > 0.005;
              const owes = mb.netBalance < -0.005;
              return (
                <li key={mb.memberId} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {mb.isSelf ? `${mb.name} (you)` : mb.name}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      Paid {formatCurrency(mb.totalPaid, currency)}
                      <span aria-hidden="true"> · </span>
                      Share {formatCurrency(mb.totalShare, currency)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-[11px] font-medium ${
                        getsBack ? 'text-[#0D6E5C]' : owes ? 'text-red-700' : 'text-slate-400'
                      }`}
                    >
                      {getsBack ? 'gets back' : owes ? 'owes' : 'settled up'}
                    </p>
                    <p
                      className={`font-mono text-sm font-tabular font-semibold ${
                        getsBack ? 'text-[#0D6E5C]' : owes ? 'text-red-700' : 'text-slate-500'
                      }`}
                    >
                      {formatCurrency(Math.abs(mb.netBalance), currency)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
