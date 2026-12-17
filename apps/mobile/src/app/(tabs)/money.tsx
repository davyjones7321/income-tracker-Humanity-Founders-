import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import PaycheckRing3D from '@/components/three/PaycheckRing3D';
import {
  AmountField,
  Badge,
  Body,
  Button,
  Card,
  ContentWidth,
  Notice,
  Screen,
  SectionHeader,
  TextField,
  Title,
} from '@/components/ui';
import { api, ApiError } from '@/services/api';
import { formatDate, formatMoney, formatPercent, parseAmount } from '@/services/format';
import { EXPENSE_CATEGORIES, PAY_FREQUENCIES } from '@/services/types';
import type {
  BudgetCategory,
  Dashboard,
  ExpenseCategory,
  Income,
  PayFrequency,
  PeriodKey,
  Transaction,
  TransactionCategory,
  TransactionType,
} from '@/services/types';
import { colors, radius, shadows, spacing, typography } from '@/theme/tokens';

type SectionTab = 'budgets' | 'transactions' | 'incomes';

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: 'this_month', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
  { key: 'this_year', label: 'This year' },
  { key: 'all', label: 'All' },
];

const ESSENTIAL_CATEGORIES = new Set<ExpenseCategory>([
  'Housing',
  'Groceries',
  'Transportation',
  'Utilities',
  'Healthcare',
]);

const todayIso = () => new Date().toISOString().slice(0, 10);

export default function MoneyScreen() {
  const [tab, setTab] = useState<SectionTab>('budgets');
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [monthlyRecurring, setMonthlyRecurring] = useState(0);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Transaction filters
  const [period, setPeriod] = useState<PeriodKey>('this_month');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TransactionCategory>('all');

  // Income form state
  const [showIncomeForm, setShowIncomeForm] = useState(false);
  const [editingIncomeId, setEditingIncomeId] = useState<string | null>(null);
  const [incSource, setIncSource] = useState('');
  const [incAmount, setIncAmount] = useState('');
  const [incFreq, setIncFreq] = useState<PayFrequency>('Monthly');
  const [savingIncome, setSavingIncome] = useState(false);

  // Transaction form state
  const [showTxForm, setShowTxForm] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [txCategory, setTxCategory] = useState<TransactionCategory>('Groceries');
  const [txAmount, setTxAmount] = useState('');
  const [txDesc, setTxDesc] = useState('');
  const [txDate, setTxDate] = useState(todayIso());
  const [savingTx, setSavingTx] = useState(false);

  // Budget form state
  const [editingBudgetCat, setEditingBudgetCat] = useState<BudgetCategory | null>(null);
  const [budgetLimitInput, setBudgetLimitInput] = useState('');
  const [savingBudget, setSavingBudget] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashData, incData, txData] = await Promise.all([
        api.finance.dashboard('this_month'),
        api.finance.incomes.list(),
        api.finance.transactions.list({
          period,
          category: categoryFilter === 'all' ? undefined : categoryFilter,
          limit: 50,
        }),
      ]);
      setDashboard(dashData);
      setIncomes(incData.incomes);
      setMonthlyRecurring(incData.monthlyRecurring);
      setTransactions(txData.transactions);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not load your money data.');
    } finally {
      setLoading(false);
    }
  }, [period, categoryFilter]);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll]),
  );

  const allocation = useMemo(() => {
    if (!dashboard) return { essentials: 55, savings: 20, spending: 25 };
    let essentials = 0;
    let discretionary = 0;
    for (const cat of dashboard.categories) {
      const value = Math.max(cat.spent, cat.estimate);
      if (ESSENTIAL_CATEGORIES.has(cat.category)) essentials += value;
      else discretionary += value;
    }
    const savings = Math.max(0, dashboard.available);
    if (essentials + savings + discretionary <= 0) {
      return { essentials: 55, savings: 20, spending: 25 };
    }
    return { essentials, savings, spending: discretionary };
  }, [dashboard]);

  const resetIncomeForm = () => {
    setShowIncomeForm(false);
    setEditingIncomeId(null);
    setIncSource('');
    setIncAmount('');
    setIncFreq('Monthly');
  };

  const handleSaveIncome = async () => {
    const amount = parseAmount(incAmount);
    if (!incSource.trim() || amount <= 0) {
      setError('Enter an income source and an amount greater than 0.');
      return;
    }
    setSavingIncome(true);
    setError(null);
    try {
      if (editingIncomeId) {
        await api.finance.incomes.update(editingIncomeId, {
          source: incSource.trim(),
          amount,
          frequency: incFreq,
        });
        setBanner('Income updated.');
      } else {
        await api.finance.incomes.create({
          source: incSource.trim(),
          amount,
          frequency: incFreq,
          isEstimate: false,
        });
        setBanner('Income added.');
      }
      resetIncomeForm();
      await loadAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Failed to save income.');
    } finally {
      setSavingIncome(false);
    }
  };

  const handleDeleteIncome = async (id: string) => {
    setError(null);
    try {
      await api.finance.incomes.remove(id);
      setBanner('Income removed.');
      await loadAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Failed to delete income.');
    }
  };

  const resetTxForm = () => {
    setShowTxForm(false);
    setEditingTxId(null);
    setTxType('expense');
    setTxCategory('Groceries');
    setTxAmount('');
    setTxDesc('');
    setTxDate(todayIso());
  };

  const handleSaveTx = async () => {
    const amount = parseAmount(txAmount);
    if (!txDesc.trim() || amount <= 0) {
      setError('Enter a description and an amount greater than 0.');
      return;
    }
    setSavingTx(true);
    setError(null);
    try {
      const payload = {
        type: txType,
        category: txType === 'income' ? ('Income' as const) : txCategory,
        amount,
        description: txDesc.trim(),
        date: txDate || todayIso(),
      };
      if (editingTxId) {
        await api.finance.transactions.update(editingTxId, payload);
        setBanner('Transaction updated.');
      } else {
        await api.finance.transactions.create(payload);
        setBanner('Transaction recorded.');
      }
      resetTxForm();
      await loadAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Failed to save transaction.');
    } finally {
      setSavingTx(false);
    }
  };

  const handleDeleteTx = async (id: string) => {
    setError(null);
    try {
      await api.finance.transactions.remove(id);
      setBanner('Transaction deleted.');
      await loadAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Failed to delete transaction.');
    }
  };

  const handleSaveBudget = async () => {
    if (!editingBudgetCat) return;
    const limitAmount = parseAmount(budgetLimitInput);
    if (limitAmount <= 0) {
      setError('Budget limit must be greater than 0.');
      return;
    }
    setSavingBudget(true);
    setError(null);
    try {
      await api.finance.budgets.upsert(editingBudgetCat, limitAmount);
      setBanner(`Updated ${editingBudgetCat === 'overall' ? 'overall monthly' : editingBudgetCat} budget.`);
      setEditingBudgetCat(null);
      setBudgetLimitInput('');
      await loadAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Failed to update budget.');
    } finally {
      setSavingBudget(false);
    }
  };

  const totalAlloc = Math.max(1, allocation.essentials + allocation.savings + allocation.spending);

  return (
    <Screen contentStyle={styles.content}>
      <ContentWidth>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>Money</Text>
            <Title variant="hero">Income, spending, budgets</Title>
          </View>
          <Badge label="LIVE · SYNCED" tone="positive" icon="pulse-outline" />
        </View>

        {banner ? (
          <Notice
            tone="positive"
            message={banner}
            style={styles.notice}
            action={<Button label="Dismiss" size="sm" variant="ghost" fullWidth={false} onPress={() => setBanner(null)} />}
          />
        ) : null}

        {error ? (
          <Notice
            tone="alert"
            message={error}
            style={styles.notice}
            action={<Button label="Retry" size="sm" variant="ghost" fullWidth={false} onPress={() => void loadAll()} />}
          />
        ) : null}

        <Card style={styles.stage}>
          <PaycheckRing3D
            essentials={allocation.essentials}
            savings={allocation.savings}
            spending={allocation.spending}
            size={210}
          />
          <View style={styles.legend}>
            {[
              { label: 'Essentials', val: allocation.essentials, color: colors.teal },
              { label: 'Available / Savings', val: allocation.savings, color: colors.lavender },
              { label: 'Discretionary', val: allocation.spending, color: colors.amber },
            ].map((item) => (
              <View key={item.label} style={styles.legendRow}>
                <View style={[styles.legendDot, { backgroundColor: item.color }]} />
                <Text style={styles.legendLabel}>{item.label}</Text>
                <Text style={styles.legendValue}>
                  {formatMoney(item.val)} ({Math.round((item.val / totalAlloc) * 100)}%)
                </Text>
              </View>
            ))}
          </View>
        </Card>

        <View style={styles.segmentBar}>
          {(
            [
              { id: 'budgets', label: 'Budgets' },
              { id: 'transactions', label: `Transactions (${transactions.length})` },
              { id: 'incomes', label: `Income (${incomes.length})` },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setTab(item.id)}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {loading && !dashboard ? (
          <Card style={styles.loadingCard}>
            <ActivityIndicator color={colors.teal} />
            <Body muted>Loading your finances…</Body>
          </Card>
        ) : tab === 'budgets' && dashboard ? (
          <View style={styles.sectionStack}>
            <SectionHeader
              title="Overall monthly budget"
              subtitle={
                dashboard.budget.limit > 0
                  ? `${formatMoney(dashboard.budget.spent)} spent of ${formatMoney(dashboard.budget.limit)}`
                  : 'Set a monthly cap to track pace'
              }
              action={
                <Button
                  label={dashboard.budget.limit > 0 ? 'Edit' : 'Set limit'}
                  size="sm"
                  variant="secondary"
                  fullWidth={false}
                  onPress={() => {
                    setEditingBudgetCat('overall');
                    setBudgetLimitInput(dashboard.budget.limit > 0 ? String(dashboard.budget.limit) : '3500');
                  }}
                />
              }
            />

            {editingBudgetCat ? (
              <Card tone="info" style={styles.formCard}>
                <Text style={typography.heading}>
                  {editingBudgetCat === 'overall' ? 'Overall monthly budget' : `${editingBudgetCat} budget`}
                </Text>
                <AmountField
                  label="Monthly limit"
                  value={budgetLimitInput}
                  onChangeText={setBudgetLimitInput}
                  placeholder="1000"
                />
                <View style={styles.formActions}>
                  <Button
                    label="Cancel"
                    variant="secondary"
                    size="sm"
                    fullWidth={false}
                    onPress={() => {
                      setEditingBudgetCat(null);
                      setBudgetLimitInput('');
                    }}
                  />
                  <Button
                    label="Save limit"
                    size="sm"
                    fullWidth={false}
                    loading={savingBudget}
                    onPress={() => void handleSaveBudget()}
                  />
                </View>
              </Card>
            ) : null}

            <Card>
              <View style={styles.budgetTopRow}>
                <Text style={styles.budgetBig}>{formatMoney(dashboard.budget.spent)}</Text>
                <Badge
                  label={
                    dashboard.budget.limit > 0
                      ? `${formatMoney(dashboard.budget.remaining)} left`
                      : 'No cap set'
                  }
                  tone={dashboard.budget.status === 'over_budget' ? 'alert' : dashboard.budget.status === 'near_limit' ? 'warning' : 'positive'}
                />
              </View>
              <View style={styles.track}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${Math.min(100, Math.max(0, dashboard.budget.percent))}%`,
                      backgroundColor:
                        dashboard.budget.status === 'over_budget'
                          ? colors.coral
                          : dashboard.budget.status === 'near_limit'
                            ? colors.amber
                            : colors.teal,
                    },
                  ]}
                />
              </View>
              <Text style={styles.caption}>
                {dashboard.budget.limit > 0
                  ? `${formatPercent(dashboard.budget.percent)} of ${formatMoney(dashboard.budget.limit)} used`
                  : 'Tap Set limit above to track monthly spending'}
              </Text>
            </Card>

            <SectionHeader title="Category budgets" subtitle="Tap any category to set or adjust its cap" />
            {dashboard.categories.map((cat) => {
              const pct = cat.limit > 0 ? Math.min(100, Math.round((cat.spent / cat.limit) * 100)) : 0;
              return (
                <Card key={cat.category} style={styles.catCard}>
                  <View style={styles.catHeader}>
                    <View>
                      <Text style={styles.catTitle}>{cat.category}</Text>
                      <Text style={styles.caption}>
                        {formatMoney(cat.spent)} spent
                        {cat.limit > 0 ? ` · ${formatMoney(cat.remaining)} left of ${formatMoney(cat.limit)}` : ' · No cap'}
                      </Text>
                    </View>
                    <Button
                      label={cat.limit > 0 ? 'Edit' : 'Set cap'}
                      size="sm"
                      variant="ghost"
                      fullWidth={false}
                      onPress={() => {
                        setEditingBudgetCat(cat.category);
                        setBudgetLimitInput(cat.limit > 0 ? String(cat.limit) : String(Math.max(100, Math.round(cat.spent || 200))));
                      }}
                    />
                  </View>
                  {cat.limit > 0 ? (
                    <View style={styles.track}>
                      <View
                        style={[
                          styles.fill,
                          {
                            width: `${pct}%`,
                            backgroundColor:
                              cat.status === 'over_budget'
                                ? colors.coral
                                : cat.status === 'near_limit'
                                  ? colors.amber
                                  : colors.teal,
                          },
                        ]}
                      />
                    </View>
                  ) : null}
                </Card>
              );
            })}
          </View>
        ) : tab === 'transactions' ? (
          <View style={styles.sectionStack}>
            <SectionHeader
              title="Transactions"
              subtitle="Recorded manually or extracted from statements"
              action={
                <Button
                  label={showTxForm ? 'Close' : 'Add'}
                  size="sm"
                  icon={showTxForm ? 'close' : 'add'}
                  fullWidth={false}
                  onPress={() => {
                    if (showTxForm) resetTxForm();
                    else setShowTxForm(true);
                  }}
                />
              }
            />

            {showTxForm ? (
              <Card tone="info" style={styles.formCard}>
                <Text style={typography.heading}>{editingTxId ? 'Edit transaction' : 'Add transaction'}</Text>
                <View style={styles.chipRow}>
                  {(['expense', 'income'] as const).map((t) => (
                    <Pressable
                      key={t}
                      onPress={() => {
                        setTxType(t);
                        if (t === 'income') setTxCategory('Income');
                        else if (txCategory === 'Income') setTxCategory('Groceries');
                      }}
                      style={[styles.chip, txType === t && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, txType === t && styles.chipTextActive]}>
                        {t === 'expense' ? 'Expense' : 'Income'}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {txType === 'expense' ? (
                  <View style={styles.chipRow}>
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <Pressable
                        key={cat}
                        onPress={() => setTxCategory(cat)}
                        style={[styles.chip, txCategory === cat && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, txCategory === cat && styles.chipTextActive]}>{cat}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}

                <AmountField label="Amount" value={txAmount} onChangeText={setTxAmount} placeholder="42.50" />
                <TextField label="Description" value={txDesc} onChangeText={setTxDesc} placeholder="Trader Joe's" />
                <TextField label="Date (YYYY-MM-DD)" value={txDate} onChangeText={setTxDate} placeholder="2026-12-16" />

                <View style={styles.formActions}>
                  <Button label="Cancel" variant="secondary" size="sm" fullWidth={false} onPress={resetTxForm} />
                  <Button
                    label={editingTxId ? 'Update' : 'Save'}
                    size="sm"
                    fullWidth={false}
                    loading={savingTx}
                    onPress={() => void handleSaveTx()}
                  />
                </View>
              </Card>
            ) : null}

            <View style={styles.chipRow}>
              {PERIODS.map((p) => (
                <Pressable
                  key={p.key}
                  onPress={() => setPeriod(p.key)}
                  style={[styles.chip, period === p.key && styles.chipActive]}
                >
                  <Text style={[styles.chipText, period === p.key && styles.chipTextActive]}>{p.label}</Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.chipRow}>
              {(['all', ...EXPENSE_CATEGORIES, 'Income'] as const).map((cat) => (
                <Pressable
                  key={cat}
                  onPress={() => setCategoryFilter(cat)}
                  style={[styles.chip, categoryFilter === cat && styles.chipActive]}
                >
                  <Text style={[styles.chipText, categoryFilter === cat && styles.chipTextActive]}>
                    {cat === 'all' ? 'All categories' : cat}
                  </Text>
                </Pressable>
              ))}
            </View>

            {transactions.length === 0 ? (
              <Card>
                <Body muted>No transactions match this period and category yet.</Body>
              </Card>
            ) : (
              transactions.map((tx) => (
                <Card key={tx.id} style={styles.rowCard}>
                  <View style={styles.rowMain}>
                    <View style={styles.rowText}>
                      <Text style={styles.rowTitle}>{tx.description}</Text>
                      <View style={styles.rowMeta}>
                        <Text style={styles.caption}>
                          {tx.category} · {formatDate(tx.date)}
                        </Text>
                        <Badge
                          label={tx.source === 'statement' ? 'ACTUAL · STATEMENT' : 'RECORDED'}
                          tone={tx.source === 'statement' ? 'positive' : 'neutral'}
                        />
                      </View>
                    </View>
                    <Text style={[styles.rowAmount, tx.type === 'income' ? styles.incomeText : styles.expenseText]}>
                      {tx.type === 'income' ? '+' : '-'}
                      {formatMoney(tx.amount)}
                    </Text>
                  </View>
                  <View style={styles.rowActions}>
                    <Button
                      label="Edit"
                      size="sm"
                      variant="ghost"
                      fullWidth={false}
                      onPress={() => {
                        setEditingTxId(tx.id);
                        setTxType(tx.type);
                        setTxCategory(tx.category);
                        setTxAmount(String(tx.amount));
                        setTxDesc(tx.description);
                        setTxDate(tx.date);
                        setShowTxForm(true);
                      }}
                    />
                    <Button
                      label="Delete"
                      size="sm"
                      variant="danger"
                      fullWidth={false}
                      onPress={() => void handleDeleteTx(tx.id)}
                    />
                  </View>
                </Card>
              ))
            )}
          </View>
        ) : (
          <View style={styles.sectionStack}>
            <SectionHeader
              title="Recurring income"
              subtitle={`Normalized monthly: ${formatMoney(monthlyRecurring)}`}
              action={
                <Button
                  label={showIncomeForm ? 'Close' : 'Add'}
                  size="sm"
                  icon={showIncomeForm ? 'close' : 'add'}
                  fullWidth={false}
                  onPress={() => {
                    if (showIncomeForm) resetIncomeForm();
                    else setShowIncomeForm(true);
                  }}
                />
              }
            />

            {showIncomeForm ? (
              <Card tone="info" style={styles.formCard}>
                <Text style={typography.heading}>{editingIncomeId ? 'Edit income' : 'Add income source'}</Text>
                <TextField label="Source" value={incSource} onChangeText={setIncSource} placeholder="Primary paycheck" />
                <AmountField label="Amount per pay" value={incAmount} onChangeText={setIncAmount} placeholder="3425" />
                <View style={styles.chipRow}>
                  {PAY_FREQUENCIES.map((freq) => (
                    <Pressable
                      key={freq}
                      onPress={() => setIncFreq(freq)}
                      style={[styles.chip, incFreq === freq && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, incFreq === freq && styles.chipTextActive]}>{freq}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.formActions}>
                  <Button label="Cancel" variant="secondary" size="sm" fullWidth={false} onPress={resetIncomeForm} />
                  <Button
                    label={editingIncomeId ? 'Update' : 'Save'}
                    size="sm"
                    fullWidth={false}
                    loading={savingIncome}
                    onPress={() => void handleSaveIncome()}
                  />
                </View>
              </Card>
            ) : null}

            {incomes.length === 0 ? (
              <Card>
                <Body muted>No recurring income sources recorded yet.</Body>
              </Card>
            ) : (
              incomes.map((inc) => (
                <Card key={inc.id} style={styles.rowCard}>
                  <View style={styles.rowMain}>
                    <View style={styles.rowText}>
                      <Text style={styles.rowTitle}>{inc.source}</Text>
                      <View style={styles.rowMeta}>
                        <Text style={styles.caption}>
                          {formatMoney(inc.amount)} · {inc.frequency}
                        </Text>
                        <Badge
                          label={inc.isEstimate ? 'ESTIMATE' : 'RECORDED'}
                          tone={inc.isEstimate ? 'warning' : 'positive'}
                        />
                      </View>
                    </View>
                    <Text style={[styles.rowAmount, styles.incomeText]}>{formatMoney(inc.monthlyAmount)}/mo</Text>
                  </View>
                  <View style={styles.rowActions}>
                    <Button
                      label="Edit"
                      size="sm"
                      variant="ghost"
                      fullWidth={false}
                      onPress={() => {
                        setEditingIncomeId(inc.id);
                        setIncSource(inc.source);
                        setIncAmount(String(inc.amount));
                        setIncFreq(inc.frequency);
                        setShowIncomeForm(true);
                      }}
                    />
                    <Button
                      label="Delete"
                      size="sm"
                      variant="danger"
                      fullWidth={false}
                      onPress={() => void handleDeleteIncome(inc.id)}
                    />
                  </View>
                </Card>
              ))
            )}
          </View>
        )}
      </ContentWidth>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxxl },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  eyebrow: { ...typography.label, color: colors.tealDeep, marginBottom: 4 },
  notice: { marginBottom: spacing.md },
  stage: {
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
    ...shadows.card,
  },
  legend: { width: '100%', gap: spacing.xs, marginTop: spacing.xs },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendLabel: { ...typography.body, flex: 1, fontSize: 13 },
  legendValue: { ...typography.body, fontWeight: '700', fontSize: 13 },
  segmentBar: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    padding: 4,
    gap: 4,
    marginBottom: spacing.md,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  segmentBtnActive: { backgroundColor: colors.surface, ...shadows.card },
  segmentText: { fontSize: 13, fontWeight: '600', color: colors.inkMuted },
  segmentTextActive: { color: colors.ink, fontWeight: '700' },
  loadingCard: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  sectionStack: { gap: spacing.md },
  formCard: { gap: spacing.sm },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.xs },
  budgetTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
  budgetBig: { ...typography.title, fontSize: 24 },
  track: {
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
    marginBottom: spacing.xs,
  },
  fill: { height: '100%', borderRadius: radius.pill },
  caption: { ...typography.caption, color: colors.inkMuted },
  catCard: { gap: spacing.xs },
  catHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  catTitle: { ...typography.heading, fontSize: 15 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.tealTint, borderColor: colors.teal },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.inkMuted },
  chipTextActive: { color: colors.tealDeep, fontWeight: '700' },
  rowCard: { gap: spacing.xs },
  rowMain: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  rowText: { flex: 1, gap: 4 },
  rowTitle: { ...typography.heading, fontSize: 15 },
  rowMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  rowAmount: { ...typography.heading, fontSize: 16 },
  incomeText: { color: colors.tealDeep },
  expenseText: { color: colors.ink },
  rowActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.xs },
});
