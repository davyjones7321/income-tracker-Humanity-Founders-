import { all, get } from '../db/database.js';
import { EXPENSE_CATEGORIES, monthlyFrom } from '../utils/constants.js';
import { parseJson, toGoalDTO, toTransactionDTO } from '../utils/dto.js';
import { formatUSD, sumCents, toDollars } from '../utils/money.js';
import { monthsUntil, periodRange } from '../utils/period.js';

const monthShare = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);

const sourceMatches = (source, description) => {
  const words = String(source)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 4);
  const haystack = String(description).toLowerCase();
  return words.some((word) => haystack.includes(word));
};

const amountMatches = (expectedCents, actualCents) =>
  Math.abs(expectedCents - actualCents) <= Math.max(500, Math.round(expectedCents * 0.1));

const unmatchedRecurringIncome = (incomes, incomeTransactions) => {
  const matched = new Set();
  const pending = [];
  for (const income of incomes) {
    const monthlyCents = monthlyFrom(income.amount, income.frequency);
    const received = incomeTransactions.find(
      (row) =>
        !matched.has(row.id) &&
        (sourceMatches(income.source, row.description) || amountMatches(monthlyCents, row.amount)),
    );
    if (received) matched.add(received.id);
    else pending.push({ ...income, monthlyCents });
  }
  return pending;
};

export function budgetStatus(spentCents, limitCents) {
  if (!limitCents) return 'no_budget';
  if (spentCents > limitCents) return 'over_budget';
  if (spentCents >= limitCents * 0.8) return 'near_limit';
  return 'on_track';
}

export function buildSnapshot(userId, periodKey = 'this_month') {
  const period = periodRange(periodKey);
  const user = get('SELECT name FROM users WHERE id = ?', [userId]) ?? { name: 'there' };
  const profile = get('SELECT * FROM financial_profiles WHERE user_id = ?', [userId]) ?? {};
  const incomes = all('SELECT * FROM incomes WHERE user_id = ? ORDER BY created_at', [userId]);
  const transactions = all(
    'SELECT * FROM transactions WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY date DESC, created_at DESC',
    [userId, period.start, period.end],
  );
  const budgets = all('SELECT * FROM budgets WHERE user_id = ?', [userId]);
  const goals = all('SELECT * FROM savings_goals WHERE user_id = ? ORDER BY target_amount DESC', [userId]);

  const expenses = transactions.filter((row) => row.type === 'expense');
  const incomeTransactions = transactions.filter((row) => row.type === 'income');

  const pendingIncome = unmatchedRecurringIncome(
    [...incomes].sort((a, b) => b.amount - a.amount),
    incomeTransactions,
  );
  const actualIncomeCents = sumCents(incomeTransactions);
  const estimatedIncomeCents = pendingIncome.length
    ? sumCents(pendingIncome, 'monthlyCents')
    : incomes.length || incomeTransactions.length
      ? 0
      : Number(profile.monthly_income ?? 0);
  const incomeCents = actualIncomeCents + estimatedIncomeCents;

  const expenseEstimates = parseJson(profile.expense_estimates_json, {});
  const actualExpenseCents = sumCents(expenses);
  let estimatedExpenseCents = 0;

  const savingsCents = Number(profile.current_savings ?? 0);
  const debtCents = Number(profile.existing_debt ?? 0);
  const debtMonthlyCents = Number(profile.monthly_debt_repayment ?? 0);

  const limits = new Map(budgets.map((row) => [row.category, row.limit_amount]));
  const spending = new Map();
  for (const row of expenses) {
    const entry = spending.get(row.category) ?? { spentCents: 0, statementCents: 0, recordedCents: 0, count: 0 };
    entry.spentCents += row.amount;
    if (row.source === 'statement') entry.statementCents += row.amount;
    else entry.recordedCents += row.amount;
    entry.count += 1;
    spending.set(row.category, entry);
  }

  const categories = EXPENSE_CATEGORIES.map((category) => {
    const entry = spending.get(category) ?? { spentCents: 0, statementCents: 0, recordedCents: 0, count: 0 };
    const limitCents = limits.get(category) ?? 0;
    const estimateCents = entry.count > 0 ? 0 : Number(expenseEstimates[category] ?? 0);
    estimatedExpenseCents += estimateCents;
    return {
      category,
      ...entry,
      estimateCents,
      limitCents,
      remainingCents: limitCents - entry.spentCents,
      percent: monthShare(entry.spentCents, limitCents),
      status: budgetStatus(entry.spentCents, limitCents),
    };
  }).filter((row) => row.spentCents > 0 || row.limitCents > 0 || row.estimateCents > 0);

  const expenseCents = actualExpenseCents + estimatedExpenseCents;
  const expenseBasis =
    actualExpenseCents === 0 ? 'estimate' : estimatedExpenseCents > 0 ? 'mixed' : 'actual';
  const availableCents = incomeCents - expenseCents - debtMonthlyCents;

  const overallLimitCents = limits.get('overall') ?? 0;
  const subscriptions = expenses.filter((row) => row.category === 'Subscriptions');

  const snapshot = {
    period,
    userName: user.name,
    incomes,
    transactions,
    expenses,
    goals,
    income: { actualCents: actualIncomeCents, estimateCents: estimatedIncomeCents, totalCents: incomeCents },
    expense: {
      actualCents: actualExpenseCents,
      estimateCents: estimatedExpenseCents,
      totalCents: expenseCents,
      basis: expenseBasis,
    },
    availableCents,
    savingsCents,
    debtCents,
    debtMonthlyCents,
    budget: {
      limitCents: overallLimitCents,
      spentCents: expenseCents,
      remainingCents: overallLimitCents - expenseCents,
      percent: monthShare(expenseCents, overallLimitCents),
      status: budgetStatus(expenseCents, overallLimitCents),
    },
    categories,
    subscriptions: {
      totalCents: sumCents(subscriptions),
      count: subscriptions.length,
      items: subscriptions.map((row) => ({ description: row.description, amount: toDollars(row.amount) })),
    },
  };

  snapshot.insights = generateInsights(snapshot);
  return snapshot;
}

function generateInsights(snapshot) {
  const {
    income,
    expense,
    availableCents,
    categories,
    subscriptions,
    goals,
    transactions,
    debtMonthlyCents,
  } = snapshot;

  if (income.totalCents === 0 && expense.totalCents === 0) {
    return [
      {
        id: 'empty',
        tone: 'info',
        title: 'Add your first numbers',
        body: 'Record an income or upload a statement so Nemo can start tracking your month.',
        route: '/money',
      },
    ];
  }

  const cards = [];
  const overBudget = categories.filter((row) => row.status === 'over_budget');
  const nearLimit = categories.filter((row) => row.status === 'near_limit');
  const top = [...categories].filter((row) => row.spentCents > 0).sort((a, b) => b.spentCents - a.spentCents)[0];
  const estimatedNote =
    expense.estimateCents > 0 ? ` It includes ${formatUSD(expense.estimateCents)} you estimated for categories with no transactions yet.` : '';

  if (availableCents < 0) {
    cards.push({
      id: 'shortfall',
      tone: 'alert',
      title: `You are ${formatUSD(Math.abs(availableCents))} short this month`,
      body: `${formatUSD(expense.totalCents)} of spending plus ${formatUSD(debtMonthlyCents)} of debt payments is more than your ${formatUSD(income.totalCents)} income.${estimatedNote}`,
      route: '/money',
    });
  } else {
    cards.push({
      id: 'surplus',
      tone: 'positive',
      title: `${formatUSD(availableCents)} is still available this month`,
      body: `After ${formatUSD(expense.totalCents)} of spending and ${formatUSD(debtMonthlyCents)} of debt payments, you have income left.${estimatedNote} Moving 20% (${formatUSD(Math.round(availableCents * 0.2))}) to a goal keeps momentum.`,
      route: '/goals',
    });
  }

  if (overBudget.length) {
    const first = overBudget[0];
    cards.push({
      id: 'over-budget',
      tone: 'alert',
      title: `${first.category} is over budget`,
      body: `${formatUSD(first.spentCents)} spent against a ${formatUSD(first.limitCents)} limit, ${formatUSD(first.spentCents - first.limitCents)} over.`,
      route: '/money?tab=budget',
    });
  } else if (nearLimit.length) {
    cards.push({
      id: 'near-limit',
      tone: 'warning',
      title: `${nearLimit.map((row) => row.category).join(' and ')} near the limit`,
      body: `${nearLimit.map((row) => `${row.category} is at ${row.percent}%`).join(', ')}. Pause there and the rest of the month stays calm.`,
      route: '/money?tab=budget',
    });
  }

  if (top) {
    cards.push({
      id: 'top-category',
      tone: 'info',
      title: `${top.category} is your biggest expense`,
      body: `${formatUSD(top.spentCents)} so far, ${monthShare(top.spentCents, expense.totalCents)}% of everything you have spent.`,
      route: '/money',
    });
  }

  if (subscriptions.count > 0) {
    cards.push({
      id: 'subscriptions',
      tone: 'info',
      title: `Subscriptions cost ${formatUSD(snapshot.subscriptions.totalCents)} a month`,
      body: `${subscriptions.count} recurring charges. That is ${formatUSD(snapshot.subscriptions.totalCents * 12)} a year if nothing changes.`,
      route: '/money',
    });
  }

  const nearestGoal = [...goals]
    .map((row) => ({ row, months: monthsUntil(row.deadline) }))
    .filter((entry) => entry.row.target_amount > entry.row.current_amount)
    .sort((a, b) => (a.months ?? 99) - (b.months ?? 99))[0];
  if (nearestGoal) {
    const remaining = nearestGoal.row.target_amount - nearestGoal.row.current_amount;
    const monthlyNeed = nearestGoal.months > 0 ? Math.ceil(remaining / nearestGoal.months) : remaining;
    cards.push({
      id: 'goal-pace',
      tone: 'info',
      title: `${nearestGoal.row.title} needs ${formatUSD(monthlyNeed)} a month`,
      body: `${formatUSD(nearestGoal.row.current_amount)} of ${formatUSD(nearestGoal.row.target_amount)} saved${
        nearestGoal.months > 0 ? ` with ${nearestGoal.months} months to go` : ''
      }.`,
      route: '/goals',
    });
  }

  const statementCount = transactions.filter((row) => row.source === 'statement').length;
  if (transactions.length > 0) {
    cards.push({
      id: 'provenance',
      tone: 'info',
      title: `${statementCount} of ${transactions.length} entries are statement-backed`,
      body: `${transactions.length - statementCount} were recorded by hand, so treat those as recorded rather than verified.`,
      route: '/goals',
    });
  }

  return cards.slice(0, 6);
}

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
};

const provenanceBadge = (rows) => {
  const sources = new Set(rows.map((row) => row.source));
  if (!sources.size) return 'ESTIMATE · ENTERED BY YOU';
  if (sources.size === 1) return sources.has('statement') ? 'ACTUAL · STATEMENT' : 'RECORDED';
  return 'MIXED · SEE BREAKDOWN';
};

export function toDashboard(snapshot) {
  const firstName = snapshot.userName.split(' ')[0];
  const incomeRows = snapshot.transactions.filter((row) => row.type === 'income');
  const expenseRows = snapshot.transactions.filter((row) => row.type === 'expense');
  return {
    period: snapshot.period,
    greeting: `${greeting()}, ${firstName}`,
    badges: {
      income: provenanceBadge(incomeRows),
      expenses: expenseRows.length ? provenanceBadge(expenseRows) : 'ESTIMATE · ENTERED BY YOU',
    },
    income: {
      actual: toDollars(snapshot.income.actualCents),
      estimate: toDollars(snapshot.income.estimateCents),
      total: toDollars(snapshot.income.totalCents),
    },
    expenses: {
      actual: toDollars(snapshot.expense.actualCents),
      estimate: toDollars(snapshot.expense.estimateCents),
      total: toDollars(snapshot.expense.totalCents),
      basis: snapshot.expense.basis,
    },
    available: toDollars(snapshot.availableCents),
    savings: toDollars(snapshot.savingsCents),
    debt: {
      outstanding: toDollars(snapshot.debtCents),
      monthlyRepayment: toDollars(snapshot.debtMonthlyCents),
      shareOfIncome: monthShare(snapshot.debtMonthlyCents, snapshot.income.totalCents),
    },
    budget: {
      limit: toDollars(snapshot.budget.limitCents),
      spent: toDollars(snapshot.budget.spentCents),
      remaining: toDollars(snapshot.budget.remainingCents),
      percent: snapshot.budget.percent,
      status: snapshot.budget.status,
    },
    categories: snapshot.categories.map((row) => ({
      category: row.category,
      spent: toDollars(row.spentCents),
      statementSpent: toDollars(row.statementCents),
      recordedSpent: toDollars(row.recordedCents),
      estimate: toDollars(row.estimateCents),
      limit: toDollars(row.limitCents),
      remaining: toDollars(row.remainingCents),
      percent: row.percent,
      status: row.status,
      transactions: row.count,
    })),
    subscriptions: {
      total: toDollars(snapshot.subscriptions.totalCents),
      count: snapshot.subscriptions.count,
      items: snapshot.subscriptions.items,
    },
    goals: snapshot.goals.map(toGoalDTO),
    insights: snapshot.insights,
    recentTransactions: snapshot.transactions.slice(0, 8).map(toTransactionDTO),
  };
}
