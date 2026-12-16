export const EXPENSE_CATEGORIES = [
  'Housing',
  'Groceries',
  'Transportation',
  'Utilities',
  'Shopping',
  'Entertainment',
  'Subscriptions',
  'Healthcare',
  'Other',
];

export const INCOME_CATEGORY = 'Income';
export const ALL_CATEGORIES = [...EXPENSE_CATEGORIES, INCOME_CATEGORY];

export const PAY_FREQUENCIES = ['Weekly', 'Bi-weekly', 'Twice a month', 'Monthly', 'Annual'];

const MONTHLY_FACTOR = {
  Weekly: 52 / 12,
  'Bi-weekly': 26 / 12,
  'Twice a month': 2,
  Monthly: 1,
  Annual: 1 / 12,
};

export const monthlyFrom = (cents, frequency) =>
  Math.round(Number(cents ?? 0) * (MONTHLY_FACTOR[frequency] ?? 1));

export const DEMO_EMAIL = 'alex@nemo.ai';
export const DEMO_PASSWORD = 'demo1234';
