import { get, now, run } from '../db/database.js';
import { ApiError } from '../middleware/errors.js';
import { EXPENSE_CATEGORIES, PAY_FREQUENCIES } from '../utils/constants.js';
import { cents, oneOf, text } from '../utils/validate.js';

const stringList = (value, label) => {
  const items = Array.isArray(value) ? value : String(value ?? '').split(',');
  const cleaned = items.map((item) => String(item).trim()).filter(Boolean);
  if (cleaned.length > 12) throw new ApiError(400, `Pick at most 12 ${label.toLowerCase()}`);
  for (const item of cleaned) {
    if (item.length > 60) throw new ApiError(400, `Each entry in ${label.toLowerCase()} must be 60 characters or fewer`);
  }
  return cleaned;
};

const expenseEstimates = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(400, 'Expense estimates must be an object keyed by category');
  }
  const parsed = {};
  for (const [category, amount] of Object.entries(value)) {
    if (!EXPENSE_CATEGORIES.includes(category)) {
      throw new ApiError(400, `Unknown expense category: ${category}`);
    }
    parsed[category] = cents(amount, `${category} estimate`);
  }
  return JSON.stringify(parsed);
};

const FIELDS = {
  ageRange: { column: 'age_range', parse: (value) => text(value, 'Age range', { max: 20, required: false }) },
  employmentStatus: {
    column: 'employment_status',
    parse: (value) => text(value, 'Employment status', { max: 60, required: false }),
  },
  occupation: { column: 'occupation', parse: (value) => text(value, 'Occupation', { max: 80, required: false }) },
  payFrequency: { column: 'pay_frequency', parse: (value) => oneOf(value, PAY_FREQUENCIES, 'Pay frequency') },
  monthlyIncome: { column: 'monthly_income', parse: (value) => cents(value, 'Monthly income') },
  incomeSource: { column: 'income_source', parse: (value) => text(value, 'Income source', { max: 80, required: false }) },
  currentSavings: { column: 'current_savings', parse: (value) => cents(value, 'Current savings') },
  existingDebt: { column: 'existing_debt', parse: (value) => cents(value, 'Existing debt') },
  monthlyDebtRepayment: {
    column: 'monthly_debt_repayment',
    parse: (value) => cents(value, 'Monthly debt repayment'),
  },
  additionalIncomeSources: {
    column: 'additional_income_sources',
    parse: (value) => JSON.stringify(stringList(value, 'Additional income sources')),
  },
  goals: { column: 'goals_json', parse: (value) => JSON.stringify(stringList(value, 'Goals')) },
  challenges: { column: 'challenges_json', parse: (value) => JSON.stringify(stringList(value, 'Challenges')) },
  expenseEstimates: { column: 'expense_estimates_json', parse: expenseEstimates },
};

export function ensureProfile(userId) {
  const existing = get('SELECT * FROM financial_profiles WHERE user_id = ?', [userId]);
  if (existing) return existing;
  run(
    'INSERT INTO financial_profiles (user_id, pay_frequency, onboarding_step, onboarding_completed, updated_at) VALUES (?, ?, 1, 0, ?)',
    [userId, 'Monthly', now()],
  );
  return get('SELECT * FROM financial_profiles WHERE user_id = ?', [userId]);
}

export function applyProfilePatch(userId, body = {}) {
  ensureProfile(userId);
  const assignments = [];
  const values = [];
  for (const [field, definition] of Object.entries(FIELDS)) {
    if (body[field] === undefined) continue;
    assignments.push(`${definition.column} = ?`);
    values.push(definition.parse(body[field]));
  }
  if (assignments.length) {
    run(`UPDATE financial_profiles SET ${assignments.join(', ')}, updated_at = ? WHERE user_id = ?`, [
      ...values,
      now(),
      userId,
    ]);
  }
  return get('SELECT * FROM financial_profiles WHERE user_id = ?', [userId]);
}
