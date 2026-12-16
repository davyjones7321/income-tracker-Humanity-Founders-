/**
 * Wire types for the Nemo API. These mirror the DTOs in
 * apps/api/src/utils/dto.js and apps/api/src/services/financeEngine.js exactly.
 */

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
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type TransactionCategory = ExpenseCategory | 'Income';
export type BudgetCategory = ExpenseCategory | 'overall';
export type PayFrequency = 'Weekly' | 'Bi-weekly' | 'Twice a month' | 'Monthly' | 'Annual';
export type TransactionType = 'income' | 'expense';
export type TransactionSource = 'manual' | 'statement';
export type PeriodKey = 'this_month' | 'last_month' | 'this_year' | 'all';
export type MonthlyPeriodKey = 'this_month' | 'last_month';
export type GoalStatus = 'on_track' | 'near_limit' | 'over_budget' | 'no_budget';

export const PAY_FREQUENCIES: PayFrequency[] = [
  'Weekly',
  'Bi-weekly',
  'Twice a month',
  'Monthly',
  'Annual',
];

/** Matches apps/api/src/utils/constants.js monthlyFrom(). */
export const MONTHLY_FACTOR: Record<PayFrequency, number> = {
  Weekly: 52 / 12,
  'Bi-weekly': 26 / 12,
  'Twice a month': 2,
  Monthly: 1,
  Annual: 1 / 12,
};

export function monthlyEquivalent(amount: number, frequency: PayFrequency): number {
  return Math.round(amount * MONTHLY_FACTOR[frequency] * 100) / 100;
}

export interface FinancialProfile {
  userId: string | null;
  ageRange: string | null;
  employmentStatus: string | null;
  occupation: string | null;
  payFrequency: PayFrequency;
  monthlyIncome: number;
  incomeSource: string | null;
  additionalIncomeSources: string[];
  currentSavings: number;
  existingDebt: number;
  monthlyDebtRepayment: number;
  expenseEstimates: Partial<Record<ExpenseCategory, number>>;
  goals: string[];
  challenges: string[];
  onboardingCompleted: boolean;
  onboardingStep: number;
  updatedAt: string | null;
}

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  onboardingCompleted: boolean;
  onboardingStep: number;
  profile: FinancialProfile | null;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface OnboardingState {
  profile: FinancialProfile;
  step: number;
  completed: boolean;
}

export interface OnboardingCompleteResponse extends OnboardingState {
  incomeCreated: boolean;
}

export interface ProfilePatch {
  ageRange?: string;
  employmentStatus?: string;
  occupation?: string;
  payFrequency?: PayFrequency;
  monthlyIncome?: number;
  incomeSource?: string;
  additionalIncomeSources?: string[];
  currentSavings?: number;
  existingDebt?: number;
  monthlyDebtRepayment?: number;
  expenseEstimates?: Partial<Record<ExpenseCategory, number>>;
  goals?: string[];
  challenges?: string[];
}

export interface SettingsProfilePatch extends ProfilePatch {
  name?: string;
  email?: string;
}

export interface Income {
  id: string;
  source: string;
  amount: number;
  monthlyAmount: number;
  frequency: PayFrequency;
  isEstimate: boolean;
  createdAt: string;
}

export interface IncomeListResponse {
  incomes: Income[];
  monthlyRecurring: number;
  monthlyEstimate: number;
}

export interface IncomeInput {
  source: string;
  amount: number;
  frequency: PayFrequency;
  isEstimate?: boolean;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  category: TransactionCategory;
  amount: number;
  description: string;
  date: string;
  source: TransactionSource;
  statementId: string | null;
  createdAt: string;
}

export interface TransactionInput {
  type: TransactionType;
  category: TransactionCategory;
  amount: number;
  description: string;
  date?: string;
}

export interface TransactionFilters {
  period?: PeriodKey;
  type?: TransactionType;
  category?: TransactionCategory;
  limit?: number;
  offset?: number;
}

export interface TransactionListResponse {
  period: PeriodRange;
  count: number;
  total: number;
  limit: number;
  offset: number;
  expenseTotal: number;
  incomeTotal: number;
  transactions: Transaction[];
}

export interface PeriodRange {
  key?: PeriodKey;
  label?: string;
  start: string;
  end: string;
}

export interface Budget {
  id: string;
  category: BudgetCategory;
  limitAmount: number;
}

export interface BudgetListResponse {
  budgets: Budget[];
  overall: Budget | null;
}

export interface Goal {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  progress: number;
  deadline: string | null;
  createdAt: string;
}

export interface GoalInput {
  title: string;
  targetAmount: number;
  currentAmount?: number;
  deadline?: string | null;
}

export interface Insight {
  id: string;
  tone: 'positive' | 'info' | 'warning' | 'alert';
  title: string;
  body: string;
  route: string;
}

export interface DashboardCategory {
  category: ExpenseCategory;
  spent: number;
  statementSpent: number;
  recordedSpent: number;
  estimate: number;
  limit: number;
  remaining: number;
  percent: number;
  status: GoalStatus;
  transactions: number;
}

export interface Dashboard {
  period: PeriodRange;
  greeting: string;
  badges: { income: string; expenses: string };
  income: { actual: number; estimate: number; total: number };
  expenses: { actual: number; estimate: number; total: number; basis: 'actual' | 'estimate' | 'mixed' };
  available: number;
  savings: number;
  debt: { outstanding: number; monthlyRepayment: number; shareOfIncome: number };
  budget: {
    limit: number;
    spent: number;
    remaining: number;
    percent: number;
    status: GoalStatus;
  };
  categories: DashboardCategory[];
  subscriptions: {
    total: number;
    count: number;
    items: { description: string; amount: number }[];
  };
  goals: Goal[];
  insights: Insight[];
  recentTransactions: Transaction[];
}

export interface StatementTransaction {
  date: string;
  description: string;
  amount: number;
  type: TransactionType;
  category: TransactionCategory;
}

export interface StatementSummary {
  filename: string;
  transactions: StatementTransaction[];
  totals: { income: number; expenses: number; count: number };
  period: { start: string | null; end: string | null };
  categories: { category: string; count: number; total: number }[];
  warnings: string[];
  confirmedCount?: number;
  lastRunSkipped?: number;
  confirmedAt?: string;
}

export type StatementStatus = 'processing' | 'extracted' | 'failed' | 'confirmed';

export interface Statement {
  id: string;
  filename: string;
  status: StatementStatus;
  summary: StatementSummary | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface StatementListItem {
  id: string;
  filename: string;
  status: StatementStatus;
  errorMessage: string | null;
  createdAt: string;
  totals: StatementSummary['totals'] | null;
  period: StatementSummary['period'] | null;
  transactionCount: number;
}

export interface StatementConfirmResponse {
  statement: Statement;
  inserted: number;
  skipped: number;
  transactions: Transaction[];
}

export interface ReviewTransactionInput {
  type: TransactionType;
  category: TransactionCategory;
  amount: number;
  description: string;
  date: string;
}

export interface ChatThread {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  lastMessage: string | null;
}

export interface ChatMessageMetadata {
  intent?: string;
  source?: string;
  numbers?: Record<string, number | string>;
  suggestions?: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  metadata: ChatMessageMetadata | null;
  createdAt: string;
}

export interface ChatThreadMessagesResponse {
  thread: Omit<ChatThread, 'messageCount' | 'lastMessage'>;
  messages: ChatMessage[];
}

export interface ChatSendResponse {
  thread: Omit<ChatThread, 'messageCount' | 'lastMessage'>;
  messages: ChatMessage[];
  reply: { intent: string; source: string; suggestions: string[] };
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  targetRoute: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationListResponse {
  notifications: NotificationItem[];
  unreadCount: number;
}

export interface NotificationPrefs {
  budgetReminders: boolean;
  goalReminders: boolean;
  spendingAlerts: boolean;
  monthlySummary: boolean;
}

export interface ApiErrorPayload {
  error: { message: string; code: string };
}
