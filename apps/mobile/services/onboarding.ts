import { EXPENSE_CATEGORIES, monthlyEquivalent, PAY_FREQUENCIES } from './types';
import type { ExpenseCategory, FinancialProfile, PayFrequency, ProfilePatch } from './types';
import { parseAmount } from './format';

export const ONBOARDING_STEPS = [
  {
    id: 1,
    key: 'personal',
    eyebrow: 'Step 1 of 6',
    title: 'Get to know you',
    blurb: 'A little context makes every answer Nemo gives feel personal.',
  },
  {
    id: 2,
    key: 'income',
    eyebrow: 'Step 2 of 6',
    title: 'What comes in',
    blurb: 'Tell Nemo how you get paid and it will normalize everything to a month.',
  },
  {
    id: 3,
    key: 'expenses',
    eyebrow: 'Step 3 of 6',
    title: 'What goes out',
    blurb: 'Rough monthly estimates are perfect. Statements sharpen them later.',
  },
  {
    id: 4,
    key: 'commitments',
    eyebrow: 'Step 4 of 6',
    title: 'Savings and debt',
    blurb: 'The quiet numbers: what you have saved and what you still owe.',
  },
  {
    id: 5,
    key: 'goals',
    eyebrow: 'Step 5 of 6',
    title: 'What you are aiming for',
    blurb: 'Nemo shapes its nudges around the goals and friction you pick.',
  },
  {
    id: 6,
    key: 'statement',
    eyebrow: 'Step 6 of 6',
    title: 'Bring in a statement',
    blurb: 'Optional. Upload a PDF and review the transactions before they count.',
  },
] as const;

export type OnboardingStepId = (typeof ONBOARDING_STEPS)[number]['id'];
export type OnboardingStepKey = (typeof ONBOARDING_STEPS)[number]['key'];

export const AGE_RANGES = ['18–24', '25–34', '35–44', '45–54', '55–64', '65+'] as const;

export const EMPLOYMENT_STATUSES = [
  'Full-time',
  'Part-time',
  'Self-employed',
  'Freelance',
  'Student',
  'Between roles',
  'Retired',
] as const;

export const GOAL_OPTIONS = [
  { id: 'build-savings', label: 'Build savings', emoji: '🌱' },
  { id: 'reduce-spending', label: 'Reduce spending', emoji: '🍃' },
  { id: 'manage-expenses', label: 'Manage expenses', emoji: '🧾' },
  { id: 'reduce-debt', label: 'Reduce debt', emoji: '🪢' },
  { id: 'major-purchase', label: 'Major purchase', emoji: '🏝️' },
  { id: 'wellness', label: 'Money wellness', emoji: '🧘' },
] as const;

export const CHALLENGE_OPTIONS = [
  { id: 'overspending', label: 'Overspending', emoji: '🌊' },
  { id: 'no-budget', label: 'No budget yet', emoji: '🗺️' },
  { id: 'irregular-income', label: 'Irregular income', emoji: '📈' },
  { id: 'debt-pressure', label: 'Debt pressure', emoji: '⚖️' },
  { id: 'impulse-buys', label: 'Impulse buys', emoji: '🛍️' },
  { id: 'subscriptions', label: 'Subscription creep', emoji: '🔁' },
  { id: 'saving-slow', label: 'Saving feels slow', emoji: '🐌' },
] as const;

export interface OnboardingDraft {
  ageRange: string;
  employmentStatus: string;
  occupation: string;
  incomeAmount: string;
  payFrequency: PayFrequency;
  incomeSource: string;
  additionalIncomeSources: string;
  expenses: Record<ExpenseCategory, string>;
  currentSavings: string;
  existingDebt: string;
  monthlyDebtRepayment: string;
  goals: string[];
  challenges: string[];
}

const emptyExpenses = (): Record<ExpenseCategory, string> =>
  EXPENSE_CATEGORIES.reduce(
    (accumulator, category) => {
      accumulator[category] = '';
      return accumulator;
    },
    {} as Record<ExpenseCategory, string>,
  );

export function emptyDraft(): OnboardingDraft {
  return {
    ageRange: '',
    employmentStatus: '',
    occupation: '',
    incomeAmount: '',
    payFrequency: 'Monthly',
    incomeSource: '',
    additionalIncomeSources: '',
    expenses: emptyExpenses(),
    currentSavings: '',
    existingDebt: '',
    monthlyDebtRepayment: '',
    goals: [],
    challenges: [],
  };
}

const moneyInput = (value: number | null | undefined): string =>
  typeof value === 'number' && Number.isFinite(value) && value !== 0 ? String(value) : '';

export function draftFromProfile(profile: FinancialProfile | null | undefined): OnboardingDraft {
  const draft = emptyDraft();
  if (!profile) return draft;

  const frequency = PAY_FREQUENCIES.includes(profile.payFrequency) ? profile.payFrequency : 'Monthly';
  const perPeriod =
    profile.monthlyIncome > 0 ? profile.monthlyIncome / (monthlyEquivalent(1, frequency) || 1) : 0;

  return {
    ageRange: profile.ageRange ?? '',
    employmentStatus: profile.employmentStatus ?? '',
    occupation: profile.occupation ?? '',
    incomeAmount: moneyInput(Math.round(perPeriod * 100) / 100),
    payFrequency: frequency,
    incomeSource: profile.incomeSource ?? '',
    additionalIncomeSources: (profile.additionalIncomeSources ?? []).join(', '),
    expenses: EXPENSE_CATEGORIES.reduce(
      (accumulator, category) => {
        accumulator[category] = moneyInput(profile.expenseEstimates?.[category]);
        return accumulator;
      },
      {} as Record<ExpenseCategory, string>,
    ),
    currentSavings: moneyInput(profile.currentSavings),
    existingDebt: moneyInput(profile.existingDebt),
    monthlyDebtRepayment: moneyInput(profile.monthlyDebtRepayment),
    goals: [...(profile.goals ?? [])],
    challenges: [...(profile.challenges ?? [])],
  };
}

export function monthlyIncomePreview(draft: OnboardingDraft): number {
  const amount = parseAmount(draft.incomeAmount);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(monthlyEquivalent(amount, draft.payFrequency) * 100) / 100;
}

export function expenseTotal(draft: OnboardingDraft): number {
  return EXPENSE_CATEGORIES.reduce((total, category) => {
    const value = parseAmount(draft.expenses[category]);
    return total + (Number.isFinite(value) && value > 0 ? value : 0);
  }, 0);
}

const numberOrZero = (value: string): number => {
  const parsed = parseAmount(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const expenseEstimates = (draft: OnboardingDraft): Partial<Record<ExpenseCategory, number>> => {
  const entries: Partial<Record<ExpenseCategory, number>> = {};
  for (const category of EXPENSE_CATEGORIES) {
    const value = numberOrZero(draft.expenses[category]);
    if (value > 0) entries[category] = value;
  }
  return entries;
};

export function patchForStep(step: OnboardingStepId, draft: OnboardingDraft): ProfilePatch {
  switch (step) {
    case 1:
      return {
        ageRange: draft.ageRange,
        employmentStatus: draft.employmentStatus,
        occupation: draft.occupation.trim(),
      };
    case 2:
      return {
        payFrequency: draft.payFrequency,
        monthlyIncome: monthlyIncomePreview(draft),
        incomeSource: draft.incomeSource.trim(),
        additionalIncomeSources: draft.additionalIncomeSources
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
      };
    case 3:
      return { expenseEstimates: expenseEstimates(draft) };
    case 4:
      return {
        currentSavings: numberOrZero(draft.currentSavings),
        existingDebt: numberOrZero(draft.existingDebt),
        monthlyDebtRepayment: numberOrZero(draft.monthlyDebtRepayment),
      };
    case 5:
      return { goals: draft.goals, challenges: draft.challenges };
    case 6:
      return {};
  }
}

export interface StepValidation {
  ok: boolean;
  message?: string;
  field?: string;
}

export function validateStep(step: OnboardingStepId, draft: OnboardingDraft): StepValidation {
  switch (step) {
    case 1:
      if (!draft.ageRange) return { ok: false, message: 'Pick an age range.', field: 'ageRange' };
      if (!draft.employmentStatus)
        return { ok: false, message: 'Pick your employment status.', field: 'employmentStatus' };
      return { ok: true };
    case 2: {
      const amount = parseAmount(draft.incomeAmount);
      if (!Number.isFinite(amount) || amount <= 0)
        return { ok: false, message: 'Enter the amount you are paid.', field: 'incomeAmount' };
      if (!draft.incomeSource.trim())
        return { ok: false, message: 'Name your main income source.', field: 'incomeSource' };
      return { ok: true };
    }
    case 3: {
      const invalid = EXPENSE_CATEGORIES.find((category) => {
        const raw = draft.expenses[category];
        return raw.trim() !== '' && !Number.isFinite(parseAmount(raw));
      });
      if (invalid) return { ok: false, message: `Check the ${invalid} amount.`, field: invalid };
      if (expenseTotal(draft) <= 0)
        return {
          ok: false,
          message: 'Add at least one monthly expense so Nemo can ground its answers.',
          field: 'Housing',
        };
      return { ok: true };
    }
    case 4: {
      const fields: [keyof typeof draft, string][] = [
        ['currentSavings', 'savings'],
        ['existingDebt', 'debt'],
        ['monthlyDebtRepayment', 'debt repayment'],
      ];
      for (const [key, label] of fields) {
        const raw = String(draft[key] ?? '');
        if (raw.trim() !== '' && !Number.isFinite(parseAmount(raw))) {
          return { ok: false, message: `Check the ${label} amount.`, field: key };
        }
      }
      return { ok: true };
    }
    case 5:
      if (draft.goals.length === 0)
        return { ok: false, message: 'Pick at least one goal to shape your plan.', field: 'goals' };
      return { ok: true };
    case 6:
      return { ok: true };
  }
}

export function nextStep(step: OnboardingStepId): OnboardingStepId {
  return Math.min(6, step + 1) as OnboardingStepId;
}

export function previousStep(step: OnboardingStepId): OnboardingStepId {
  return Math.max(1, step - 1) as OnboardingStepId;
}
