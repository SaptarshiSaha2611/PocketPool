import { useState } from 'react';
import { Plus, Trash2, UserPlus } from 'lucide-react';
import type {
  CurrencyCode,
  FriendBalanceSummary,
  FriendRecord,
  SettlementDirection,
} from '../types';
import { formatCurrency, formatSignedCurrency } from '../lib/accounting';

interface FriendsViewProps {
  friends: FriendRecord[];
  friendBalances: FriendBalanceSummary[];
  currency: CurrencyCode;
  onAddFriend: (name: string, email: string) => Promise<void>;
  onDeleteFriend: (friend: FriendRecord) => Promise<void>;
  onSplitWithFriend: (friendId: string) => void;
  onSettleUp: (prefill: {
    counterpartyId: string;
    counterpartyName: string;
    counterpartyEmail?: string;
    amount: number;
    direction: SettlementDirection;
    groupId?: string;
    groupName?: string;
  }) => void;
}

export function FriendsView({
  friends,
  friendBalances,
  currency,
  onAddFriend,
  onDeleteFriend,
  onSplitWithFriend,
  onSettleUp,
}: FriendsViewProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [adding, setAdding] = useState(false);

  const totalOwedToYou = friendBalances
    .filter((f) => f.netBalance > 0.005)
    .reduce((sum, f) => sum + f.netBalance, 0);
  const totalYouOwe = friendBalances
    .filter((f) => f.netBalance < -0.005)
    .reduce((sum, f) => sum + Math.abs(f.netBalance), 0);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setAdding(true);
    try {
      await onAddFriend(name.trim(), email.trim());
      setName('');
      setEmail('');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top 3-metric strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1">Friends owe you</p>
          <p className="font-mono text-2xl font-semibold font-tabular text-[#0D6E5C]">
            {formatCurrency(totalOwedToYou, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1">You owe friends</p>
          <p className="font-mono text-2xl font-semibold font-tabular text-red-700">
            {formatCurrency(totalYouOwe, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1">Net friend balance</p>
          <p className="font-mono text-2xl font-semibold font-tabular text-slate-900">
            {formatSignedCurrency(totalOwedToYou - totalYouOwe, currency)}
          </p>
        </div>
      </div>

      {/* Add Friend Inline Bar */}
      <form
        onSubmit={handleAdd}
        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-end gap-3"
      >
        <div className="flex-1">
          <label htmlFor="frd-name" className="block text-xs font-medium text-slate-700 mb-1.5">
            Add a friend for shared splits
          </label>
          <input
            id="frd-name"
            type="text"
            required
            maxLength={80}
            placeholder="Full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
          />
        </div>
        <div className="flex-1">
          <label htmlFor="frd-email" className="block text-xs font-medium text-slate-700 mb-1.5">
            Email (optional)
          </label>
          <input
            id="frd-email"
            type="email"
            maxLength={160}
            placeholder="friend@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
          />
        </div>
        <button
          type="submit"
          disabled={adding}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          Add friend
        </button>
      </form>

      {/* Cross-group Friend Balance List */}
      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {friendBalances.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
              No friends added yet
            </h3>
            <p className="text-sm text-slate-500">
              Add friends above or inside a group to track cross-group and direct IOUs.
            </p>
          </div>
        ) : (
          friendBalances.map((fb) => {
            const matchedFriend = friends.find((f) => f.id === fb.id);
            const settled = Math.abs(fb.netBalance) <= 0.005;
            return (
              <div
                key={fb.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="font-display text-base font-semibold text-slate-900 truncate">
                    {fb.name}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {fb.email || 'Contact'}
                    <span aria-hidden="true"> · </span>
                    <span>
                      {fb.sharedTxCount} shared {fb.sharedTxCount === 1 ? 'bill' : 'bills'}
                    </span>
                  </p>
                  {fb.byGroup.length > 0 && (
                    <p className="text-xs text-slate-600 mt-1.5">
                      {fb.byGroup
                        .map((bg) => `${bg.groupName} (${formatSignedCurrency(bg.balance, currency)})`)
                        .join(' · ')}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right mr-2">
                    <p className="text-xs text-slate-500">
                      {fb.netBalance > 0.005
                        ? 'Owes you'
                        : fb.netBalance < -0.005
                          ? 'You owe'
                          : 'Settled'}
                    </p>
                    <p
                      className={`font-mono text-base font-tabular font-semibold ${
                        fb.netBalance > 0.005
                          ? 'text-[#0D6E5C]'
                          : fb.netBalance < -0.005
                            ? 'text-red-700'
                            : 'text-slate-600'
                      }`}
                    >
                      {formatCurrency(Math.abs(fb.netBalance), currency)}
                    </p>
                  </div>

                  {!settled && (
                    <button
                      type="button"
                      onClick={() => {
                        const singleGroup =
                          fb.byGroup.length === 1 && fb.byGroup[0].groupId
                            ? fb.byGroup[0]
                            : null;
                        onSettleUp({
                          counterpartyId: fb.id,
                          counterpartyName: fb.name,
                          counterpartyEmail: fb.email || '',
                          amount: Math.abs(fb.netBalance),
                          direction:
                            fb.netBalance > 0 ? 'received_from_them' : 'paid_to_them',
                          groupId: singleGroup?.groupId,
                          groupName: singleGroup?.groupName,
                        });
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-[#0D6E5C] bg-[#ECF5F3] hover:bg-[#dceee9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Settle up
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onSplitWithFriend(fb.id)}
                    aria-label={`Split expense with ${fb.name}`}
                    title="Split expense"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Split
                  </button>

                  {matchedFriend && settled && (
                    <button
                      type="button"
                      onClick={() => onDeleteFriend(matchedFriend)}
                      aria-label={`Remove ${fb.name}`}
                      className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
