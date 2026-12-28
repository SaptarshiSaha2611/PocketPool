import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { FriendRecord, JointAccountRecord } from '../../types';

interface JointAccountModalProps {
  open: boolean;
  editingAccount: JointAccountRecord | null;
  friends: FriendRecord[];
  onClose: () => void;
  onCreate: (input: {
    name: string;
    institution: string;
    description: string;
    openingBalance: number;
    members: Array<{ name: string; email: string }>;
  }) => Promise<string>;
  onUpdate: (
    accountId: string,
    input: {
      name: string;
      institution: string;
      description: string;
      openingBalance: number;
    }
  ) => Promise<void>;
  onCreated: (accountId: string) => void;
}

export function JointAccountModal({
  open,
  editingAccount,
  friends,
  onClose,
  onCreate,
  onUpdate,
  onCreated,
}: JointAccountModalProps) {
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [description, setDescription] = useState('');
  const [opening, setOpening] = useState('0');
  const [members, setMembers] = useState<Array<{ name: string; email: string }>>([
    { name: '', email: '' },
  ]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingAccount) {
      setName(editingAccount.name);
      setInstitution(editingAccount.institution);
      setDescription(editingAccount.description);
      setOpening(String(editingAccount.openingBalance || 0));
    } else {
      setName('');
      setInstitution('');
      setDescription('');
      setOpening('0');
      setMembers([{ name: '', email: '' }]);
    }
  }, [open, editingAccount]);

  if (!open) return null;

  const quickPickFriend = (friend: FriendRecord) => {
    const emptyIdx = members.findIndex((m) => !m.name.trim() && !m.email.trim());
    if (emptyIdx >= 0) {
      setMembers((prev) =>
        prev.map((m, i) => (i === emptyIdx ? { name: friend.name, email: friend.email } : m))
      );
    } else if (
      !members.some(
        (m) =>
          (friend.email && m.email.toLowerCase() === friend.email.toLowerCase()) ||
          m.name.toLowerCase() === friend.name.toLowerCase()
      )
    ) {
      setMembers((prev) => [...prev, { name: friend.name, email: friend.email }]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const parsedOpening = Math.max(0, Number(opening) || 0);
    setSaving(true);
    try {
      if (editingAccount) {
        await onUpdate(editingAccount.id, {
          name: name.trim(),
          institution: institution.trim(),
          description: description.trim(),
          openingBalance: parsedOpening,
        });
      } else {
        const id = await onCreate({
          name: name.trim(),
          institution: institution.trim(),
          description: description.trim(),
          openingBalance: parsedOpening,
          members: members.filter((m) => m.name.trim() || m.email.trim()),
        });
        onCreated(id);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="joint-account-modal-title"
        className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3
            id="joint-account-modal-title"
            className="font-display text-base font-semibold text-slate-900"
          >
            {editingAccount ? 'Edit joint account' : 'Create joint account'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          <div>
            <label htmlFor="ja-name" className="block text-xs font-medium text-slate-700 mb-1">
              Account name
            </label>
            <input
              id="ja-name"
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Family Joint Account"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ja-inst" className="block text-xs font-medium text-slate-700 mb-1">
                Bank / label (optional)
              </label>
              <input
                id="ja-inst"
                type="text"
                maxLength={80}
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="e.g., HDFC Savings"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>

            <div>
              <label htmlFor="ja-opening" className="block text-xs font-medium text-slate-700 mb-1">
                Opening balance
              </label>
              <input
                id="ja-opening"
                type="number"
                min="0"
                step="0.01"
                value={opening}
                onChange={(e) => setOpening(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ja-desc" className="block text-xs font-medium text-slate-700 mb-1">
              Purpose / notes (optional)
            </label>
            <input
              id="ja-desc"
              type="text"
              maxLength={240}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Monthly salaries pooled for household expenses"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            />
          </div>

          {!editingAccount && (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">
                  Invite partner emails (they will share live access)
                </span>
                <button
                  type="button"
                  onClick={() => setMembers((prev) => [...prev, { name: '', email: '' }])}
                  className="text-xs font-medium text-[#0D6E5C] hover:underline cursor-pointer"
                >
                  + Add row
                </button>
              </div>

              {friends.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {friends.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => quickPickFriend(f)}
                      className="px-2.5 py-1 text-xs text-slate-700 bg-slate-100 hover:bg-[#ECF5F3] hover:text-[#0D6E5C] rounded-md transition-colors cursor-pointer"
                    >
                      + {f.name}
                    </button>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                {members.map((m, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      maxLength={80}
                      placeholder="Name (e.g., Subhalakshmi)"
                      value={m.name}
                      onChange={(e) =>
                        setMembers((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                        )
                      }
                      className="sm:col-span-5 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                    />
                    <input
                      type="email"
                      maxLength={160}
                      placeholder="Partner email (required to share)"
                      value={m.email}
                      onChange={(e) =>
                        setMembers((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, email: e.target.value } : row))
                        )
                      }
                      className="sm:col-span-6 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                    />
                    {members.length > 1 && (
                      <button
                        type="button"
                        aria-label="Remove row"
                        onClick={() => setMembers((prev) => prev.filter((_, i) => i !== idx))}
                        className="sm:col-span-1 p-2 text-slate-400 hover:text-red-700 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-500">
                When your partner signs in with Google using the invited email, they can immediately
                send salary deposits and log spending from this joint account.
              </p>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : editingAccount ? 'Save changes' : 'Create joint account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
