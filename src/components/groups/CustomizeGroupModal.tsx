import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { FriendRecord, GroupCategory, GroupRecord } from '../../types';
import { GROUP_CATEGORIES } from '../../lib/validation';
import { getGroupTypeMeta } from './groupIcons';

interface CustomizeGroupModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialGroup?: GroupRecord | null;
  friends: FriendRecord[];
  onClose: () => void;
  onCreate?: (input: {
    name: string;
    category: GroupCategory;
    description: string;
    defaultSplit: 'equal' | 'exact' | 'percentage';
    simplifyDebts: boolean;
    members: Array<{ name: string; email: string }>;
  }) => Promise<string>;
  onUpdate?: (
    group: GroupRecord,
    input: { name: string; category: GroupCategory; description: string }
  ) => Promise<void>;
}

export function CustomizeGroupModal({
  open,
  mode,
  initialGroup,
  friends,
  onClose,
  onCreate,
  onUpdate,
}: CustomizeGroupModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<GroupCategory>('Trip');
  const [description, setDescription] = useState('');
  const [members, setMembers] = useState<Array<{ name: string; email: string }>>([
    { name: '', email: '' },
  ]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && initialGroup) {
      setName(initialGroup.name);
      setCategory(initialGroup.category || 'Other');
      setDescription(initialGroup.description || '');
    } else {
      setName('');
      setCategory('Trip');
      setDescription('');
      setMembers([{ name: '', email: '' }]);
    }
  }, [open, mode, initialGroup]);

  if (!open) return null;

  const activeMeta = getGroupTypeMeta(category);
  const ActiveIcon = activeMeta.icon;

  const quickPickFriend = (friend: FriendRecord) => {
    const emptyIdx = members.findIndex((m) => !m.name.trim());
    if (emptyIdx >= 0) {
      setMembers((prev) =>
        prev.map((m, i) => (i === emptyIdx ? { name: friend.name, email: friend.email } : m))
      );
    } else if (!members.some((m) => m.name.toLowerCase() === friend.name.toLowerCase())) {
      setMembers((prev) => [...prev, { name: friend.name, email: friend.email }]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    setSaving(true);
    try {
      if (mode === 'edit' && initialGroup && onUpdate) {
        await onUpdate(initialGroup, {
          name: cleanName,
          category,
          description: description.trim(),
        });
      } else if (mode === 'create' && onCreate) {
        await onCreate({
          name: cleanName,
          category,
          description: description.trim(),
          defaultSplit: 'equal',
          simplifyDebts: true,
          members: members.filter((m) => m.name.trim() || m.email.trim()),
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="customize-group-title"
        className="w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden my-8"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 id="customize-group-title" className="font-display text-lg font-semibold text-slate-900">
            {mode === 'edit' ? 'Customize group' : 'Create shared group'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Splitwise-style group icon preview + group name */}
          <div className="flex items-end gap-4">
            <div
              className={`w-14 h-14 rounded-xl flex items-center justify-center shrink-0 border border-slate-200/80 ${activeMeta.bgClass}`}
            >
              <ActiveIcon className={`w-7 h-7 ${activeMeta.iconClass}`} />
            </div>
            <div className="flex-1 min-w-0">
              <label htmlFor="grp-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Group name
              </label>
              <input
                id="grp-name"
                type="text"
                required
                maxLength={80}
                placeholder="e.g. Car repair, Goa Trip, Home"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
              />
            </div>
          </div>

          {/* Visual Type Selector Grid */}
          <div>
            <p className="text-xs font-medium text-slate-700 mb-2">Type</p>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {GROUP_CATEGORIES.map((c) => {
                const meta = getGroupTypeMeta(c);
                const Icon = meta.icon;
                const selected = category === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className={`flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#0D6E5C] bg-[#ECF5F3] text-[#0D6E5C]'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span>{c}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="grp-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
              Description (optional)
            </label>
            <input
              id="grp-desc"
              type="text"
              maxLength={240}
              placeholder="Shared bills & costs"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
            />
          </div>

          {mode === 'create' && (
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-medium text-slate-700 block">
                    Invite members by Google email
                  </span>
                  <span className="text-xs text-slate-500">
                    Members sign in with that email to view and add shared expenses
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMembers((prev) => [...prev, { name: '', email: '' }])}
                  className="text-xs font-medium text-[#0D6E5C] hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                >
                  + Add row
                </button>
              </div>

              {friends.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>From friends:</span>
                  {friends.slice(0, 6).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => quickPickFriend(f)}
                      className="text-[#0D6E5C] hover:underline cursor-pointer"
                    >
                      {f.name}
                    </button>
                  ))}
                </div>
              )}

              {members.map((m, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Member name"
                    maxLength={80}
                    value={m.name}
                    onChange={(e) =>
                      setMembers((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                      )
                    }
                    className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                  />
                  <input
                    type="email"
                    placeholder="Email (optional)"
                    maxLength={160}
                    value={m.email}
                    onChange={(e) =>
                      setMembers((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, email: e.target.value } : row))
                      )
                    }
                    className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                  />
                  {members.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setMembers((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove row"
                      className="p-2 text-slate-400 hover:text-red-700 cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {saving ? 'Saving...' : mode === 'edit' ? 'Done' : 'Create group'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
