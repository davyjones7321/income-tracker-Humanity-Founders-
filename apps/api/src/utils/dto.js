import { toDollars } from './money.js';
import { monthlyFrom } from './constants.js';

export const parseJson = (value, fallback) => {
  if (!value) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};

const centsToDollarMap = (value) =>
  Object.fromEntries(Object.entries(parseJson(value, {})).map(([key, cents]) => [key, toDollars(cents)]));

export const toProfileDTO = (row) => {
  if (!row) return null;
  return {
    userId: row.user_id,
    ageRange: row.age_range,
    employmentStatus: row.employment_status,
    occupation: row.occupation,
    payFrequency: row.pay_frequency,
    monthlyIncome: toDollars(row.monthly_income),
    incomeSource: row.income_source,
    additionalIncomeSources: parseJson(row.additional_income_sources, []),
    currentSavings: toDollars(row.current_savings),
    existingDebt: toDollars(row.existing_debt),
    monthlyDebtRepayment: toDollars(row.monthly_debt_repayment),
    expenseEstimates: centsToDollarMap(row.expense_estimates_json),
    goals: parseJson(row.goals_json, []),
    challenges: parseJson(row.challenges_json, []),
    onboardingCompleted: Boolean(row.onboarding_completed),
    onboardingStep: row.onboarding_step ?? 1,
    updatedAt: row.updated_at,
  };
};

export const toUserDTO = (row, profileRow) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  createdAt: row.created_at,
  onboardingCompleted: Boolean(profileRow?.onboarding_completed),
  onboardingStep: profileRow?.onboarding_step ?? 1,
  profile: toProfileDTO(profileRow),
});

export const toIncomeDTO = (row) => ({
  id: row.id,
  source: row.source,
  amount: toDollars(row.amount),
  monthlyAmount: toDollars(monthlyFrom(row.amount, row.frequency)),
  frequency: row.frequency,
  isEstimate: Boolean(row.is_estimate),
  createdAt: row.created_at,
});

export const toTransactionDTO = (row) => ({
  id: row.id,
  type: row.type,
  category: row.category,
  amount: toDollars(row.amount),
  description: row.description,
  date: row.date,
  source: row.source,
  statementId: row.statement_id,
  createdAt: row.created_at,
});

export const toBudgetDTO = (row) => ({
  id: row.id,
  category: row.category,
  limitAmount: toDollars(row.limit_amount),
});

export const toGoalDTO = (row) => {
  const target = Number(row.target_amount ?? 0);
  const current = Number(row.current_amount ?? 0);
  return {
    id: row.id,
    title: row.title,
    targetAmount: toDollars(target),
    currentAmount: toDollars(current),
    progress: target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0,
    deadline: row.deadline,
    createdAt: row.created_at,
  };
};

export const toStatementDTO = (row) => ({
  id: row.id,
  filename: row.filename,
  status: row.status,
  summary: parseJson(row.summary_json, null),
  errorMessage: row.error_message,
  createdAt: row.created_at,
});
