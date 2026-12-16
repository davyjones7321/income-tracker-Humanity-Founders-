import bcrypt from 'bcryptjs';
import { get, now, run, tx, uid } from './database.js';
import { DEMO_EMAIL, DEMO_PASSWORD } from '../utils/constants.js';
import { toDateString } from '../utils/period.js';

const thisMonthDay = (day) => {
  const today = new Date();
  return toDateString(new Date(today.getFullYear(), today.getMonth(), Math.min(day, today.getDate())));
};

const lastMonthDay = (day) => {
  const today = new Date();
  return toDateString(new Date(today.getFullYear(), today.getMonth() - 1, day));
};

const monthsFromNow = (months) => {
  const today = new Date();
  return toDateString(new Date(today.getFullYear(), today.getMonth() + months, today.getDate()));
};

const CURRENT_MONTH_EXPENSES = [
  [1, 'Housing', 'Northwind Apartments rent', 185000],
  [2, 'Transportation', 'Metro monthly pass', 9500],
  [2, 'Subscriptions', 'Netflix', 1599],
  [3, 'Groceries', 'Whole Foods Market', 14236],
  [3, 'Subscriptions', 'Spotify Premium', 1199],
  [4, 'Transportation', 'Shell fuel', 6200],
  [5, 'Utilities', 'City Power & Light', 12840],
  [5, 'Subscriptions', 'iCloud+ storage', 999],
  [6, 'Groceries', "Trader Joe's", 9680],
  [7, 'Utilities', 'Comcast internet', 7499],
  [8, 'Shopping', 'Uniqlo', 18999],
  [9, 'Groceries', 'Safeway', 11845],
  [9, 'Healthcare', 'Walgreens pharmacy', 3500],
  [10, 'Entertainment', 'Cinema tickets', 4200],
  [11, 'Shopping', 'Amazon marketplace', 6450],
  [12, 'Groceries', 'Local farmers market', 8720],
  [12, 'Other', 'Coffee beans subscription', 2500],
  [13, 'Entertainment', 'Dinner with friends', 5800],
  [14, 'Groceries', 'Corner grocer', 6430],
];

const LAST_MONTH_EXPENSES = [
  [1, 'Housing', 'Northwind Apartments rent', 185000],
  [3, 'Groceries', 'Whole Foods Market', 158400],
  [6, 'Utilities', 'City Power & Light', 119800],
  [9, 'Groceries', "Trader Joe's", 132200],
  [12, 'Entertainment', 'Concert tickets', 8800],
  [16, 'Groceries', 'Safeway', 185600],
  [20, 'Transportation', 'Shell fuel', 6800],
  [24, 'Transportation', 'Uber rides', 7200],
];

export function seedDemoUser() {
  const userId = 'user-demo-alex';
  const createdAt = now();

  tx(() => {
    run(
      'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
      [userId, 'Alex Morgan', DEMO_EMAIL, bcrypt.hashSync(DEMO_PASSWORD, 10), createdAt],
    );

    run(
      `INSERT INTO financial_profiles (
        user_id, age_range, employment_status, occupation, pay_frequency,
        current_savings, existing_debt, monthly_debt_repayment, monthly_income, income_source,
        additional_income_sources, expense_estimates_json, goals_json, challenges_json,
        onboarding_completed, onboarding_step, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 6, ?)`,
      [
        userId,
        '25-34',
        'Full-time',
        'Product Designer',
        'Monthly',
        735000,
        420000,
        32000,
        620000,
        'Acme Studio salary',
        JSON.stringify(['Freelance design']),
        JSON.stringify({
          Housing: 190000,
          Groceries: 52000,
          Transportation: 20000,
          Utilities: 22000,
          Shopping: 15000,
          Entertainment: 15000,
          Subscriptions: 4500,
          Healthcare: 6000,
          Other: 8000,
        }),
        JSON.stringify(['Build savings', 'Reduce spending', 'Major purchase']),
        JSON.stringify(['Impulse spending', 'Inconsistent income']),
        createdAt,
      ],
    );

    run(
      'INSERT INTO notification_prefs (user_id, budget_reminders, goal_reminders, spending_alerts, monthly_summary) VALUES (?, 1, 1, 1, 1)',
      [userId],
    );

    const incomes = [
      ['income-salary', 'Acme Studio salary', 620000, 'Monthly', 0],
      ['income-freelance', 'Freelance design', 65000, 'Monthly', 1],
    ];
    for (const [id, source, amount, frequency, isEstimate] of incomes) {
      run(
        'INSERT INTO incomes (id, user_id, source, amount, frequency, is_estimate, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, userId, source, amount, frequency, isEstimate, createdAt],
      );
    }

    const budgets = [
      ['overall', 340000],
      ['Housing', 190000],
      ['Groceries', 55000],
      ['Transportation', 25000],
      ['Utilities', 25000],
      ['Shopping', 25000],
      ['Entertainment', 20000],
      ['Subscriptions', 6000],
      ['Healthcare', 10000],
      ['Other', 10000],
    ];
    for (const [category, limit] of budgets) {
      run(
        'INSERT INTO budgets (id, user_id, category, limit_amount) VALUES (?, ?, ?, ?)',
        [uid(), userId, category, limit],
      );
    }

    run(
      'INSERT INTO transactions (id, user_id, type, category, amount, description, date, source, statement_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)',
      [uid(), userId, 'income', 'Income', 620000, 'ACME STUDIO PAYROLL', thisMonthDay(1), 'statement', createdAt],
    );
    for (const [day, category, description, amount] of CURRENT_MONTH_EXPENSES) {
      run(
        'INSERT INTO transactions (id, user_id, type, category, amount, description, date, source, statement_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)',
        [uid(), userId, 'expense', category, amount, description, thisMonthDay(day), 'statement', createdAt],
      );
    }
    run(
      'INSERT INTO transactions (id, user_id, type, category, amount, description, date, source, statement_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)',
      [uid(), userId, 'income', 'Income', 620000, 'ACME STUDIO PAYROLL', lastMonthDay(1), 'statement', createdAt],
    );
    for (const [day, category, description, amount] of LAST_MONTH_EXPENSES) {
      run(
        'INSERT INTO transactions (id, user_id, type, category, amount, description, date, source, statement_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)',
        [uid(), userId, 'expense', category, amount, description, lastMonthDay(day), 'statement', createdAt],
      );
    }

    const goals = [
      ['goal-emergency', 'Emergency fund', 1000000, 420000, monthsFromNow(8)],
      ['goal-japan', 'Japan trip', 350000, 125000, monthsFromNow(5)],
      ['goal-laptop', 'New laptop', 180000, 60000, monthsFromNow(3)],
    ];
    for (const [id, title, target, current, deadline] of goals) {
      run(
        'INSERT INTO savings_goals (id, user_id, title, target_amount, current_amount, deadline, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, userId, title, target, current, deadline, createdAt],
      );
    }

    const threadId = 'thread-spending';
    run(
      'INSERT INTO chat_threads (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      [threadId, userId, 'Where is my money going?', createdAt, createdAt],
    );
    const messages = [
      ['user', 'Where is my money going this month?'],
      [
        'assistant',
        'Most of your spending is Housing at $1,850.00, which is 58% of the $3,171.96 you have spent so far this month. Groceries is next at $509.11, then Shopping at $254.49. Shopping is $4.49 over its $250 budget, so that is the one worth watching.',
      ],
      ['user', 'Can I afford a $500 trip?'],
      [
        'assistant',
        'Yes. You have $3,358.04 left this month once your $6,850.00 income, $3,171.96 of spending and $320.00 debt payment are counted. A $500 trip would leave $2,858.04, so it fits without touching the $7,350.00 you already have saved.',
      ],
    ];
    for (const [role, content] of messages) {
      run(
        'INSERT INTO chat_messages (id, thread_id, role, content, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [uid(), threadId, role, content, role === 'assistant' ? JSON.stringify({ intent: 'grounded' }) : null, createdAt],
      );
    }

    const notifications = [
      [
        'spending_alert',
        'Shopping is over budget',
        'You have spent $254.49 of your $250.00 Shopping budget this month.',
        '/money?tab=budget',
        0,
      ],
      [
        'spending_alert',
        'Housing is close to its limit',
        '97% of your $1,900.00 Housing budget is used with the month still running.',
        '/money?tab=budget',
        0,
      ],
      [
        'goal_reminder',
        'Emergency fund is 42% funded',
        'You have $4,200.00 of $10,000.00 saved. Adding $725 a month keeps you on track.',
        '/goals',
        1,
      ],
      [
        'monthly_summary',
        'Your last monthly summary is ready',
        'You kept $3,028.04 after spending last month. Open Nemo for the breakdown.',
        '/home',
        1,
      ],
    ];
    for (const [type, title, body, targetRoute, isRead] of notifications) {
      run(
        'INSERT INTO notifications (id, user_id, type, title, body, target_route, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [uid(), userId, type, title, body, targetRoute, isRead, createdAt],
      );
    }
  });

  return get('SELECT id, email FROM users WHERE id = ?', [userId]);
}
