import { useMemo, useState } from 'react';
import { Check, Pencil, Play, Plus, Repeat, Trash2, X } from 'lucide-react';
import type {
  CurrencyCode,
  CustomCategoryKind,
  CustomCategoryRecord,
  ExpenseCategory,
  IncomeCategory,
  JointAccountRecord,
  RecurringFrequency,
  RecurringRuleRecord,
  RecurringTargetType,
} from '../types';
import {
  advanceRecurringDate,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  isoWeekdayName,
  MAX_AMOUNT,
  RECURRING_FREQUENCIES,
  recurringAnnualEquivalent,
  recurringFrequencyLabel,
  recurringMonthlyEquivalent,
  todayIsoDate,
} from '../lib/validation';
import { formatCurrency, formatDisplayDate } from '../lib/accounting';
import type { RecurringRuleInput } from '../lib/firestoreService';
import { CategorySelect } from './CategorySelect';

interface RecurringViewProps {
  rules: RecurringRuleRecord[];
  jointAccounts: JointAccountRecord[];
  currency: CurrencyCode;
  onCreateRule: (input: RecurringRuleInput, postNow: boolean) => Promise<void>;
  onUpdateRule: (ruleId: string, input: RecurringRuleInput) => Promise<void>;
  onToggleRule: (rule: RecurringRuleRecord, enabled: boolean) => Promise<void>;
  onPostNow: (rule: RecurringRuleRecord) => Promise<void>;
  onDenyRule?: (rule: RecurringRuleRecord) => Promise<void>;
  busyRuleId?: string | null;
  onDeleteRule: (rule: RecurringRuleRecord) => Promise<void>;
  customCategories: CustomCategoryRecord[];
  onAddCategory: (name: string, kind: CustomCategoryKind) => Promise<CustomCategoryRecord>;
  onRenameCategory: (category: CustomCategoryRecord, newName: string) => Promise<string>;
  onDeleteCategory: (category: CustomCategoryRecord) => Promise<void>;
}

type FrequencyFilter = 'all' | RecurringFrequency;

export function RecurringView({
  rules,
  jointAccounts,
  currency,
  onCreateRule,
  onUpdateRule,
  onToggleRule,
  onPostNow,
  onDenyRule,
  busyRuleId = null,
  onDeleteRule,
  customCategories,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
}: RecurringViewProps) {
  const [freqFilter, setFreqFilter] = useState<FrequencyFilter>('all');
  const [targetFilter, setTargetFilter] = useState<'all' | RecurringTargetType>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<RecurringRuleRecord | null>(null);

  // Form state
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [category, setCategory] = useState<ExpenseCategory | IncomeCategory>('Utilities');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [startDate, setStartDate] = useState(todayIsoDate());
  const [billingDayStr, setBillingDayStr] = useState(String(Number(todayIsoDate().slice(8, 10)) || 1));
  const [targetType, setTargetType] = useState<RecurringTargetType>('personal');
  const [targetAccountId, setTargetAccountId] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [postDueNow, setPostDueNow] = useState(true);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const today = todayIsoDate();

  const stats = useMemo(() => {
    let personalMonthlyExpenseEq = 0;
    let personalAnnualExpenseEq = 0;
    let personalMonthlyIncomeEq = 0;
    let jointMonthlyExpenseEq = 0;
    let jointAnnualExpenseEq = 0;
    let jointMonthlyIncomeEq = 0;
    let activeCount = 0;
    let pausedCount = 0;
    let pendingCount = 0;

    for (const r of rules) {
      if (r.enabled) {
        activeCount += 1;
        if (r.nextDueDate && r.nextDueDate <= today) pendingCount += 1;
        const isJoint = r.targetType === 'joint';
        if (r.type === 'expense') {
          if (isJoint) {
            jointMonthlyExpenseEq += recurringMonthlyEquivalent(r.amount, r.frequency);
            jointAnnualExpenseEq += recurringAnnualEquivalent(r.amount, r.frequency);
          } else {
            personalMonthlyExpenseEq += recurringMonthlyEquivalent(r.amount, r.frequency);
            personalAnnualExpenseEq += recurringAnnualEquivalent(r.amount, r.frequency);
          }
        } else {
          if (isJoint) {
            jointMonthlyIncomeEq += recurringMonthlyEquivalent(r.amount, r.frequency);
          } else {
            personalMonthlyIncomeEq += recurringMonthlyEquivalent(r.amount, r.frequency);
          }
        }
      } else {
        pausedCount += 1;
      }
    }

    return {
      personalMonthlyExpenseEq,
      personalAnnualExpenseEq,
      personalMonthlyIncomeEq,
      jointMonthlyExpenseEq,
      jointAnnualExpenseEq,
      jointMonthlyIncomeEq,
      hasJointRules: rules.some((r) => r.targetType === 'joint'),
      activeCount,
      pausedCount,
      pendingCount,
    };
  }, [rules, today]);

  const filteredRules = useMemo(() => {
    return rules
      .filter((r) => {
        if (freqFilter !== 'all' && r.frequency !== freqFilter) return false;
        if (targetFilter === 'joint' && r.targetType !== 'joint') return false;
        if (targetFilter === 'personal' && r.targetType === 'joint') return false;
        return true;
      })
      .sort((a, b) => {
        if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
        return a.nextDueDate < b.nextDueDate ? -1 : a.nextDueDate > b.nextDueDate ? 1 : 0;
      });
  }, [rules, freqFilter, targetFilter]);

  const openCreateModal = () => {
    const todayStr = todayIsoDate();
    setEditingRule(null);
    setType('expense');
    setTitle('');
    setAmountStr('');
    setCategory('Utilities');
    setFrequency('monthly');
    setStartDate(todayStr);
    setBillingDayStr(String(Number(todayStr.slice(8, 10)) || 1));
    setTargetType('personal');
    setTargetAccountId(jointAccounts[0]?.id || '');
    setEnabled(true);
    setPostDueNow(true);
    setNotes('');
    setError('');
    setModalOpen(true);
  };

  const openEditModal = (rule: RecurringRuleRecord) => {
    setEditingRule(rule);
    setType(rule.type);
    setTitle(rule.title);
    setAmountStr(String(rule.amount));
    setCategory(rule.category);
    setFrequency(rule.frequency);
    setStartDate(rule.nextDueDate);
    setBillingDayStr(String(rule.billingDay));
    setTargetType(rule.targetType);
    setTargetAccountId(rule.targetAccountId || jointAccounts[0]?.id || '');
    setEnabled(rule.enabled);
    setPostDueNow(false);
    setNotes(rule.notes);
    setError('');
    setModalOpen(true);
  };

  const handleTypeSwitch = (next: 'expense' | 'income') => {
    setType(next);
    setCategory(next === 'income' ? 'Salary' : 'Utilities');
  };

  const handleStartDateChange = (nextDate: string) => {
    setStartDate(nextDate);
    const day = Number(nextDate.slice(8, 10));
    if (Number.isFinite(day) && day >= 1 && day <= 31) {
      setBillingDayStr(String(day));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const parsedAmount = Number(amountStr);
    if (!title.trim()) {
      setError('Please enter a description (e.g., Internet bill).');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > MAX_AMOUNT) {
      setError(`Amount must be between 0.01 and ${MAX_AMOUNT.toLocaleString()}.`);
      return;
    }
    if (targetType === 'joint' && !targetAccountId) {
      setError('Select a joint account or switch to Personal ledger.');
      return;
    }

    const billingDay = Math.min(31, Math.max(1, Number(billingDayStr) || Number(startDate.slice(8, 10)) || 1));
    const chosenAccount =
      targetType === 'joint' ? jointAccounts.find((a) => a.id === targetAccountId) : undefined;

    const shouldPostNow = !editingRule && enabled && postDueNow && startDate <= today;
    const nextDueDate = shouldPostNow
      ? advanceRecurringDate(startDate, frequency, billingDay)
      : startDate;

    const payload: RecurringRuleInput = {
      type,
      title: title.trim(),
      amount: parsedAmount,
      category,
      frequency,
      billingDay,
      startDate: editingRule ? editingRule.startDate : startDate,
      nextDueDate,
      lastPostedDate: editingRule ? editingRule.lastPostedDate : shouldPostNow ? startDate : '',
      enabled,
      targetType,
      targetAccountId: chosenAccount ? chosenAccount.id : '',
      targetAccountName: chosenAccount ? chosenAccount.name : '',
      notes: notes.trim(),
    };

    setSaving(true);
    try {
      if (editingRule) {
        await onUpdateRule(editingRule.id, payload);
      } else {
        await onCreateRule(payload, shouldPostNow);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save recurring rule.');
    } finally {
      setSaving(false);
    }
  };

  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Schedule recurring bills or income—daily, weekly, monthly, quarterly, half-yearly, or yearly. Due entries send a notification so you can approve or deny before anything is added.
        </p>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New recurring rule
        </button>
      </div>

      {/* 3-card Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1.5">Personal monthly recurring</p>
          <p className="font-mono text-2xl font-semibold font-tabular text-slate-900">
            {formatCurrency(stats.personalMonthlyExpenseEq, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            {stats.personalMonthlyIncomeEq > 0
              ? `Income +${formatCurrency(stats.personalMonthlyIncomeEq, currency)}/mo`
              : 'Personal ledger only'}
            {stats.jointMonthlyExpenseEq > 0 &&
              ` · Joint ${formatCurrency(stats.jointMonthlyExpenseEq, currency)}/mo`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1.5">Personal annualized cost</p>
          <p className="font-mono text-2xl font-semibold font-tabular text-slate-900">
            {formatCurrency(stats.personalAnnualExpenseEq, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            {stats.jointAnnualExpenseEq > 0
              ? `Joint accounts (separate): ${formatCurrency(stats.jointAnnualExpenseEq, currency)}/yr`
              : 'Includes quarterly, half-yearly & yearly bills'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-1.5">Approval status</p>
          <p className="font-mono text-2xl font-semibold font-tabular text-[#0D6E5C]">
            {stats.pendingCount > 0 ? `${stats.pendingCount} pending` : `${stats.activeCount} active`}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            {stats.pendingCount > 0
              ? `Waiting for approval · ${stats.activeCount} active`
              : stats.pausedCount > 0
                ? `${stats.pausedCount} paused`
                : 'All recurring rules up to date'}
          </p>
        </div>
      </div>

      {/* Frequency & Target Filter Tabs */}
      {rules.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/60 rounded-lg w-fit">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'daily', label: 'Daily' },
                { id: 'weekly', label: 'Weekly' },
                { id: 'monthly', label: 'Monthly' },
                { id: 'quarterly', label: 'Quarterly' },
                { id: 'half_yearly', label: 'Half-yearly' },
                { id: 'yearly', label: 'Yearly' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFreqFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  freqFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {stats.hasJointRules && (
            <div className="flex items-center gap-1 p-1 bg-slate-200/60 rounded-lg w-fit">
              {(
                [
                  { id: 'all', label: 'All ledgers' },
                  { id: 'personal', label: 'Personal' },
                  { id: 'joint', label: 'Joint' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTargetFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    targetFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Rules Table or Empty State */}
      {rules.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 sm:p-14 text-center max-w-2xl mx-auto">
          <div className="w-11 h-11 rounded-lg bg-[#ECF5F3] text-[#0D6E5C] flex items-center justify-center mx-auto mb-4">
            <Repeat className="w-5 h-5" />
          </div>
          <h2 className="font-display text-xl font-semibold text-slate-900 mb-2">
            No recurring expenses yet
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-7">
            Add bills like internet (539/month), rent, subscriptions, or insurance once and turn
            reminders on. Whenever one is due, PocketPool notifies you so you can approve to add it
            or deny to skip that cycle—daily, weekly, monthly, quarterly, half-yearly, or yearly.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add first recurring rule
          </button>
        </div>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredRules.length === 0 ? (
            <p className="py-12 px-6 text-center text-sm text-slate-500">
              No recurring rules match this frequency.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-5">Rule</th>
                    <th className="py-3 px-4 whitespace-nowrap">Frequency</th>
                    <th className="py-3 px-4 whitespace-nowrap">Next due</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Amount</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap">Reminders</th>
                    <th className="py-3 px-5 text-right w-44">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredRules.map((rule) => {
                    const isIncome = rule.type === 'income';
                    const isDueNow = rule.enabled && rule.nextDueDate <= today;
                    return (
                      <tr
                        key={rule.id}
                        className={`hover:bg-slate-50/60 transition-colors ${
                          rule.enabled ? '' : 'opacity-65'
                        }`}
                      >
                        <td className="py-3.5 px-5">
                          <p className="font-medium text-slate-900">{rule.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {rule.category}
                            <span aria-hidden="true"> · </span>
                            <span>
                              {rule.targetType === 'joint'
                                ? rule.targetAccountName || 'Joint Account'
                                : 'Personal ledger'}
                            </span>
                            {rule.lastPostedDate && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>Last posted {formatDisplayDate(rule.lastPostedDate)}</span>
                              </>
                            )}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">
                          <p>{recurringFrequencyLabel(rule.frequency)}</p>
                          <p className="text-xs text-slate-500">
                            {rule.frequency === 'daily'
                              ? 'Every day'
                              : rule.frequency === 'weekly'
                                ? `Every ${isoWeekdayName(rule.nextDueDate || rule.startDate) || 'week'}`
                                : `Day ${rule.billingDay}`}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <p
                            className={`text-xs font-mono ${
                              isDueNow ? 'text-[#0D6E5C] font-semibold' : 'text-slate-600'
                            }`}
                          >
                            {formatDisplayDate(rule.nextDueDate)}
                          </p>
                          {!rule.enabled ? (
                            <p className="text-xs text-slate-400">Paused</p>
                          ) : isDueNow ? (
                            <p className="text-xs font-medium text-[#0D6E5C]">Awaiting approval</p>
                          ) : null}
                        </td>
                        <td
                          className={`py-3.5 px-4 text-right font-mono font-tabular font-medium whitespace-nowrap ${
                            isIncome ? 'text-[#0D6E5C]' : 'text-slate-900'
                          }`}
                        >
                          {isIncome
                            ? `+${formatCurrency(rule.amount, currency)}`
                            : formatCurrency(rule.amount, currency)}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={rule.enabled}
                            aria-label={`Toggle auto-add for ${rule.title}`}
                            onClick={() => void onToggleRule(rule, !rule.enabled)}
                            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                              rule.enabled ? 'bg-[#0D6E5C]' : 'bg-slate-200'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                rule.enabled ? 'translate-x-4.5' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {isDueNow && onDenyRule ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busyRuleId === rule.id}
                                  onClick={() => void onPostNow(rule)}
                                  title="Approve and add entry"
                                  aria-label={`Approve ${rule.title}`}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-50 rounded cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={busyRuleId === rule.id}
                                  onClick={() => void onDenyRule(rule)}
                                  title="Deny and skip this cycle"
                                  aria-label={`Deny ${rule.title}`}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:text-red-700 hover:border-red-200 disabled:opacity-50 rounded cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  Deny
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={busyRuleId === rule.id}
                                onClick={() => void onPostNow(rule)}
                                title="Post one entry now"
                                aria-label={`Post ${rule.title} now`}
                                className="p-1.5 text-slate-400 hover:text-[#0D6E5C] hover:bg-[#ECF5F3] disabled:opacity-50 rounded cursor-pointer"
                              >
                                <Play className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditModal(rule)}
                              aria-label={`Edit ${rule.title}`}
                              className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteRule(rule)}
                              aria-label={`Delete ${rule.title}`}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Create / Edit Recurring Rule Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setModalOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="recurring-modal-title"
            className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[90vh] flex flex-col"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 id="recurring-modal-title" className="font-display text-base font-semibold text-slate-900">
                {editingRule ? 'Edit recurring rule' : 'New recurring rule'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => handleTypeSwitch('expense')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    type === 'expense'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Recurring expense
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeSwitch('income')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    type === 'income'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Recurring income
                </button>
              </div>

              {error && (
                <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <div>
                <label htmlFor="rec-title" className="block text-xs font-medium text-slate-700 mb-1">
                  Description
                </label>
                <input
                  id="rec-title"
                  type="text"
                  required
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={type === 'income' ? 'e.g., Monthly salary' : 'e.g., Internet bill'}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="rec-amount" className="block text-xs font-medium text-slate-700 mb-1">
                    Amount ({currency})
                  </label>
                  <input
                    id="rec-amount"
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    placeholder="539.00"
                    className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                  />
                </div>

                <div>
                  <CategorySelect
                    id="rec-cat"
                    label="Category"
                    value={category}
                    onChange={(next) => setCategory(next as ExpenseCategory | IncomeCategory)}
                    builtInOptions={categories}
                    kind={type}
                    customCategories={customCategories}
                    onAddCategory={onAddCategory}
                    onRenameCategory={onRenameCategory}
                    onDeleteCategory={onDeleteCategory}
                    compact
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">Repeat frequency</span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {RECURRING_FREQUENCIES.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFrequency(opt.value)}
                      className={`py-2 px-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                        frequency === opt.value
                          ? 'border-[#0D6E5C] bg-[#ECF5F3] text-[#0D6E5C]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div
                className={`grid gap-4 ${
                  frequency === 'daily' || frequency === 'weekly' ? 'grid-cols-1' : 'grid-cols-2'
                }`}
              >
                <div>
                  <label htmlFor="rec-date" className="block text-xs font-medium text-slate-700 mb-1">
                    {editingRule ? 'Next due date' : 'First due date'}
                  </label>
                  <input
                    id="rec-date"
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                  />
                  {frequency === 'weekly' && startDate && (
                    <p className="text-xs text-slate-500 mt-1">
                      Repeats every {isoWeekdayName(startDate) || 'week'}.
                    </p>
                  )}
                </div>

                {frequency !== 'daily' && frequency !== 'weekly' && (
                  <div>
                    <label htmlFor="rec-day" className="block text-xs font-medium text-slate-700 mb-1">
                      Billing day (1–31)
                    </label>
                    <input
                      id="rec-day"
                      type="number"
                      min="1"
                      max="31"
                      required
                      value={billingDayStr}
                      onChange={(e) => setBillingDayStr(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono font-tabular border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                    />
                  </div>
                )}
              </div>

              {jointAccounts.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="rec-target-type" className="block text-xs font-medium text-slate-700 mb-1">
                      Post to
                    </label>
                    <select
                      id="rec-target-type"
                      value={targetType}
                      onChange={(e) => setTargetType(e.target.value as RecurringTargetType)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                    >
                      <option value="personal">Personal ledger</option>
                      <option value="joint">Joint account</option>
                    </select>
                  </div>

                  {targetType === 'joint' && (
                    <div>
                      <label htmlFor="rec-account" className="block text-xs font-medium text-slate-700 mb-1">
                        Select joint account
                      </label>
                      <select
                        id="rec-account"
                        value={targetAccountId}
                        onChange={(e) => setTargetAccountId(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#0D6E5C]"
                      >
                        {jointAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <div>
                  <p className="text-sm font-medium text-slate-900">Notify for approval</p>
                  <p className="text-xs text-slate-500">
                    When the due date arrives, approve to add it or deny to skip that cycle
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => setEnabled(!enabled)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                    enabled ? 'bg-[#0D6E5C]' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {!editingRule && enabled && startDate <= today && (
                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={postDueNow}
                    onChange={(e) => setPostDueNow(e.target.checked)}
                    className="w-4 h-4 accent-[#0D6E5C] rounded"
                  />
                  <span>
                    Record the {formatDisplayDate(startDate)} entry right now and schedule next for{' '}
                    {formatDisplayDate(
                      advanceRecurringDate(startDate, frequency, Number(billingDayStr) || 1)
                    )}
                  </span>
                </label>
              )}

              <div>
                <label htmlFor="rec-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Notes (optional)
                </label>
                <textarea
                  id="rec-notes"
                  rows={2}
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Account number or provider note"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#0D6E5C] resize-none"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E5C] hover:bg-[#0A5748] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {saving ? 'Saving...' : editingRule ? 'Save changes' : 'Create rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
