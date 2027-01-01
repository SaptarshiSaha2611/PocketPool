import { useState } from 'react';
import {
  GitFork,
  LogOut,
  Pencil,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  CurrencyCode,
  GroupCategory,
  GroupMemberBalance,
  GroupMemberRecord,
  GroupRecord,
} from '../../types';
import { formatCurrency } from '../../lib/accounting';
import { getGroupTypeMeta } from './groupIcons';

interface GroupSettingsModalProps {
  open: boolean;
  group: GroupRecord;
  members: GroupMemberRecord[];
  memberBalances: GroupMemberBalance[];
  myNetBalance: number;
  currency: CurrencyCode;
  currentUid: string;
  userEmailLower: string;
  onClose: () => void;
  onEditGroupDetails: () => void;
  onUpdateGroup: (
    group: GroupRecord,
    input: {
      name?: string;
      category?: GroupCategory;
      description?: string;
      defaultSplit?: 'equal' | 'exact' | 'percentage';
      simplifyDebts?: boolean;
    }
  ) => Promise<void>;
  onAddMember: (groupId: string, name: string, email: string) => Promise<void>;
  onRemoveMember: (group: GroupRecord, member: GroupMemberRecord) => Promise<void>;
  onMigrateGroup: (group: GroupRecord) => Promise<string>;
  onMigratedToId: (newId: string) => void;
  onLeaveGroup: (group: GroupRecord, myMember: GroupMemberRecord) => Promise<void>;
  onDeleteGroup: (group: GroupRecord, memberIds: string[]) => Promise<void>;
  onGroupExited: () => void;
}

export function GroupSettingsModal({
  open,
  group,
  members,
  memberBalances,
  myNetBalance,
  currency,
  currentUid,
  userEmailLower,
  onClose,
  onEditGroupDetails,
  onUpdateGroup,
  onAddMember,
  onRemoveMember,
  onMigrateGroup,
  onMigratedToId,
  onLeaveGroup,
  onDeleteGroup,
  onGroupExited,
}: GroupSettingsModalProps) {
  const [showAddMember, setShowAddMember] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [savingToggle, setSavingToggle] = useState(false);

  if (!open) return null;

  const meta = getGroupTypeMeta(group.category);
  const GroupIcon = meta.icon;
  const simplifyDebts = group.simplifyDebts !== false;
  const defaultSplit = group.defaultSplit || 'equal';
  const isCreator = !group.isCollaborative || group.createdByUid === currentUid;
  const myMember = members.find(
    (m) => m.isSelf || (userEmailLower && (m.email || '').trim().toLowerCase() === userEmailLower)
  );
  const hasOutstandingBalance = Math.abs(myNetBalance) > 0.005;

  const handleAddMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setAddingMember(true);
    try {
      await onAddMember(group.id, newName.trim(), newEmail.trim());
      setNewName('');
      setNewEmail('');
      setShowAddMember(false);
    } finally {
      setAddingMember(false);
    }
  };

  const handleToggleSimplify = async () => {
    setSavingToggle(true);
    try {
      await onUpdateGroup(group, { simplifyDebts: !simplifyDebts });
    } finally {
      setSavingToggle(false);
    }
  };

  const handleDefaultSplitChange = async (next: 'equal' | 'exact' | 'percentage') => {
    setSavingToggle(true);
    try {
      await onUpdateGroup(group, { defaultSplit: next });
    } finally {
      setSavingToggle(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="group-settings-title"
        className="w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden my-8"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 id="group-settings-title" className="font-display text-lg font-semibold text-slate-900">
            Group settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="max-h-[80vh] overflow-y-auto divide-y divide-slate-100">
          {/* Group header + edit pencil */}
          <div className="px-6 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${meta.bgClass}`}
              >
                <GroupIcon className={`w-6 h-6 ${meta.iconClass}`} />
              </div>
              <div className="min-w-0">
                <p className="font-display text-base font-semibold text-slate-900 truncate">
                  {group.name}
                </p>
                <p className="text-xs text-slate-500">
                  {group.category}
                  {group.description ? ` · ${group.description}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onEditGroupDetails();
              }}
              aria-label="Edit group name and type"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
            >
              <Pencil className="w-4 h-4" />
            </button>
          </div>

          {/* Group members */}
          <div className="px-6 py-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-500">Group members</h3>
              <button
                type="button"
                onClick={() => setShowAddMember((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0D6E5C] hover:underline cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Add people to group
              </button>
            </div>

            {showAddMember && (
              <form
                onSubmit={handleAddMemberSubmit}
                className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2"
              >
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Name"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                  />
                  <input
                    type="email"
                    required={Boolean(group.isCollaborative)}
                    placeholder="Google email address"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddMember(false)}
                    className="px-3 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={addingMember}
                    className="px-3 py-1 text-xs font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-md cursor-pointer"
                  >
                    {addingMember ? 'Adding...' : 'Add member'}
                  </button>
                </div>
              </form>
            )}

            <ul className="divide-y divide-slate-100">
              {memberBalances.map((mb) => {
                const getsBack = mb.netBalance > 0.005;
                const owes = mb.netBalance < -0.005;
                const initial = (mb.name || 'M').trim().charAt(0).toUpperCase();
                const matchedMem = members.find(
                  (m) =>
                    m.id === mb.memberId ||
                    (m.email && mb.email && m.email.toLowerCase() === mb.email.toLowerCase())
                );
                const canRemove = !mb.isSelf && !getsBack && !owes && Boolean(matchedMem);

                return (
                  <li key={mb.memberId} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-700 font-semibold text-sm flex items-center justify-center shrink-0">
                        {initial}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {mb.isSelf ? `${mb.name} (you)` : mb.name}
                        </p>
                        {mb.email && (
                          <p className="text-xs text-slate-500 truncate">{mb.email}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <p
                          className={`text-[11px] font-medium ${
                            getsBack ? 'text-[#0D6E5C]' : owes ? 'text-red-700' : 'text-slate-400'
                          }`}
                        >
                          {getsBack ? 'gets back' : owes ? 'owes' : 'settled'}
                        </p>
                        <p
                          className={`font-mono text-xs font-tabular font-semibold ${
                            getsBack ? 'text-[#0D6E5C]' : owes ? 'text-red-700' : 'text-slate-500'
                          }`}
                        >
                          {formatCurrency(Math.abs(mb.netBalance), currency)}
                        </p>
                      </div>
                      {canRemove && matchedMem && (
                        <button
                          type="button"
                          onClick={() => onRemoveMember(group, matchedMem)}
                          aria-label={`Remove ${mb.name}`}
                          className="p-1 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Advanced settings */}
          <div className="px-6 py-5 space-y-5">
            <h3 className="text-xs font-semibold text-slate-500">Advanced settings</h3>

            {/* Simplify group debts */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <GitFork className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Simplify group debts</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Automatically combines debts to reduce the total number of repayments between
                    group members.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={simplifyDebts}
                aria-label="Simplify group debts"
                disabled={savingToggle}
                onClick={handleToggleSimplify}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  simplifyDebts ? 'bg-[#0D6E5C]' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    simplifyDebts ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Default split */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-slate-900">Default split</p>
                <p className="text-xs text-slate-500">
                  Used automatically when adding a new expense in this group
                </p>
              </div>
              <select
                aria-label="Default split method"
                value={defaultSplit}
                disabled={savingToggle}
                onChange={(e) =>
                  handleDefaultSplitChange(e.target.value as 'equal' | 'exact' | 'percentage')
                }
                className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C] shrink-0"
              >
                <option value="equal">Split equally</option>
                <option value="exact">Exact amounts</option>
                <option value="percentage">Percentages</option>
              </select>
            </div>

            {!group.isCollaborative && (
              <div className="pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={async () => {
                    const newId = await onMigrateGroup(group);
                    onClose();
                    onMigratedToId(newId);
                  }}
                  className="text-sm font-medium text-[#0D6E5C] hover:underline cursor-pointer"
                >
                  Enable live email sharing for this group
                </button>
              </div>
            )}

            {/* Leave group (non-creator collaborative members) */}
            {group.isCollaborative && !isCreator && myMember && (
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="flex items-start gap-3">
                  <LogOut className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                  <div className="flex-1">
                    {!confirmLeave ? (
                      <button
                        type="button"
                        disabled={hasOutstandingBalance}
                        onClick={() => setConfirmLeave(true)}
                        className="text-sm font-medium text-slate-800 hover:text-red-700 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer"
                      >
                        Leave group
                      </button>
                    ) : (
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-slate-600">Leave "{group.name}"?</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await onLeaveGroup(group, myMember);
                            onClose();
                            onGroupExited();
                          }}
                          className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                        >
                          Confirm leave
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmLeave(false)}
                          className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                    {hasOutstandingBalance && (
                      <p className="text-xs text-slate-500 mt-1">
                        You can't leave this group because you have an outstanding balance. Please
                        settle up first and try again.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Delete group (creator or legacy owner) */}
            {isCreator && (
              <div className="pt-2 border-t border-slate-100">
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-2 text-sm font-medium text-red-700 hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete group
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-3 p-3 bg-red-50 border border-red-200 rounded-lg">
                    <span className="text-xs text-red-800 flex-1">
                      Delete "{group.name}" and all its shared records?
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onDeleteGroup(
                          group,
                          members.map((m) => m.id)
                        );
                        onClose();
                        onGroupExited();
                      }}
                      className="px-3 py-1 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-md cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
