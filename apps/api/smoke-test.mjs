import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildStatementPdf } from './scripts/sample-statement.mjs';

const databasePath = path.join(os.tmpdir(), `nemo-smoke-${Date.now()}.db`);
process.env.NEMO_DB = databasePath;
process.env.JWT_SECRET = 'nemo-smoke-secret';

const { all, closeDatabase, DB_PATH, openDatabase } = await import('./src/db/database.js');
const { createApp } = await import('./src/app.js');

await openDatabase();
const server = createApp().listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

let demoToken = '';
let freshToken = '';
const results = [];

async function call(method, route, { body, token, headers: extraHeaders } = {}) {
  const headers = { ...extraHeaders };
  if (token !== null) headers.authorization = `Bearer ${token ?? demoToken}`;
  let payload;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const response = await fetch(`${baseUrl}${route}`, { method, headers, body: payload });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

function expectStatus(result, expected, label) {
  const allowed = Array.isArray(expected) ? expected : [expected];
  if (!allowed.includes(result.status)) {
    throw new Error(`${label}: expected ${allowed.join('/')} but got ${result.status} ${JSON.stringify(result.data)}`);
  }
}

async function step(label, run) {
  try {
    await run();
    results.push({ label, ok: true });
    console.log(`  PASS  ${label}`);
  } catch (error) {
    results.push({ label, ok: false, error: error.message });
    console.log(`  FAIL  ${label}`);
    console.log(`        ${error.message}`);
  }
}

const futureDate = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const today = new Date().toISOString().slice(0, 10);
const freshEmail = `smoke-${Date.now()}@nemo.ai`;
const freshPassword = 'smoke-pass-123';

console.log(`Nemo API smoke test against ${DB_PATH}\n`);

await step('GET /api/health', async () => {
  const result = await call('GET', '/api/health', { token: null });
  expectStatus(result, 200, 'health');
  assert.equal(result.data.status, 'ok');
});

await step('Auth rejects a missing token', async () => {
  const result = await call('GET', '/api/auth/me', { token: null });
  expectStatus(result, 401, 'unauthorized me');
  assert.equal(result.data.error.code, 'unauthorized');
});

await step('POST /api/auth/register creates a clean account', async () => {
  const result = await call('POST', '/api/auth/register', {
    token: null,
    body: { name: 'Smoke Tester', email: freshEmail, password: freshPassword },
  });
  expectStatus(result, 201, 'register');
  assert.ok(result.data.token, 'token missing');
  assert.equal(result.data.user.email, freshEmail);
  assert.equal(result.data.user.onboardingCompleted, false);
  freshToken = result.data.token;
});

await step('POST /api/auth/login (demo user)', async () => {
  const result = await call('POST', '/api/auth/login', {
    token: null,
    body: { email: 'alex@nemo.ai', password: 'demo1234' },
  });
  expectStatus(result, 200, 'login');
  assert.equal(result.data.user.name, 'Alex Morgan');
  assert.equal(result.data.user.onboardingCompleted, true);
  demoToken = result.data.token;
});

await step('POST /api/auth/demo and GET /api/auth/me', async () => {
  const demo = await call('POST', '/api/auth/demo', { token: null });
  expectStatus(demo, 200, 'demo');
  assert.equal(demo.data.user.email, 'alex@nemo.ai');
  const me = await call('GET', '/api/auth/me', { token: demo.data.token });
  expectStatus(me, 200, 'me');
  assert.equal(me.data.user.id, demo.data.user.id);
});

await step('Login rejects a wrong password', async () => {
  const result = await call('POST', '/api/auth/login', {
    token: null,
    body: { email: 'alex@nemo.ai', password: 'not-the-password' },
  });
  expectStatus(result, 401, 'bad login');
});

await step('Onboarding get, save and complete for a fresh user', async () => {
  const before = await call('GET', '/api/onboarding', { token: freshToken });
  expectStatus(before, 200, 'onboarding get');
  assert.equal(before.data.step, 1);
  assert.equal(before.data.completed, false);

  const save = await call('POST', '/api/onboarding/save', {
    token: freshToken,
    body: {
      step: 2,
      ageRange: '25-34',
      employmentStatus: 'Full-time',
      occupation: 'Barista',
      monthlyIncome: 4200,
      incomeSource: 'Cafe job',
      payFrequency: 'Bi-weekly',
      currentSavings: 1200,
      existingDebt: 300,
      monthlyDebtRepayment: 50,
      goals: ['Build savings', 'Reduce debt'],
      expenseEstimates: { Housing: 1400, Groceries: 400 },
    },
  });
  expectStatus(save, 200, 'onboarding save');
  assert.equal(save.data.profile.monthlyIncome, 4200);
  assert.equal(save.data.profile.currentSavings, 1200);
  assert.equal(save.data.profile.expenseEstimates.Groceries, 400);
  assert.equal(save.data.step, 2);

  const complete = await call('POST', '/api/onboarding/complete', { token: freshToken });
  expectStatus(complete, 200, 'onboarding complete');
  assert.equal(complete.data.completed, true);
  assert.equal(complete.data.incomeCreated, true);

  const incomes = await call('GET', '/api/finance/incomes', { token: freshToken });
  expectStatus(incomes, 200, 'onboarding income');
  assert.equal(incomes.data.incomes.length, 1);
  assert.equal(incomes.data.incomes[0].monthlyAmount, 4200);
  assert.equal(incomes.data.incomes[0].isEstimate, true);
});

await step('POST /api/statements/upload rejects a non-PDF', async () => {
  const form = new FormData();
  form.append('file', new Blob(['not a pdf'], { type: 'text/plain' }), 'notes.txt');
  const result = await call('POST', '/api/statements/upload', { token: freshToken, body: form });
  expectStatus(result, 400, 'invalid upload');
  assert.equal(result.data.error.code, 'invalid_file_type');
});

let extracted = null;

await step('POST /api/statements/upload parses a real PDF statement', async () => {
  const form = new FormData();
  form.append(
    'file',
    new Blob([buildStatementPdf()], { type: 'application/pdf' }),
    'northwind-statement.pdf',
  );
  const result = await call('POST', '/api/statements/upload', { token: freshToken, body: form });
  expectStatus(result, 201, 'upload');
  assert.equal(result.data.statement.status, 'extracted');
  assert.equal(result.data.statement.summary.transactions.length, 12);
  assert.equal(result.data.statement.summary.totals.income, 6200);
  assert.equal(result.data.statement.summary.totals.expenses, 830.12);
  extracted = result.data.statement;

  const list = await call('GET', '/api/statements', { token: freshToken });
  expectStatus(list, 200, 'statement list');
  assert.equal(list.data.statements.length, 1);
  assert.equal(list.data.statements[0].transactionCount, 12);
});

await step('POST /api/statements/:id/confirm is idempotent and creates transactions', async () => {
  const review = extracted.summary.transactions.slice(0, 3).map((row) => ({
    date: row.date,
    description: row.description,
    amount: row.amount,
    type: row.type,
    category: row.category,
  }));
  const first = await call('POST', `/api/statements/${extracted.id}/confirm`, {
    token: freshToken,
    body: { transactions: review },
  });
  expectStatus(first, 201, 'confirm');
  assert.equal(first.data.inserted, 3);
  assert.equal(first.data.skipped, 0);
  assert.equal(first.data.statement.status, 'confirmed');

  const second = await call('POST', `/api/statements/${extracted.id}/confirm`, {
    token: freshToken,
    body: { transactions: review },
  });
  expectStatus(second, 200, 'confirm again');
  assert.equal(second.data.inserted, 0, 'duplicate rows inserted');
  assert.equal(second.data.skipped, 3);

  const detail = await call('GET', `/api/statements/${extracted.id}`, { token: freshToken });
  expectStatus(detail, 200, 'statement detail');
  assert.equal(detail.data.statement.status, 'confirmed');
  assert.equal(detail.data.statement.summary.confirmedCount, 3);
});

await step('GET /api/finance/dashboard reflects the confirmed statement', async () => {
  const result = await call('GET', '/api/finance/dashboard', { token: freshToken });
  expectStatus(result, 200, 'fresh dashboard');
  assert.equal(result.data.income.actual, 6200);
  assert.equal(result.data.income.estimate, 4200);
  assert.equal(result.data.income.total, 10400);
  assert.equal(result.data.expenses.actual, 270.76);
  assert.equal(result.data.expenses.estimate, 1400);
  assert.equal(result.data.expenses.total, 1670.76);
  assert.equal(result.data.expenses.basis, 'mixed');

  const yearly = await call('GET', '/api/finance/dashboard?period=this_year', { token: freshToken });
  expectStatus(yearly, 400, 'dashboard rejects a non-monthly period');
  assert.equal(yearly.data.error.code, 'request_error');
});

await step('GET /api/finance/dashboard returns seeded demo math', async () => {
  const result = await call('GET', '/api/finance/dashboard', { token: demoToken });
  expectStatus(result, 200, 'demo dashboard');
  const dashboard = result.data;
  assert.equal(dashboard.period.key, 'this_month');
  assert.equal(dashboard.income.actual, 6200);
  assert.equal(dashboard.income.estimate, 650);
  assert.equal(dashboard.income.total, 6850);
  assert.equal(dashboard.expenses.total, 3171.96);
  assert.equal(dashboard.available, 3358.04);
  assert.equal(dashboard.savings, 7350);
  assert.equal(dashboard.budget.limit, 3400);
  assert.equal(dashboard.budget.status, 'near_limit');
  assert.equal(dashboard.badges.income, 'ACTUAL · STATEMENT');
  assert.equal(dashboard.subscriptions.total, 37.97);
  assert.equal(dashboard.goals.length, 3);
  assert.ok(dashboard.insights.length >= 4, 'expected insight cards');
  assert.ok(dashboard.recentTransactions.length > 0, 'expected recent transactions');

  const shopping = dashboard.categories.find((row) => row.category === 'Shopping');
  assert.equal(shopping.status, 'over_budget');
  assert.equal(shopping.spent, 254.49);
  assert.equal(shopping.limit, 250);
  assert.equal(shopping.remaining, -4.49);

  const housing = dashboard.categories.find((row) => row.category === 'Housing');
  assert.equal(housing.percent, 97);
  assert.equal(housing.status, 'near_limit');
});

await step('Income CRUD keeps dashboard figures in sync', async () => {
  const created = await call('POST', '/api/finance/incomes', {
    token: demoToken,
    body: { source: 'Smoke gig', amount: 300, frequency: 'Weekly', isEstimate: true },
  });
  expectStatus(created, 201, 'income create');
  assert.equal(created.data.income.monthlyAmount, 1300);

  const patched = await call('PATCH', `/api/finance/incomes/${created.data.income.id}`, {
    token: demoToken,
    body: { amount: 400 },
  });
  expectStatus(patched, 200, 'income patch');
  assert.equal(patched.data.income.amount, 400);

  const dashboard = await call('GET', '/api/finance/dashboard', { token: demoToken });
  expectStatus(dashboard, 200, 'dashboard after income');
  assert.equal(dashboard.data.income.estimate, 2383.33);

  const removed = await call('DELETE', `/api/finance/incomes/${created.data.income.id}`, {
    token: demoToken,
  });
  expectStatus(removed, 200, 'income delete');
  assert.equal(removed.data.deleted, true);

  const after = await call('GET', '/api/finance/dashboard', { token: demoToken });
  assert.equal(after.data.income.estimate, 650);
});

await step('Transaction CRUD, filters and spending alerts', async () => {
  const created = await call('POST', '/api/finance/transactions', {
    token: demoToken,
    body: { type: 'expense', category: 'Groceries', amount: 50, description: 'Smoke test groceries', date: today },
  });
  expectStatus(created, 201, 'transaction create');
  assert.equal(created.data.transaction.amount, 50);
  assert.deepEqual(created.data.alerts.includes('Groceries:over_budget'), true);

  const filtered = await call('GET', '/api/finance/transactions?category=Groceries&period=this_month', {
    token: demoToken,
  });
  expectStatus(filtered, 200, 'transaction filter');
  assert.ok(filtered.data.transactions.some((row) => row.id === created.data.transaction.id));
  assert.ok(filtered.data.expenseTotal >= 559.11);

  const patched = await call('PATCH', `/api/finance/transactions/${created.data.transaction.id}`, {
    token: demoToken,
    body: { amount: 25, description: 'Smoke test groceries edited' },
  });
  expectStatus(patched, 200, 'transaction patch');
  assert.equal(patched.data.transaction.amount, 25);

  const removed = await call('DELETE', `/api/finance/transactions/${created.data.transaction.id}`, {
    token: demoToken,
  });
  expectStatus(removed, 200, 'transaction delete');

  const after = await call('GET', '/api/finance/transactions?category=Groceries&period=this_month', {
    token: demoToken,
  });
  assert.ok(!after.data.transactions.some((row) => row.id === created.data.transaction.id));

  const periodReports = await call('GET', '/api/finance/transactions?period=last_month', { token: demoToken });
  expectStatus(periodReports, 200, 'last month report');
  assert.ok(periodReports.data.transactions.length >= 8);
  assert.equal(periodReports.data.period.key, 'last_month');

  const page = await call('GET', '/api/finance/transactions?limit=1&offset=1', { token: demoToken });
  expectStatus(page, 200, 'transaction pagination');
  assert.equal(page.data.count, 1);
  assert.equal(page.data.limit, 1);
  assert.equal(page.data.offset, 1);
  assert.ok(page.data.total > 1, 'expected more than one row in the period');

  const full = await call('GET', '/api/finance/transactions?limit=500', { token: demoToken });
  assert.equal(page.data.expenseTotal, full.data.expenseTotal, 'page totals should cover the whole period');
  assert.equal(page.data.incomeTotal, full.data.incomeTotal);
});

await step('Budget upsert and delete', async () => {
  const upsert = await call('PUT', '/api/finance/budgets', {
    token: demoToken,
    body: { category: 'Entertainment', limitAmount: 250 },
  });
  expectStatus(upsert, 200, 'budget upsert');
  assert.equal(upsert.data.budget.limitAmount, 250);

  const list = await call('GET', '/api/finance/budgets', { token: demoToken });
  expectStatus(list, 200, 'budget list');
  assert.equal(list.data.overall.category, 'overall');
  assert.equal(list.data.budgets.find((row) => row.category === 'Entertainment').limitAmount, 250);

  const removed = await call('DELETE', '/api/finance/budgets/Entertainment', { token: demoToken });
  expectStatus(removed, 200, 'budget delete');
});

await step('Goal CRUD and progress', async () => {
  const created = await call('POST', '/api/finance/goals', {
    token: demoToken,
    body: { title: 'Smoke goal', targetAmount: 1000, currentAmount: 100, deadline: futureDate },
  });
  expectStatus(created, 201, 'goal create');
  assert.equal(created.data.goal.progress, 10);

  const patched = await call('PATCH', `/api/finance/goals/${created.data.goal.id}`, {
    token: demoToken,
    body: { currentAmount: 500 },
  });
  expectStatus(patched, 200, 'goal patch');
  assert.equal(patched.data.goal.progress, 50);

  const removed = await call('DELETE', `/api/finance/goals/${created.data.goal.id}`, { token: demoToken });
  expectStatus(removed, 200, 'goal delete');

  const list = await call('GET', '/api/finance/goals', { token: demoToken });
  assert.equal(list.data.goals.length, 3);
});

let threadId = '';

await step('Chat thread create, grounded replies and history', async () => {
  const created = await call('POST', '/api/chat/threads', { token: demoToken, body: {} });
  expectStatus(created, 201, 'thread create');
  assert.equal(created.data.thread.title, 'New conversation');
  threadId = created.data.thread.id;

  const rent = await call('POST', `/api/chat/threads/${threadId}/messages`, {
    token: demoToken,
    body: { content: 'How much did I spend on rent?' },
  });
  expectStatus(rent, 201, 'rent message');
  assert.equal(rent.data.reply.intent, 'spending');
  const rentText = rent.data.messages[1].content;
  assert.ok(rentText.includes('$1,850'), `reply should cite Housing spend: ${rentText}`);
  assert.ok(rentText.includes('97%'), `reply should cite the Housing budget share: ${rentText}`);
  assert.ok(!/undefined|NaN/.test(rentText), 'reply contains a broken figure');

  const afford = await call('POST', `/api/chat/threads/${threadId}/messages`, {
    token: demoToken,
    body: { content: 'Can I afford a $500 trip?' },
  });
  expectStatus(afford, 201, 'affordability message');
  assert.equal(afford.data.reply.intent, 'affordability');
  assert.equal(afford.data.reply.source, 'deterministic');
  const affordText = afford.data.messages[1].content;
  assert.ok(affordText.includes('$3,358.04'), `reply should cite available balance: ${affordText}`);
  assert.ok(affordText.includes('$2,858.04'), `reply should cite the remainder: ${affordText}`);
  assert.ok(!affordText.includes('undefined'), 'reply contains undefined');
  assert.equal(afford.data.thread.title, 'How much did I spend on rent?');

  const subs = await call('POST', `/api/chat/threads/${threadId}/messages`, {
    token: demoToken,
    body: { content: 'How much am I spending on subscriptions?' },
  });
  expectStatus(subs, 201, 'subscription message');
  assert.equal(subs.data.reply.intent, 'subscriptions');
  assert.ok(subs.data.messages[1].content.includes('$37.97'), subs.data.messages[1].content);

  const history = await call('GET', `/api/chat/threads/${threadId}/messages`, { token: demoToken });
  expectStatus(history, 200, 'message history');
  assert.equal(history.data.messages.length, 6);
  assert.equal(history.data.messages[1].metadata.intent, 'spending');
  assert.equal(history.data.messages[3].metadata.intent, 'affordability');

  const threads = await call('GET', '/api/chat/threads', { token: demoToken });
  expectStatus(threads, 200, 'thread list');
  const listed = threads.data.threads.find((row) => row.id === threadId);
  assert.equal(listed.messageCount, 6);
  assert.ok(listed.lastMessage.includes('subscriptions'));

  const removed = await call('DELETE', `/api/chat/threads/${threadId}`, { token: demoToken });
  expectStatus(removed, 200, 'thread delete');
  assert.equal(removed.data.messagesDeleted, 6);
});

await step('Notifications list, mark-read and preferences', async () => {
  const list = await call('GET', '/api/notifications', { token: demoToken });
  expectStatus(list, 200, 'notification list');
  const unread = list.data.notifications.find((row) => !row.isRead);
  assert.ok(unread, 'expected an unread notification');
  assert.ok(list.data.unreadCount >= 1);

  const read = await call('POST', `/api/notifications/${unread.id}/read`, { token: demoToken });
  expectStatus(read, 200, 'mark read');
  assert.equal(read.data.notification.isRead, true);

  const afterRead = await call('GET', '/api/notifications', { token: demoToken });
  assert.equal(afterRead.data.unreadCount, list.data.unreadCount - 1);

  const readAll = await call('POST', '/api/notifications/read-all', { token: demoToken });
  expectStatus(readAll, 200, 'read all');
  assert.equal(readAll.data.unreadCount, 0);

  const prefs = await call('GET', '/api/notifications/prefs', { token: demoToken });
  expectStatus(prefs, 200, 'prefs get');
  assert.equal(prefs.data.prefs.spendingAlerts, true);

  const updated = await call('PUT', '/api/notifications/prefs', {
    token: demoToken,
    body: { monthlySummary: false },
  });
  expectStatus(updated, 200, 'prefs put');
  assert.equal(updated.data.prefs.monthlySummary, false);

  const restored = await call('PUT', '/api/notifications/prefs', {
    token: demoToken,
    body: { monthlySummary: true },
  });
  assert.equal(restored.data.prefs.monthlySummary, true);
});

await step('Settings profile update and clear-history', async () => {
  const profile = await call('PUT', '/api/settings/profile', {
    token: demoToken,
    body: { name: 'Alex Morgan', occupation: 'Senior Product Designer' },
  });
  expectStatus(profile, 200, 'profile update');
  assert.equal(profile.data.user.profile.occupation, 'Senior Product Designer');

  const cleared = await call('POST', '/api/settings/clear-history', { token: demoToken });
  expectStatus(cleared, 200, 'clear history');
  assert.ok(cleared.data.threadsDeleted >= 1);
  assert.ok(cleared.data.messagesDeleted >= 2);

  const threads = await call('GET', '/api/chat/threads', { token: demoToken });
  expectStatus(threads, 200, 'threads after clear');
  assert.equal(threads.data.threads.length, 0);
});

await step('Unknown routes return a structured 404', async () => {
  const result = await call('GET', '/api/does-not-exist', { token: null });
  expectStatus(result, 404, 'not found');
  assert.equal(result.data.error.code, 'not_found');
});

await new Promise((resolve) => server.close(resolve));

await step('SQLite file persisted all data to disk', async () => {
  closeDatabase();
  assert.ok(fs.existsSync(DB_PATH), 'database file missing');
  assert.ok(fs.statSync(DB_PATH).size > 0, 'database file is empty');
  await openDatabase();
  assert.equal(all('SELECT COUNT(*) AS count FROM users')[0].count, 2);
  assert.ok(all('SELECT version FROM schema_migrations')[0].version >= 1);
});

closeDatabase();
fs.rmSync(databasePath, { force: true });

const failed = results.filter((row) => !row.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log('Failures:');
  for (const row of failed) console.log(`- ${row.label}: ${row.error}`);
  process.exitCode = 1;
}
