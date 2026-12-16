import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';
import { DEMO_EMAIL } from '../utils/constants.js';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export const DB_PATH = process.env.NEMO_DB || path.join(packageRoot, 'data', 'nemo.db');

const MIGRATIONS = [
  {
    version: 1,
    sql: `
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE financial_profiles (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        age_range TEXT,
        employment_status TEXT,
        occupation TEXT,
        pay_frequency TEXT NOT NULL DEFAULT 'Monthly',
        current_savings INTEGER NOT NULL DEFAULT 0,
        existing_debt INTEGER NOT NULL DEFAULT 0,
        monthly_debt_repayment INTEGER NOT NULL DEFAULT 0,
        monthly_income INTEGER,
        income_source TEXT,
        additional_income_sources TEXT,
        expense_estimates_json TEXT,
        goals_json TEXT,
        challenges_json TEXT,
        onboarding_completed INTEGER NOT NULL DEFAULT 0,
        onboarding_step INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT
      );

      CREATE TABLE incomes (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        source TEXT NOT NULL,
        amount INTEGER NOT NULL,
        frequency TEXT NOT NULL DEFAULT 'Monthly',
        is_estimate INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE statements (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        filename TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'processing',
        summary_json TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE transactions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
        category TEXT NOT NULL,
        amount INTEGER NOT NULL,
        description TEXT NOT NULL,
        date TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'statement')),
        statement_id TEXT REFERENCES statements(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE budgets (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category TEXT NOT NULL,
        limit_amount INTEGER NOT NULL,
        UNIQUE (user_id, category)
      );

      CREATE TABLE savings_goals (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        target_amount INTEGER NOT NULL,
        current_amount INTEGER NOT NULL DEFAULT 0,
        deadline TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE chat_threads (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE chat_messages (
        id TEXT PRIMARY KEY,
        thread_id TEXT NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        metadata_json TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        target_route TEXT NOT NULL DEFAULT '/home',
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE notification_prefs (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        budget_reminders INTEGER NOT NULL DEFAULT 1,
        goal_reminders INTEGER NOT NULL DEFAULT 1,
        spending_alerts INTEGER NOT NULL DEFAULT 1,
        monthly_summary INTEGER NOT NULL DEFAULT 1
      );

      CREATE INDEX idx_incomes_user ON incomes(user_id);
      CREATE INDEX idx_transactions_user_date ON transactions(user_id, date);
      CREATE INDEX idx_transactions_statement ON transactions(statement_id);
      CREATE INDEX idx_statements_user ON statements(user_id, created_at);
      CREATE INDEX idx_chat_messages_thread ON chat_messages(thread_id, created_at);
      CREATE INDEX idx_notifications_user ON notifications(user_id, is_read, created_at);
    `,
  },
];

let handle = null;
let transactionDepth = 0;

const bindable = (values) => (values ?? []).map((value) => (value === undefined ? null : value));

export async function openDatabase() {
  if (handle) return;
  const SQL = await initSqlJs();
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  handle = fs.existsSync(DB_PATH)
    ? new SQL.Database(fs.readFileSync(DB_PATH))
    : new SQL.Database();
  handle.run('PRAGMA foreign_keys = ON');
  migrate();
  if (!get('SELECT id FROM users WHERE email = ?', [DEMO_EMAIL])) {
    const { seedDemoUser } = await import('./seed.js');
    seedDemoUser();
  }
  persist();
}

export function closeDatabase() {
  if (!handle) return;
  handle.close();
  handle = null;
}

export function all(sql, values = []) {
  const statement = handle.prepare(sql);
  try {
    statement.bind(bindable(values));
    const rows = [];
    while (statement.step()) rows.push(statement.getAsObject());
    return rows;
  } finally {
    statement.free();
  }
}

export function get(sql, values = []) {
  return all(sql, values)[0] ?? null;
}

export function run(sql, values = []) {
  handle.run(sql, bindable(values));
  if (transactionDepth === 0) persist();
}

export function tx(work) {
  if (transactionDepth > 0) return work();
  handle.run('BEGIN');
  transactionDepth += 1;
  try {
    const result = work();
    handle.run('COMMIT');
    transactionDepth -= 1;
    persist();
    return result;
  } catch (error) {
    handle.run('ROLLBACK');
    transactionDepth -= 1;
    throw error;
  }
}

export const uid = () => crypto.randomUUID();

export const now = () => new Date().toISOString();

function migrate() {
  handle.run(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)',
  );
  const applied = new Set(all('SELECT version FROM schema_migrations').map((row) => row.version));
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    handle.run(migration.sql);
    handle.run('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', [
      migration.version,
      now(),
    ]);
  }
}

function persist() {
  const temporaryPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(temporaryPath, Buffer.from(handle.export()));
  fs.renameSync(temporaryPath, DB_PATH);
}
