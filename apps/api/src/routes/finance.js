import { Router } from 'express';
import { all, get, now, run, tx, uid } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { ApiError } from '../middleware/errors.js';
import { toBudgetDTO, toGoalDTO, toIncomeDTO, toTransactionDTO } from '../utils/dto.js';
import { toDollars } from '../utils/money.js';
import { MONTHLY_PERIODS, PERIODS, periodRange, today } from '../utils/period.js';
import { cents, dateValue, flag, oneOf, text } from '../utils/validate.js';
import { ALL_CATEGORIES, EXPENSE_CATEGORIES, INCOME_CATEGORY, PAY_FREQUENCIES } from '../utils/constants.js';
import { buildSnapshot, toDashboard } from '../services/financeEngine.js';
import { syncSpendingAlerts } from '../services/notifications.js';

const router = Router();
router.use(requireAuth);

const OWNED_TABLES = new Set(['incomes', 'transactions', 'savings_goals', 'statements', 'chat_threads']);

const owned = (table, id, userId) => {
  if (!OWNED_TABLES.has(table)) throw new Error(`Unsupported table: ${table}`);
  const row = get(`SELECT * FROM ${table} WHERE id = ? AND user_id = ?`, [id, userId]);
  if (!row) throw new ApiError(404, 'Not found', 'not_found');
  return row;
};

const assertCategoryMatchesType = (type, category) => {
  if ((type === 'income') !== (category === INCOME_CATEGORY)) {
    throw new ApiError(400, 'Income rows use the Income category and expenses use an expense category', 'category_mismatch');
  }
};

router.get('/dashboard', (req, res) => {
  const period = oneOf(req.query.period ?? 'this_month', MONTHLY_PERIODS, 'Period');
  res.json(toDashboard(buildSnapshot(req.userId, period)));
});

router.get('/incomes', (req, res) => {
  const incomes = all('SELECT * FROM incomes WHERE user_id = ? ORDER BY created_at', [req.userId]).map(
    toIncomeDTO,
  );
  res.json({
    incomes,
    monthlyRecurring: incomes.reduce((total, row) => total + row.monthlyAmount, 0),
    monthlyEstimate: incomes.reduce((total, row) => total + (row.isEstimate ? row.monthlyAmount : 0), 0),
  });
});

router.post('/incomes', (req, res) => {
  const row = {
    id: uid(),
    user_id: req.userId,
    source: text(req.body?.source, 'Source', { max: 80 }),
    amount: cents(req.body?.amount, 'Amount', { allowZero: false }),
    frequency: oneOf(req.body?.frequency ?? 'Monthly', PAY_FREQUENCIES, 'Frequency'),
    is_estimate: flag(req.body?.isEstimate ?? true),
    created_at: now(),
  };
  run(
    'INSERT INTO incomes (id, user_id, source, amount, frequency, is_estimate, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [row.id, row.user_id, row.source, row.amount, row.frequency, row.is_estimate, row.created_at],
  );
  res.status(201).json({ income: toIncomeDTO(row) });
});

router.patch('/incomes/:id', (req, res) => {
  const existing = owned('incomes', req.params.id, req.userId);
  run('UPDATE incomes SET source = ?, amount = ?, frequency = ?, is_estimate = ? WHERE id = ? AND user_id = ?', [
    req.body?.source === undefined ? existing.source : text(req.body.source, 'Source', { max: 80 }),
    req.body?.amount === undefined
      ? existing.amount
      : cents(req.body.amount, 'Amount', { allowZero: false }),
    req.body?.frequency === undefined
      ? existing.frequency
      : oneOf(req.body.frequency, PAY_FREQUENCIES, 'Frequency'),
    req.body?.isEstimate === undefined ? existing.is_estimate : flag(req.body.isEstimate),
    existing.id,
    req.userId,
  ]);
  res.json({ income: toIncomeDTO(owned('incomes', existing.id, req.userId)) });
});

router.delete('/incomes/:id', (req, res) => {
  const existing = owned('incomes', req.params.id, req.userId);
  run('DELETE FROM incomes WHERE id = ? AND user_id = ?', [existing.id, req.userId]);
  res.json({ deleted: true, id: existing.id });
});

const transactionFilters = (req) => {
  const period = oneOf(req.query.period ?? 'this_month', PERIODS, 'Period');
  const range = periodRange(period);
  const where = ['user_id = ?', 'date BETWEEN ? AND ?'];
  const values = [req.userId, range.start, range.end];
  if (req.query.type) {
    where.push('type = ?');
    values.push(oneOf(req.query.type, ['income', 'expense'], 'Type'));
  }
  if (req.query.category) {
    where.push('category = ?');
    values.push(oneOf(req.query.category, ALL_CATEGORIES, 'Category'));
  }
  return {
    period: range,
    where,
    values,
    limit: Math.min(Math.max(Number(req.query.limit) || 100, 1), 500),
    offset: Math.max(Number(req.query.offset) || 0, 0),
  };
};

router.get('/transactions', (req, res) => {
  const { period, where, values, limit, offset } = transactionFilters(req);
  const clause = where.join(' AND ');
  const totals = get(
    `SELECT COUNT(*) AS count,
            COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expenses,
            COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income
     FROM transactions WHERE ${clause}`,
    values,
  );
  const rows = all(
    `SELECT * FROM transactions WHERE ${clause} ORDER BY date DESC, created_at DESC LIMIT ? OFFSET ?`,
    [...values, limit, offset],
  );
  res.json({
    period,
    count: rows.length,
    total: totals.count,
    limit,
    offset,
    expenseTotal: toDollars(totals.expenses),
    incomeTotal: toDollars(totals.income),
    transactions: rows.map(toTransactionDTO),
  });
});

router.post('/transactions', (req, res) => {
  const type = oneOf(req.body?.type, ['income', 'expense'], 'Type');
  const category = oneOf(
    req.body?.category ?? (type === 'income' ? INCOME_CATEGORY : 'Other'),
    ALL_CATEGORIES,
    'Category',
  );
  assertCategoryMatchesType(type, category);
  const row = {
    id: uid(),
    user_id: req.userId,
    type,
    category,
    amount: cents(req.body?.amount, 'Amount', { allowZero: false }),
    description: text(req.body?.description, 'Description', { max: 200 }),
    date: req.body?.date ? dateValue(req.body.date) : today(),
    source: 'manual',
    statement_id: null,
    created_at: now(),
  };
  const alerts = tx(() => {
    run(
      'INSERT INTO transactions (id, user_id, type, category, amount, description, date, source, statement_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)',
      [row.id, row.user_id, row.type, row.category, row.amount, row.description, row.date, row.source, row.created_at],
    );
    return syncSpendingAlerts(req.userId);
  });
  res.status(201).json({ transaction: toTransactionDTO(row), alerts });
});

router.patch('/transactions/:id', (req, res) => {
  const existing = owned('transactions', req.params.id, req.userId);
  const type = req.body?.type === undefined ? existing.type : oneOf(req.body.type, ['income', 'expense'], 'Type');
  const category =
    req.body?.category === undefined
      ? type === 'income'
        ? INCOME_CATEGORY
        : existing.category === INCOME_CATEGORY
          ? 'Other'
          : existing.category
      : oneOf(req.body.category, ALL_CATEGORIES, 'Category');
  assertCategoryMatchesType(type, category);

  const alerts = tx(() => {
    run(
      'UPDATE transactions SET type = ?, category = ?, amount = ?, description = ?, date = ? WHERE id = ? AND user_id = ?',
      [
        type,
        category,
        req.body?.amount === undefined
          ? existing.amount
          : cents(req.body.amount, 'Amount', { allowZero: false }),
        req.body?.description === undefined
          ? existing.description
          : text(req.body.description, 'Description', { max: 200 }),
        req.body?.date === undefined ? existing.date : dateValue(req.body.date),
        existing.id,
        req.userId,
      ],
    );
    return syncSpendingAlerts(req.userId);
  });

  res.json({ transaction: toTransactionDTO(owned('transactions', existing.id, req.userId)), alerts });
});

router.delete('/transactions/:id', (req, res) => {
  const existing = owned('transactions', req.params.id, req.userId);
  run('DELETE FROM transactions WHERE id = ? AND user_id = ?', [existing.id, req.userId]);
  res.json({ deleted: true, id: existing.id });
});

router.get('/budgets', (req, res) => {
  const rows = all('SELECT * FROM budgets WHERE user_id = ? ORDER BY category', [req.userId]);
  const overall = rows.find((row) => row.category === 'overall');
  res.json({
    budgets: rows.filter((row) => row.category !== 'overall').map(toBudgetDTO),
    overall: overall ? toBudgetDTO(overall) : null,
  });
});

router.put('/budgets', (req, res) => {
  const category = oneOf(req.body?.category, ['overall', ...EXPENSE_CATEGORIES], 'Category');
  const limitAmount = cents(req.body?.limitAmount, 'Budget limit', { allowZero: false });
  tx(() => {
    run(
      `INSERT INTO budgets (id, user_id, category, limit_amount) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id, category) DO UPDATE SET limit_amount = excluded.limit_amount`,
      [uid(), req.userId, category, limitAmount],
    );
    syncSpendingAlerts(req.userId);
  });
  const row = get('SELECT * FROM budgets WHERE user_id = ? AND category = ?', [req.userId, category]);
  res.json({ budget: toBudgetDTO(row) });
});

router.delete('/budgets/:category', (req, res) => {
  const category = oneOf(req.params.category, ['overall', ...EXPENSE_CATEGORIES], 'Category');
  const row = get('SELECT * FROM budgets WHERE user_id = ? AND category = ?', [req.userId, category]);
  if (!row) throw new ApiError(404, 'Budget not found', 'not_found');
  run('DELETE FROM budgets WHERE id = ? AND user_id = ?', [row.id, req.userId]);
  res.json({ deleted: true, category });
});

router.get('/goals', (req, res) => {
  const rows = all('SELECT * FROM savings_goals WHERE user_id = ? ORDER BY created_at', [req.userId]);
  res.json({ goals: rows.map(toGoalDTO) });
});

router.post('/goals', (req, res) => {
  const row = {
    id: uid(),
    user_id: req.userId,
    title: text(req.body?.title, 'Goal title', { max: 80 }),
    target_amount: cents(req.body?.targetAmount, 'Target amount', { allowZero: false }),
    current_amount: req.body?.currentAmount === undefined ? 0 : cents(req.body.currentAmount, 'Current amount'),
    deadline: req.body?.deadline ? dateValue(req.body.deadline, 'Deadline') : null,
    created_at: now(),
  };
  run(
    'INSERT INTO savings_goals (id, user_id, title, target_amount, current_amount, deadline, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [row.id, row.user_id, row.title, row.target_amount, row.current_amount, row.deadline, row.created_at],
  );
  res.status(201).json({ goal: toGoalDTO(row) });
});

router.patch('/goals/:id', (req, res) => {
  const existing = owned('savings_goals', req.params.id, req.userId);
  run(
    'UPDATE savings_goals SET title = ?, target_amount = ?, current_amount = ?, deadline = ? WHERE id = ? AND user_id = ?',
    [
      req.body?.title === undefined ? existing.title : text(req.body.title, 'Goal title', { max: 80 }),
      req.body?.targetAmount === undefined
        ? existing.target_amount
        : cents(req.body.targetAmount, 'Target amount', { allowZero: false }),
      req.body?.currentAmount === undefined
        ? existing.current_amount
        : cents(req.body.currentAmount, 'Current amount'),
      req.body?.deadline === undefined
        ? existing.deadline
        : req.body.deadline
          ? dateValue(req.body.deadline, 'Deadline')
          : null,
      existing.id,
      req.userId,
    ],
  );
  res.json({ goal: toGoalDTO(owned('savings_goals', existing.id, req.userId)) });
});

router.delete('/goals/:id', (req, res) => {
  const existing = owned('savings_goals', req.params.id, req.userId);
  run('DELETE FROM savings_goals WHERE id = ? AND user_id = ?', [existing.id, req.userId]);
  res.json({ deleted: true, id: existing.id });
});

export default router;
