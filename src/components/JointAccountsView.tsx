import { useMemo, useState } from 'react';
import type {
  CurrencyCode,
  CustomCategoryKind,
  CustomCategoryRecord,
  FriendRecord,
  JointAccountEntryRecord,
  JointAccountEntryType,
  JointAccountMemberRecord,
  JointAccountRecord,
  RecurringFrequency,
} from '../types';
import { todayIsoDate } from '../lib/validation';
import { computeJointAccountSummary } from '../lib/accounting';
import type { JointAccountEntryInput } from '../lib/firestoreService';
import { JointAccountModal } from './joint/JointAccountModal';
import { JointEntryModal, type JointMemberOption } from './joint/JointEntryModal';
import { JointAccountsList } from './joint/JointAccountsList';
import { JointAccountDetail } from './joint/JointAccountDetail';

interface JointAccountsViewProps {
  accounts: JointAccountRecord[];
  membersByAccount: Record<string, JointAccountMemberRecord[]>;
  entriesByAccount: Record<string, JointAccountEntryRecord[]>;
  friends: FriendRecord[];
  currency: CurrencyCode;
  currentUid: string;
  userEmailLower: string;
  selfName: string;
  availableMonths: string[];
  onCreateAccount: (input: {
    name: string;
    institution: string;
    description: string;
    openingBalance: number;
    members: Array<{ name: string; email: string }>;
  }) => Promise<string>;
  onUpdateAccount: (
    accountId: string,
    input: {
      name: string;
      institution: string;
      description: string;
      openingBalance: number;
    }
  ) => Promise<void>;
  onDeleteAccount: (
    account: JointAccountRecord,
    memberIds: string[],
    entryIds: string[],
    categoryIds: string[]
  ) => Promise<void>;
  onAddMember: (accountId: string, name: string, email: string) => Promise<void>;
  onLinkMemberEmail: (
    account: JointAccountRecord,
    member: JointAccountMemberRecord,
    email: string
  ) => Promise<void>;
  onRemoveMember: (account: JointAccountRecord, member: JointAccountMemberRecord) => Promise<void>;
  onSaveEntry: (
    input: JointAccountEntryInput,
    editId?: string,
    recurring?: { frequency: RecurringFrequency }
  ) => Promise<void>;
  onDeleteEntry: (accountId: string, entryId: string) => Promise<void>;
  categoriesByAccount: Record<string, CustomCategoryRecord[]>;
  onAddCategory: (
    accountId: string,
    name: string,
    kind: CustomCategoryKind
  ) => Promise<CustomCategoryRecord>;
  onRenameCategory: (
    accountId: string,
    category: CustomCategoryRecord,
    newName: string
  ) => Promise<string>;
  onDeleteCategory: (
    accountId: string,
    category: CustomCategoryRecord,
    childCategoryIds?: string[]
  ) => Promise<void>;
}

export function JointAccountsView({
  accounts,
  membersByAccount,
  entriesByAccount,
  friends,
  currency,
  currentUid,
  userEmailLower,
  selfName,
  availableMonths,
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
  onAddMember,
  onLinkMemberEmail,
  onRemoveMember,
  onSaveEntry,
  onDeleteEntry,
  categoriesByAccount,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
}: JointAccountsViewProps) {
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [periodMonth, setPeriodMonth] = useState<string>(todayIsoDate().slice(0, 7));

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<JointAccountRecord | null>(null);

  const [entryModalState, setEntryModalState] = useState<{
    open: boolean;
    type: JointAccountEntryType;
    editingEntry: JointAccountEntryRecord | null;
  }>({ open: false, type: 'deposit', editingEntry: null });

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) ?? null,
    [accounts, selectedAccountId]
  );

  const summariesByAccount = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeJointAccountSummary>>();
    for (const acc of accounts) {
      map.set(
        acc.id,
        computeJointAccountSummary(
          acc,
          membersByAccount[acc.id] || [],
          entriesByAccount[acc.id] || [],
          periodMonth,
          userEmailLower
        )
      );
    }
    return map;
  }, [accounts, membersByAccount, entriesByAccount, periodMonth, userEmailLower]);

  const monthOptions = useMemo(() => {
    const set = new Set<string>(availableMonths);
    for (const list of Object.values(entriesByAccount)) {
      for (const e of list) {
        if (e.date && e.date.length >= 7) set.add(e.date.slice(0, 7));
      }
    }
    return Array.from(set).sort((a, b) => (a < b ? 1 : -1));
  }, [availableMonths, entriesByAccount]);

  const memberOptions = useMemo<JointMemberOption[]>(() => {
    if (!selectedAccount) return [];
    const members = membersByAccount[selectedAccount.id] || [];
    const opts: JointMemberOption[] = members.map((m) => ({
      key: m.id,
      memberId: m.uid || m.id,
      name: m.name,
      email: m.email,
      isSelf:
        Boolean(m.isSelf) || (Boolean(userEmailLower) && m.email.toLowerCase() === userEmailLower),
    }));
    if (!opts.some((o) => o.isSelf)) {
      opts.unshift({
        key: 'self',
        memberId: currentUid,
        name: selfName,
        email: userEmailLower,
        isSelf: true,
      });
    }
    return opts;
  }, [selectedAccount, membersByAccount, currentUid, selfName, userEmailLower]);

  const openCreateAccount = () => {
    setEditingAccount(null);
    setAccountModalOpen(true);
  };

  const openEditAccount = (acc: JointAccountRecord) => {
    setEditingAccount(acc);
    setAccountModalOpen(true);
  };

  const accountModal = (
    <JointAccountModal
      open={accountModalOpen}
      editingAccount={editingAccount}
      friends={friends}
      onClose={() => setAccountModalOpen(false)}
      onCreate={onCreateAccount}
      onUpdate={onUpdateAccount}
      onCreated={(id) => setSelectedAccountId(id)}
    />
  );

  if (selectedAccount) {
    const members = membersByAccount[selectedAccount.id] || [];
    const entries = entriesByAccount[selectedAccount.id] || [];
    const accountCategories = categoriesByAccount[selectedAccount.id] || [];
    return (
      <>
        {accountModal}
        <JointEntryModal
          open={entryModalState.open}
          account={selectedAccount}
          initialType={entryModalState.type}
          editingEntry={entryModalState.editingEntry}
          memberOptions={memberOptions}
          currency={currency}
          customCategories={accountCategories}
          onAddCategory={(name, kind) => onAddCategory(selectedAccount.id, name, kind)}
          onRenameCategory={(cat, newName) => onRenameCategory(selectedAccount.id, cat, newName)}
          onDeleteCategory={(cat) => onDeleteCategory(selectedAccount.id, cat)}
          onSave={onSaveEntry}
          onClose={() => setEntryModalState((prev) => ({ ...prev, open: false }))}
        />
        <JointAccountDetail
          account={selectedAccount}
          members={members}
          entries={entries}
          summary={summariesByAccount.get(selectedAccount.id)!}
          currency={currency}
          currentUid={currentUid}
          userEmailLower={userEmailLower}
          periodMonth={periodMonth}
          onChangePeriodMonth={setPeriodMonth}
          monthOptions={monthOptions}
          customCategories={accountCategories}
          onBack={() => setSelectedAccountId(null)}
          onEditAccount={() => openEditAccount(selectedAccount)}
          onDeleteAccount={async () => {
            await onDeleteAccount(
              selectedAccount,
              members.map((m) => m.id),
              entries.map((e) => e.id),
              accountCategories.map((c) => c.id)
            );
            setSelectedAccountId(null);
          }}
          onAddMember={(name, email) => onAddMember(selectedAccount.id, name, email)}
          onLinkMemberEmail={(member, email) => onLinkMemberEmail(selectedAccount, member, email)}
          onRemoveMember={(member) => onRemoveMember(selectedAccount, member)}
          onOpenEntry={(type, existing) =>
            setEntryModalState({ open: true, type, editingEntry: existing ?? null })
          }
          onReimburseMember={async (member) => {
            const matchedOpt = memberOptions.find(
              (o) =>
                (member.email && o.email.toLowerCase() === member.email.toLowerCase()) ||
                o.name.toLowerCase() === member.name.toLowerCase()
            );
            await onSaveEntry({
              accountId: selectedAccount.id,
              accountName: selectedAccount.name,
              type: 'withdrawal',
              title: `Reimbursement to ${member.name}`,
              amount: member.owedBalance,
              category: 'Reimbursement',
              date: todayIsoDate(),
              notes: 'Reimbursed out-of-pocket joint spending from pool',
              memberId: matchedOpt?.memberId || member.key,
              memberName: member.name,
              memberEmail: member.email,
            });
          }}
          onDeleteEntry={(entryId) => onDeleteEntry(selectedAccount.id, entryId)}
        />
      </>
    );
  }

  return (
    <>
      {accountModal}
      <JointAccountsList
        accounts={accounts}
        membersByAccount={membersByAccount}
        summariesByAccount={summariesByAccount}
        currency={currency}
        onSelectAccount={setSelectedAccountId}
        onOpenCreate={openCreateAccount}
      />
    </>
  );
}
