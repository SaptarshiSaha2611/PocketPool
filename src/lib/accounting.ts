import type {
  BudgetRecord,
  BudgetStatus,
  CashFlowSummary,
  CurrencyCode,
  ExpenseCategory,
  FriendBalanceSummary,
  FriendRecord,
  GroupMemberBalance,
  GroupMemberRecord,
  GroupRecord,
  JointAccountEntryRecord,
  JointAccountMemberRecord,
  JointAccountMemberSummary,
  JointAccountRecord,
  JointAccountSummary,
  SimplifiedTransfer,
  TransactionRecord,
} from '../types';
import {
  isJointPoolExpense,
  JOINT_POOL_MEMBER_ID,
  JOINT_REIMBURSEMENT_CATEGORY,
  roundMoney,
  splitCategoryPath,
} from './validation';

const EPS = 0.005;

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  const isJPY = currency === 'JPY';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: isJPY ? 0 : 2,
    maximumFractionDigits: isJPY ? 0 : 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatSignedCurrency(amount: number, currency: CurrencyCode): string {
  const abs = Math.abs(amount);
  const formatted = formatCurrency(abs, currency);
  if (amount > EPS) return `+${formatted}`;
  if (amount < -EPS) return `-${formatted}`;
  return formatted;
}

export function formatCompactCurrency(amount: number, currency: CurrencyCode): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function formatShortMonth(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString('en-US', { month: 'short' });
}

export function formatDisplayDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function getRecentMonthKeys(count = 6, anchorMonth?: string): string[] {
  const baseDate = anchorMonth
    ? new Date(Number(anchorMonth.slice(0, 4)), Number(anchorMonth.slice(5, 7)) - 1, 1)
    : new Date();
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    keys.push(`${y}-${m}`);
  }
  return keys;
}

export function computeCashFlow(
  transactions: TransactionRecord[],
  periodMonth: string
): CashFlowSummary {
  let incomeTotal = 0;
  let reimbursementsReceived = 0;
  let cashOutExpenses = 0;
  let settlementsPaid = 0;
  let jointExtraPaid = 0;
  let jointReimbursed = 0;
  let personalSpending = 0;
  let grossSharedPaidByMe = 0;

  for (const tx of transactions) {
    if (!tx.date.startsWith(periodMonth)) continue;

    if (tx.type === 'income') {
      incomeTotal += tx.amount;
    } else if (tx.type === 'settlement') {
      if (tx.settlementDirection === 'received_from_them') {
        reimbursementsReceived += tx.amount;
        if (tx.isJointSynced) jointReimbursed += tx.amount;
      } else if (tx.settlementDirection === 'paid_to_them') {
        settlementsPaid += tx.amount;
        if (tx.isJointSynced) jointExtraPaid += tx.amount;
      }
    } else if (tx.type === 'expense') {
      personalSpending += tx.personalShare;
      if (tx.paidByMemberId === 'self') {
        cashOutExpenses += tx.amount;
        if (tx.isShared) {
          grossSharedPaidByMe += tx.amount;
        }
      }
    }
  }

  const cashIn = roundMoney(incomeTotal + reimbursementsReceived);
  const cashOut = roundMoney(cashOutExpenses + settlementsPaid);
  const netCashFlow = roundMoney(cashIn - cashOut);
  const roundedPersonal = roundMoney(personalSpending);
  const realSavings = roundMoney(incomeTotal - roundedPersonal);
  const savingsRate = incomeTotal > 0 ? roundMoney((realSavings / incomeTotal) * 100) : 0;

  return {
    periodMonth,
    incomeTotal: roundMoney(incomeTotal),
    cashIn,
    cashOut,
    netCashFlow,
    personalSpending: roundedPersonal,
    grossSharedPaidByMe: roundMoney(grossSharedPaidByMe),
    reimbursementsReceived: roundMoney(reimbursementsReceived),
    settlementsPaid: roundMoney(settlementsPaid),
    jointExtraPaid: roundMoney(jointExtraPaid),
    jointReimbursed: roundMoney(jointReimbursed),
    realSavings,
    savingsRate,
  };
}

export function computeMonthlySeries(
  transactions: TransactionRecord[],
  monthsBack = 6,
  anchorMonth?: string
) {
  const keys = getRecentMonthKeys(monthsBack, anchorMonth);
  return keys.map((key) => {
    const cf = computeCashFlow(transactions, key);
    return {
      monthKey: key,
      month: formatShortMonth(key),
      income: cf.incomeTotal,
      cashOut: cf.cashOut,
      personalSpend: cf.personalSpending,
      netCashFlow: cf.netCashFlow,
    };
  });
}

export function computeCategoryBreakdown(
  transactions: TransactionRecord[],
  periodMonth: string
): Array<{ category: ExpenseCategory; amount: number; sharePct: number }> {
  const totals = new Map<ExpenseCategory, number>();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (tx.type !== 'expense' || !tx.date.startsWith(periodMonth)) continue;
    const cat = splitCategoryPath(tx.category).parent as ExpenseCategory;
    const prev = totals.get(cat) ?? 0;
    totals.set(cat, prev + tx.personalShare);
    grandTotal += tx.personalShare;
  }

  return Array.from(totals.entries())
    .map(([category, amount]) => ({
      category,
      amount: roundMoney(amount),
      sharePct: grandTotal > 0 ? roundMoney((amount / grandTotal) * 100) : 0,
    }))
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

export function computeBudgetStatuses(
  budgets: BudgetRecord[],
  transactions: TransactionRecord[],
  periodMonth: string
): BudgetStatus[] {
  const spentByExact = new Map<string, number>();
  const spentByParent = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== 'expense' || !tx.date.startsWith(periodMonth)) continue;
    spentByExact.set(tx.category, (spentByExact.get(tx.category) ?? 0) + tx.personalShare);
    const parent = splitCategoryPath(tx.category).parent;
    spentByParent.set(parent, (spentByParent.get(parent) ?? 0) + tx.personalShare);
  }

  return budgets
    .map((budget) => {
      const isSub = budget.category.includes(':');
      const spent = roundMoney(
        isSub
          ? (spentByExact.get(budget.category) ?? 0)
          : (spentByParent.get(budget.category) ?? 0)
      );
      const remaining = roundMoney(budget.monthlyLimit - spent);
      const percentUsed =
        budget.monthlyLimit > 0 ? roundMoney((spent / budget.monthlyLimit) * 100) : 0;
      const state: BudgetStatus['state'] =
        budget.monthlyLimit > 0 && spent > budget.monthlyLimit
          ? 'over_budget'
          : percentUsed >= 80
            ? 'near_limit'
            : 'on_track';
      return { budget, spent, remaining, percentUsed, state };
    })
    .sort((a, b) => b.percentUsed - a.percentUsed);
}

export function computeGroupSummary(
  group: GroupRecord,
  members: GroupMemberRecord[],
  transactions: TransactionRecord[]
): {
  totalSpend: number;
  myTotalShare: number;
  myNetBalance: number;
  memberBalances: GroupMemberBalance[];
  simplifiedTransfers: SimplifiedTransfer[];
  isSimplified: boolean;
  groupTransactions: TransactionRecord[];
} {
  const groupTransactions = transactions.filter((tx) => tx.groupId === group.id);

  // Build map seeded with current group members
  const balanceMap = new Map<string, GroupMemberBalance>();
  const ensureMember = (id: string, name: string, isSelf: boolean, email = '') => {
    if (!balanceMap.has(id)) {
      balanceMap.set(id, {
        memberId: id,
        name,
        email,
        isSelf,
        totalPaid: 0,
        totalShare: 0,
        netBalance: 0,
      });
    }
    return balanceMap.get(id)!;
  };

  for (const m of members) {
    const key = m.isSelf
      ? 'self'
      : group.isCollaborative && m.email
        ? m.email.trim().toLowerCase()
        : m.id;
    ensureMember(key, m.name, m.isSelf, m.email);
  }
  if (!balanceMap.has('self')) {
    ensureMember('self', 'You', true);
  }

  let totalSpend = 0;
  let myTotalShare = 0;

  for (const tx of groupTransactions) {
    if (tx.type === 'expense') {
      totalSpend += tx.amount;
      const payerKey = tx.paidByMemberId;
      const payer = ensureMember(payerKey, tx.paidByMemberName, payerKey === 'self', tx.paidByMemberEmail || '');
      payer.totalPaid = roundMoney(payer.totalPaid + tx.amount);
      payer.netBalance = roundMoney(payer.netBalance + tx.amount);

      for (const s of tx.splits) {
        const key = s.isSelf ? 'self' : s.memberId;
        const member = ensureMember(key, s.memberName, s.isSelf, s.memberEmail || '');
        member.totalShare = roundMoney(member.totalShare + s.amount);
        member.netBalance = roundMoney(member.netBalance - s.amount);
        if (s.isSelf) {
          myTotalShare += s.amount;
        }
      }
    } else if (tx.type === 'settlement' && tx.settlementCounterpartyId) {
      if (tx.settlementDirection === 'received_from_them') {
        const other = ensureMember(
          tx.settlementCounterpartyId,
          tx.settlementCounterpartyName || 'Member',
          false,
          tx.settlementCounterpartyEmail || ''
        );
        const self = ensureMember('self', 'You', true);
        other.netBalance = roundMoney(other.netBalance + tx.amount);
        self.netBalance = roundMoney(self.netBalance - tx.amount);
      } else if (tx.settlementDirection === 'paid_to_them') {
        const other = ensureMember(
          tx.settlementCounterpartyId,
          tx.settlementCounterpartyName || 'Member',
          false,
          tx.settlementCounterpartyEmail || ''
        );
        const self = ensureMember('self', 'You', true);
        self.netBalance = roundMoney(self.netBalance + tx.amount);
        other.netBalance = roundMoney(other.netBalance - tx.amount);
      } else if (tx.isCollaborative) {
        // Settlement between two other members in a collaborative group
        const payer = ensureMember(
          tx.paidByMemberId,
          tx.paidByMemberName || 'Member',
          false,
          tx.paidByMemberEmail || ''
        );
        const recipient = ensureMember(
          tx.settlementCounterpartyId,
          tx.settlementCounterpartyName || 'Member',
          false,
          tx.settlementCounterpartyEmail || ''
        );
        payer.netBalance = roundMoney(payer.netBalance + tx.amount);
        recipient.netBalance = roundMoney(recipient.netBalance - tx.amount);
      }
    }
  }

  const memberBalances = Array.from(balanceMap.values()).sort((a, b) => {
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
    return Math.abs(b.netBalance) - Math.abs(a.netBalance);
  });

  const isSimplified = group.simplifyDebts !== false;
  const simplifiedTransfers = isSimplified
    ? computeSimplifiedTransfers(memberBalances)
    : computeDirectTransfers(groupTransactions, balanceMap);
  const myNetBalance = balanceMap.get('self')?.netBalance ?? 0;

  return {
    totalSpend: roundMoney(totalSpend),
    myTotalShare: roundMoney(myTotalShare),
    myNetBalance: roundMoney(myNetBalance),
    memberBalances,
    simplifiedTransfers,
    isSimplified,
    groupTransactions,
  };
}

/**
 * Computes direct pairwise debts between members from individual expenses and
 * settlements (without multi-person debt simplification).
 * Positive pair amount means `a` owes `b`.
 */
export function computeDirectTransfers(
  groupTransactions: TransactionRecord[],
  balanceMap: Map<string, GroupMemberBalance>
): SimplifiedTransfer[] {
  // Ordered key `low||high`: positive value means `low` owes `high`
  const pairwise = new Map<string, number>();

  const addDebt = (debtorId: string, creditorId: string, amount: number) => {
    if (!debtorId || !creditorId || debtorId === creditorId || amount <= EPS) return;
    const [a, b, sign] =
      debtorId < creditorId ? [debtorId, creditorId, 1] : [creditorId, debtorId, -1];
    const key = `${a}||${b}`;
    pairwise.set(key, roundMoney((pairwise.get(key) ?? 0) + sign * amount));
  };

  for (const tx of groupTransactions) {
    if (tx.type === 'expense') {
      const payerKey = tx.paidByMemberId;
      for (const s of tx.splits) {
        const splitKey = s.isSelf ? 'self' : s.memberId;
        if (splitKey !== payerKey && s.amount > EPS) {
          addDebt(splitKey, payerKey, s.amount);
        }
      }
    } else if (tx.type === 'settlement' && tx.settlementCounterpartyId) {
      if (tx.settlementDirection === 'received_from_them') {
        // Other paid self -> reduces other owing self (equiv: self owes other)
        addDebt('self', tx.settlementCounterpartyId, tx.amount);
      } else if (tx.settlementDirection === 'paid_to_them') {
        // Self paid other -> reduces self owing other (equiv: other owes self)
        addDebt(tx.settlementCounterpartyId, 'self', tx.amount);
      } else if (tx.isCollaborative) {
        // Payer paid recipient -> reduces payer owing recipient (equiv: recipient owes payer)
        addDebt(tx.settlementCounterpartyId, tx.paidByMemberId, tx.amount);
      }
    }
  }

  const transfers: SimplifiedTransfer[] = [];
  for (const [key, val] of pairwise.entries()) {
    if (Math.abs(val) <= EPS) continue;
    const [a, b] = key.split('||');
    const fromId = val > 0 ? a : b;
    const toId = val > 0 ? b : a;
    const fromMember = balanceMap.get(fromId);
    const toMember = balanceMap.get(toId);
    transfers.push({
      fromId,
      fromName: fromMember?.name || 'Member',
      fromIsSelf: fromMember?.isSelf ?? fromId === 'self',
      toId,
      toName: toMember?.name || 'Member',
      toIsSelf: toMember?.isSelf ?? toId === 'self',
      amount: roundMoney(Math.abs(val)),
    });
  }

  return transfers.sort((x, y) => y.amount - x.amount);
}

export type ExpenseUserImpact = {
  label: 'you lent' | 'you borrowed' | 'you paid' | 'you received' | 'not involved' | 'settlement';
  amount: number;
  tone: 'positive' | 'negative' | 'neutral';
};

/**
 * Computes the Splitwise-style per-row readout from the signed-in user's perspective.
 */
export function computeExpenseUserImpact(tx: TransactionRecord): ExpenseUserImpact {
  if (tx.type === 'settlement') {
    if (tx.settlementDirection === 'paid_to_them') {
      return { label: 'you paid', amount: roundMoney(tx.amount), tone: 'positive' };
    }
    if (tx.settlementDirection === 'received_from_them') {
      return { label: 'you received', amount: roundMoney(tx.amount), tone: 'neutral' };
    }
    return { label: 'settlement', amount: roundMoney(tx.amount), tone: 'neutral' };
  }

  const paidBySelf = tx.paidByMemberId === 'self';
  const net = roundMoney((paidBySelf ? tx.amount : 0) - tx.personalShare);
  if (net > EPS) {
    return { label: 'you lent', amount: net, tone: 'positive' };
  }
  if (net < -EPS) {
    return { label: 'you borrowed', amount: roundMoney(Math.abs(net)), tone: 'negative' };
  }
  if (paidBySelf) {
    return { label: 'you paid', amount: 0, tone: 'neutral' };
  }
  return { label: 'not involved', amount: 0, tone: 'neutral' };
}

export function formatMonthHeading(isoDate: string): string {
  const parts = isoDate.slice(0, 7).split('-');
  if (parts.length !== 2) return isoDate;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return isoDate;
  const d = new Date(year, month - 1, 1);
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(d);
}

export function formatShortDateParts(isoDate: string): { month: string; day: string } {
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return { month: '', day: isoDate };
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = parts[2];
  if (!Number.isFinite(year) || !Number.isFinite(month)) return { month: '', day };
  const d = new Date(year, month - 1, Number(day) || 1);
  const shortMonth = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(d);
  return { month: shortMonth, day: day.padStart(2, '0') };
}

/**
 * Projects a multi-user collaborative SharedExpenseRecord into the currently
 * signed-in user's personal TransactionRecord perspective.
 */
export function projectSharedExpenseForUser(
  exp: import('../types').SharedExpenseRecord,
  myEmailRaw: string,
  myUid: string
): TransactionRecord {
  const myEmail = myEmailRaw.trim().toLowerCase();
  const isSameAsMe = (email: string) => Boolean(email) && email.trim().toLowerCase() === myEmail;

  if (exp.type === 'settlement') {
    const iPaid = isSameAsMe(exp.paidByMemberEmail);
    const iReceived = isSameAsMe(exp.settlementToMemberEmail);
    const direction = iReceived
      ? 'received_from_them'
      : iPaid
        ? 'paid_to_them'
        : 'none';

    const counterpartyId = iReceived
      ? exp.paidByMemberEmail || exp.paidByMemberId
      : exp.settlementToMemberEmail || exp.settlementToMemberId;
    const counterpartyName = iReceived ? exp.paidByMemberName : exp.settlementToMemberName;
    const counterpartyEmail = iReceived ? exp.paidByMemberEmail : exp.settlementToMemberEmail;

    return {
      id: exp.id,
      ownerId: myUid,
      type: 'settlement',
      title: exp.title,
      amount: exp.amount,
      personalShare: 0,
      category: 'Settlement',
      date: exp.date,
      notes: exp.notes,
      isShared: true,
      groupId: exp.groupId,
      groupName: exp.groupName,
      paidByMemberId: iPaid ? 'self' : exp.paidByMemberEmail || exp.paidByMemberId,
      paidByMemberName: exp.paidByMemberName,
      paidByMemberEmail: exp.paidByMemberEmail,
      splitMethod: 'none',
      splits: [],
      settlementCounterpartyId: counterpartyId,
      settlementCounterpartyName: counterpartyName,
      settlementCounterpartyEmail: counterpartyEmail,
      settlementDirection: direction,
      isCollaborative: true,
      createdAt: exp.createdAt,
      updatedAt: exp.updatedAt,
    };
  }

  const paidBySelf = isSameAsMe(exp.paidByMemberEmail);
  const splits = exp.splits.map((s) => {
    const isSelf = isSameAsMe(s.memberEmail);
    return {
      memberId: isSelf ? 'self' : s.memberEmail || s.memberId,
      memberName: s.memberName,
      memberEmail: s.memberEmail,
      amount: s.amount,
      isSelf,
    };
  });
  const mySplit = splits.find((s) => s.isSelf);

  return {
    id: exp.id,
    ownerId: myUid,
    type: 'expense',
    title: exp.title,
    amount: exp.amount,
    personalShare: mySplit ? mySplit.amount : 0,
    category: exp.category,
    date: exp.date,
    notes: exp.notes,
    isShared: true,
    groupId: exp.groupId,
    groupName: exp.groupName,
    paidByMemberId: paidBySelf ? 'self' : exp.paidByMemberEmail || exp.paidByMemberId,
    paidByMemberName: exp.paidByMemberName,
    paidByMemberEmail: exp.paidByMemberEmail,
    splitMethod: exp.splitMethod,
    splits,
    settlementCounterpartyId: '',
    settlementCounterpartyName: '',
    settlementCounterpartyEmail: '',
    settlementDirection: 'none',
    isCollaborative: true,
    createdAt: exp.createdAt,
    updatedAt: exp.updatedAt,
  };
}

/**
 * Projects a member's extra out-of-pocket joint expenses and joint pool reimbursements
 * into their personal cash flow as read-only settlement records so their personal
 * cash outflow and net cash flow reflect real money leaving/returning to their account
 * without changing true personal spending, budgets, or friend IOU balances.
 */
export function projectJointEntriesForUser(
  entriesByAccount: Record<string, JointAccountEntryRecord[]>,
  myEmailRaw: string,
  myUid: string
): TransactionRecord[] {
  const myEmail = myEmailRaw.trim().toLowerCase();
  if (!myEmail && !myUid) return [];

  const projected: TransactionRecord[] = [];
  for (const entries of Object.values(entriesByAccount)) {
    for (const entry of entries) {
      const entryEmail = (entry.memberEmail || '').trim().toLowerCase();
      const isMine =
        (Boolean(myEmail) && entryEmail === myEmail) ||
        (Boolean(myUid) && entry.memberId === myUid);
      if (!isMine) continue;

      if (entry.type === 'expense' && !isJointPoolExpense(entry)) {
        projected.push({
          id: `jextra_${entry.id}`,
          ownerId: myUid,
          type: 'settlement',
          title: entry.title,
          amount: entry.amount,
          personalShare: 0,
          category: 'Settlement',
          date: entry.date,
          notes: entry.notes || 'Paid extra from own pocket for joint account',
          isShared: false,
          groupId: entry.accountId,
          groupName: entry.accountName,
          paidByMemberId: 'self',
          paidByMemberName: entry.memberName,
          paidByMemberEmail: entry.memberEmail,
          splitMethod: 'none',
          splits: [],
          settlementCounterpartyId: '',
          settlementCounterpartyName: entry.accountName,
          settlementCounterpartyEmail: '',
          settlementDirection: 'paid_to_them',
          isJointSynced: true,
          jointAccountId: entry.accountId,
          sourceJointEntryId: entry.id,
          createdAt: entry.createdAt,
          updatedAt: entry.updatedAt,
        });
      } else if (
        entry.type === 'withdrawal' &&
        entry.category === JOINT_REIMBURSEMENT_CATEGORY
      ) {
        projected.push({
          id: `jreimb_${entry.id}`,
          ownerId: myUid,
          type: 'settlement',
          title: entry.title,
          amount: entry.amount,
          personalShare: 0,
          category: 'Settlement',
          date: entry.date,
          notes: entry.notes || 'Reimbursed from joint account',
          isShared: false,
          groupId: entry.accountId,
          groupName: entry.accountName,
          paidByMemberId: JOINT_POOL_MEMBER_ID,
          paidByMemberName: entry.accountName,
          paidByMemberEmail: '',
          splitMethod: 'none',
          splits: [],
          settlementCounterpartyId: '',
          settlementCounterpartyName: entry.accountName,
          settlementCounterpartyEmail: '',
          settlementDirection: 'received_from_them',
          isJointSynced: true,
          jointAccountId: entry.accountId,
          sourceJointEntryId: entry.id,
          createdAt: entry.createdAt,
          updatedAt: entry.updatedAt,
        });
      }
    }
  }
  return projected;
}

export function computeSimplifiedTransfers(balances: GroupMemberBalance[]): SimplifiedTransfer[] {
  const creditors = balances
    .filter((b) => b.netBalance > EPS)
    .map((b) => ({ ...b, remaining: roundMoney(b.netBalance) }))
    .sort((a, b) => b.remaining - a.remaining);

  const debtors = balances
    .filter((b) => b.netBalance < -EPS)
    .map((b) => ({ ...b, remaining: roundMoney(Math.abs(b.netBalance)) }))
    .sort((a, b) => b.remaining - a.remaining);

  const transfers: SimplifiedTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const amount = roundMoney(Math.min(debtor.remaining, creditor.remaining));

    if (amount > EPS) {
      transfers.push({
        fromId: debtor.memberId,
        fromName: debtor.name,
        fromIsSelf: debtor.isSelf,
        toId: creditor.memberId,
        toName: creditor.name,
        toIsSelf: creditor.isSelf,
        amount,
      });
    }

    debtor.remaining = roundMoney(debtor.remaining - amount);
    creditor.remaining = roundMoney(creditor.remaining - amount);

    if (debtor.remaining <= EPS) i += 1;
    if (creditor.remaining <= EPS) j += 1;
  }

  return transfers;
}

/**
 * Computes direct net balance between "You" (self) and every counterparty across all
 * shared expenses and settlements.
 * Positive = they owe you; Negative = you owe them.
 */
export function computeFriendBalances(
  transactions: TransactionRecord[],
  friends: FriendRecord[],
  groups: GroupRecord[],
  groupMembers: Record<string, GroupMemberRecord[]>
): FriendBalanceSummary[] {
  const groupNameMap = new Map<string, string>();
  for (const g of groups) {
    groupNameMap.set(g.id, g.name);
  }

  interface Agg {
    id: string;
    name: string;
    email: string;
    netBalance: number;
    groupTotals: Map<string, number>;
    sharedTxCount: number;
  }

  const byKey = new Map<string, Agg>();
  const nameToCanonical = new Map<string, string>();
  const emailToCanonical = new Map<string, string>();

  for (const f of friends) {
    byKey.set(f.id, {
      id: f.id,
      name: f.name,
      email: f.email,
      netBalance: 0,
      groupTotals: new Map(),
      sharedTxCount: 0,
    });
    nameToCanonical.set(f.name.trim().toLowerCase(), f.id);
    if (f.email) emailToCanonical.set(f.email.trim().toLowerCase(), f.id);
  }

  // Also register group members matched by email or exact lowercase name so cross-group totals roll up nicely
  for (const members of Object.values(groupMembers)) {
    for (const m of members) {
      if (m.isSelf) continue;
      const lowerEmail = m.email ? m.email.trim().toLowerCase() : '';
      const lowerName = m.name.trim().toLowerCase();
      const existingByEmail = lowerEmail ? emailToCanonical.get(lowerEmail) : undefined;
      const existingByName = nameToCanonical.get(lowerName);
      if (!existingByEmail && !existingByName) {
        const cid = lowerEmail || m.id;
        nameToCanonical.set(lowerName, cid);
        if (lowerEmail) emailToCanonical.set(lowerEmail, cid);
        byKey.set(cid, {
          id: cid,
          name: m.name,
          email: m.email,
          netBalance: 0,
          groupTotals: new Map(),
          sharedTxCount: 0,
        });
      }
    }
  }

  const resolvePerson = (rawId: string, rawName: string, rawEmail = ''): Agg => {
    const lowerEmail = rawEmail ? rawEmail.trim().toLowerCase() : '';
    if (lowerEmail && emailToCanonical.has(lowerEmail)) {
      const cid = emailToCanonical.get(lowerEmail)!;
      if (byKey.has(cid)) return byKey.get(cid)!;
    }
    if (byKey.has(rawId)) return byKey.get(rawId)!;
    const lower = rawName.trim().toLowerCase();
    if (nameToCanonical.has(lower)) {
      const cid = nameToCanonical.get(lower)!;
      if (byKey.has(cid)) return byKey.get(cid)!;
    }
    const agg: Agg = {
      id: lowerEmail || rawId,
      name: rawName,
      email: lowerEmail,
      netBalance: 0,
      groupTotals: new Map(),
      sharedTxCount: 0,
    };
    byKey.set(agg.id, agg);
    nameToCanonical.set(lower, agg.id);
    if (lowerEmail) emailToCanonical.set(lowerEmail, agg.id);
    return agg;
  };

  for (const tx of transactions) {
    if (tx.isJointSynced) continue;
    const groupKey = tx.groupId || '__direct__';
    if (tx.type === 'expense' && tx.isShared && tx.splits.length > 0) {
      if (tx.paidByMemberId === 'self') {
        for (const s of tx.splits) {
          if (s.isSelf || s.amount <= 0) continue;
          const agg = resolvePerson(s.memberId, s.memberName, s.memberEmail || '');
          agg.netBalance = roundMoney(agg.netBalance + s.amount);
          agg.groupTotals.set(groupKey, roundMoney((agg.groupTotals.get(groupKey) ?? 0) + s.amount));
          agg.sharedTxCount += 1;
        }
      } else {
        const selfSplit = tx.splits.find((s) => s.isSelf);
        if (selfSplit && selfSplit.amount > 0) {
          const agg = resolvePerson(
            tx.paidByMemberId,
            tx.paidByMemberName,
            tx.paidByMemberEmail || ''
          );
          agg.netBalance = roundMoney(agg.netBalance - selfSplit.amount);
          agg.groupTotals.set(
            groupKey,
            roundMoney((agg.groupTotals.get(groupKey) ?? 0) - selfSplit.amount)
          );
          agg.sharedTxCount += 1;
        }
      }
    } else if (
      tx.type === 'settlement' &&
      tx.settlementCounterpartyId &&
      tx.settlementDirection !== 'none'
    ) {
      const agg = resolvePerson(
        tx.settlementCounterpartyId,
        tx.settlementCounterpartyName || 'Friend',
        tx.settlementCounterpartyEmail || ''
      );
      const delta = tx.settlementDirection === 'received_from_them' ? -tx.amount : tx.amount;
      agg.netBalance = roundMoney(agg.netBalance + delta);
      agg.groupTotals.set(groupKey, roundMoney((agg.groupTotals.get(groupKey) ?? 0) + delta));
    }
  }

  return Array.from(byKey.values())
    .map((agg) => ({
      id: agg.id,
      name: agg.name,
      email: agg.email,
      netBalance: roundMoney(agg.netBalance),
      sharedTxCount: agg.sharedTxCount,
      byGroup: Array.from(agg.groupTotals.entries())
        .filter(([, bal]) => Math.abs(bal) > EPS)
        .map(([gId, balance]) => ({
          groupId: gId === '__direct__' ? '' : gId,
          groupName: gId === '__direct__' ? 'Direct splits' : (groupNameMap.get(gId) ?? 'Group'),
          balance: roundMoney(balance),
        })),
    }))
    .sort((a, b) => Math.abs(b.netBalance) - Math.abs(a.netBalance));
}

export function exportTransactionsCsv(
  transactions: TransactionRecord[],
  currency: CurrencyCode
): void {
  const headers = [
    'Date',
    'Title',
    'Type',
    'Category',
    'Total Amount',
    'Personal Share',
    'Currency',
    'Shared',
    'Group',
    'Paid By',
    'Payment Mode',
    'Credit Card',
    'Split Method',
    'Notes',
  ];
  const escapeCsv = (val: string | number | boolean) => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const rows = transactions.map((tx) => {
    const modeLabel =
      tx.paymentMode === 'cash'
        ? 'Cash'
        : tx.paymentMode === 'upi'
          ? 'UPI'
          : tx.paymentMode === 'credit_card'
            ? 'Credit Card'
            : '';
    return [
      tx.date,
      tx.title,
      tx.type,
      tx.category,
      tx.amount.toFixed(2),
      tx.personalShare.toFixed(2),
      currency,
      tx.isShared ? 'Yes' : 'No',
      tx.groupName,
      tx.paidByMemberName,
      modeLabel,
      tx.creditCardName || '',
      tx.splitMethod,
      tx.notes,
    ]
      .map(escapeCsv)
      .join(',');
  });
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `pocketpool-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Computes pooled live balance, monthly flows, per-member deposit contributions,
 * and spending-by-category breakdown for a shared joint account.
 */
export function computeJointAccountSummary(
  account: JointAccountRecord,
  members: JointAccountMemberRecord[],
  entries: JointAccountEntryRecord[],
  periodMonth: string,
  myEmailRaw: string
): JointAccountSummary {
  const myEmail = myEmailRaw.trim().toLowerCase();
  const isAllMonths = periodMonth === 'all';
  const openingBalance = roundMoney(account.openingBalance || 0);

  let totalDeposits = 0;
  let totalExpenses = 0;
  let poolExpensesTotal = 0;
  let extraExpensesTotal = 0;
  let totalWithdrawals = 0;
  let totalReimbursed = 0;
  let monthDeposits = 0;
  let monthExpenses = 0;
  let poolExpensesMonth = 0;
  let extraExpensesMonth = 0;
  let monthWithdrawals = 0;
  let monthReimbursed = 0;

  const memberMap = new Map<string, JointAccountMemberSummary>();
  const idToKey = new Map<string, string>();
  const ensureMember = (emailRaw: string, id: string, name: string, uid = '') => {
    const email = (emailRaw || '').trim().toLowerCase();
    const mappedById = (id && idToKey.get(id)) || (uid && idToKey.get(uid)) || '';
    const key = (email && memberMap.has(email) ? email : '') || mappedById || email || id || name.trim().toLowerCase();
    if (!memberMap.has(key)) {
      memberMap.set(key, {
        key,
        name: name || 'Member',
        email,
        isSelf: Boolean(myEmail) && email === myEmail,
        depositsTotal: 0,
        depositsMonth: 0,
        spentTotal: 0,
        spentMonth: 0,
        extraPaidTotal: 0,
        extraPaidMonth: 0,
        reimbursedTotal: 0,
        owedBalance: 0,
        withdrawalsTotal: 0,
        withdrawalsMonth: 0,
        contributionSharePct: 0,
        contributionShareMonthPct: 0,
      });
    }
    if (id) idToKey.set(id, key);
    if (uid) idToKey.set(uid, key);
    return memberMap.get(key)!;
  };

  for (const m of members) {
    ensureMember(m.email, m.id, m.name, m.uid);
  }

  const catTotals = new Map<ExpenseCategory, number>();
  let catGrandTotal = 0;

  for (const entry of entries) {
    const inPeriod = isAllMonths || entry.date.startsWith(periodMonth);

    if (entry.type === 'deposit') {
      const member = ensureMember(entry.memberEmail, entry.memberId, entry.memberName);
      totalDeposits += entry.amount;
      member.depositsTotal = roundMoney(member.depositsTotal + entry.amount);
      if (inPeriod) {
        monthDeposits += entry.amount;
        member.depositsMonth = roundMoney(member.depositsMonth + entry.amount);
      }
    } else if (entry.type === 'expense') {
      totalExpenses += entry.amount;
      const fromPool = isJointPoolExpense(entry);
      if (fromPool) {
        poolExpensesTotal += entry.amount;
      } else {
        extraExpensesTotal += entry.amount;
        const member = ensureMember(entry.memberEmail, entry.memberId, entry.memberName);
        member.spentTotal = roundMoney(member.spentTotal + entry.amount);
        member.extraPaidTotal = roundMoney(member.extraPaidTotal + entry.amount);
        if (inPeriod) {
          member.spentMonth = roundMoney(member.spentMonth + entry.amount);
          member.extraPaidMonth = roundMoney(member.extraPaidMonth + entry.amount);
        }
      }
      if (inPeriod) {
        monthExpenses += entry.amount;
        if (fromPool) poolExpensesMonth += entry.amount;
        else extraExpensesMonth += entry.amount;
        const cat = splitCategoryPath(entry.category).parent as ExpenseCategory;
        catTotals.set(cat, (catTotals.get(cat) ?? 0) + entry.amount);
        catGrandTotal += entry.amount;
      }
    } else if (entry.type === 'withdrawal') {
      const member = ensureMember(entry.memberEmail, entry.memberId, entry.memberName);
      const isReimbursement = entry.category === JOINT_REIMBURSEMENT_CATEGORY;
      totalWithdrawals += entry.amount;
      member.withdrawalsTotal = roundMoney(member.withdrawalsTotal + entry.amount);
      if (isReimbursement) {
        totalReimbursed += entry.amount;
        member.reimbursedTotal = roundMoney(member.reimbursedTotal + entry.amount);
      }
      if (inPeriod) {
        monthWithdrawals += entry.amount;
        member.withdrawalsMonth = roundMoney(member.withdrawalsMonth + entry.amount);
        if (isReimbursement) monthReimbursed += entry.amount;
      }
    }
  }

  const roundedDeposits = roundMoney(totalDeposits);
  const roundedExpenses = roundMoney(totalExpenses);
  const roundedPoolExpenses = roundMoney(poolExpensesTotal);
  const roundedExtraExpenses = roundMoney(extraExpensesTotal);
  const roundedWithdrawals = roundMoney(totalWithdrawals);
  const roundedReimbursed = roundMoney(totalReimbursed);
  // Real joint bank balance only subtracts pool-paid expenses and withdrawals (including reimbursements)
  const currentBalance = roundMoney(openingBalance + roundedDeposits - roundedPoolExpenses - roundedWithdrawals);
  const roundedMonthDeposits = roundMoney(monthDeposits);
  const roundedMonthExpenses = roundMoney(monthExpenses);
  const roundedMonthPoolExpenses = roundMoney(poolExpensesMonth);
  const roundedMonthExtraExpenses = roundMoney(extraExpensesMonth);
  const roundedMonthWithdrawals = roundMoney(monthWithdrawals);
  const roundedMonthReimbursed = roundMoney(monthReimbursed);
  const monthNet = roundMoney(roundedMonthDeposits - roundedMonthPoolExpenses - roundedMonthWithdrawals);

  const memberSummaries = Array.from(memberMap.values())
    .map((m) => ({
      ...m,
      owedBalance: roundMoney(Math.max(0, m.extraPaidTotal - m.reimbursedTotal)),
      contributionSharePct:
        roundedDeposits > 0 ? roundMoney((m.depositsTotal / roundedDeposits) * 100) : 0,
      contributionShareMonthPct:
        roundedMonthDeposits > 0 ? roundMoney((m.depositsMonth / roundedMonthDeposits) * 100) : 0,
    }))
    .sort((a, b) => {
      if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
      const aPrimary = isAllMonths ? a.depositsTotal : a.depositsMonth;
      const bPrimary = isAllMonths ? b.depositsTotal : b.depositsMonth;
      if (bPrimary !== aPrimary) return bPrimary - aPrimary;
      return b.depositsTotal - a.depositsTotal;
    });

  const totalOwedToMembers = roundMoney(
    memberSummaries.reduce((sum, m) => sum + m.owedBalance, 0)
  );

  const categoryBreakdown = Array.from(catTotals.entries())
    .map(([category, amount]) => ({
      category,
      amount: roundMoney(amount),
      sharePct: catGrandTotal > 0 ? roundMoney((amount / catGrandTotal) * 100) : 0,
    }))
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  return {
    openingBalance,
    totalDeposits: roundedDeposits,
    totalExpenses: roundedExpenses,
    poolExpensesTotal: roundedPoolExpenses,
    extraExpensesTotal: roundedExtraExpenses,
    totalWithdrawals: roundedWithdrawals,
    totalReimbursed: roundedReimbursed,
    totalOwedToMembers,
    currentBalance,
    monthDeposits: roundedMonthDeposits,
    monthExpenses: roundedMonthExpenses,
    poolExpensesMonth: roundedMonthPoolExpenses,
    extraExpensesMonth: roundedMonthExtraExpenses,
    monthWithdrawals: roundedMonthWithdrawals,
    monthReimbursed: roundedMonthReimbursed,
    monthNet,
    memberSummaries,
    categoryBreakdown,
  };
}

export function exportJointEntriesCsv(
  accountName: string,
  entries: JointAccountEntryRecord[],
  currency: CurrencyCode
): void {
  const headers = ['Date', 'Type', 'Title', 'Category', 'Amount', 'Currency', 'Member', 'Email', 'Notes'];
  const escapeCsv = (val: string | number) => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const rows = entries.map((e) =>
    [
      e.date,
      e.type,
      e.title,
      e.category,
      e.amount.toFixed(2),
      currency,
      e.memberName,
      e.memberEmail,
      e.notes,
    ]
      .map(escapeCsv)
      .join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const safeName = accountName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'joint-account';
  const link = document.createElement('a');
  link.href = url;
  link.download = `pocketpool-${safeName}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
