import { all, get, now, run, uid } from '../db/database.js';
import { formatUSD } from '../utils/money.js';
import { periodRange } from '../utils/period.js';

export function ensurePrefs(userId) {
  const existing = get('SELECT * FROM notification_prefs WHERE user_id = ?', [userId]);
  if (existing) return existing;
  run(
    'INSERT INTO notification_prefs (user_id, budget_reminders, goal_reminders, spending_alerts, monthly_summary) VALUES (?, 1, 1, 1, 1)',
    [userId],
  );
  return get('SELECT * FROM notification_prefs WHERE user_id = ?', [userId]);
}

export function createNotification(userId, { type, title, body, targetRoute = '/home', isRead = 0, dedupe = false }) {
  if (dedupe) {
    const duplicate = get(
      'SELECT id FROM notifications WHERE user_id = ? AND title = ? AND created_at >= ?',
      [userId, title, `${periodRange('this_month').start}T00:00:00`],
    );
    if (duplicate) return false;
  }
  run(
    'INSERT INTO notifications (id, user_id, type, title, body, target_route, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [uid(), userId, type, title, body, targetRoute, isRead, now()],
  );
  return true;
}

export function syncSpendingAlerts(userId) {
  const prefs = ensurePrefs(userId);
  if (!prefs.spending_alerts) return [];

  const monthStart = periodRange('this_month').start;
  const spending = all(
    `SELECT category, SUM(amount) AS spent FROM transactions
     WHERE user_id = ? AND type = 'expense' AND date >= ? GROUP BY category`,
    [userId, monthStart],
  );
  const budgets = all("SELECT * FROM budgets WHERE user_id = ? AND category <> 'overall'", [userId]);
  const spentByCategory = new Map(spending.map((row) => [row.category, Number(row.spent)]));
  const created = [];

  for (const budget of budgets) {
    const spent = spentByCategory.get(budget.category) ?? 0;
    if (!budget.limit_amount) continue;
    if (spent > budget.limit_amount) {
      const added = createNotification(userId, {
        type: 'spending_alert',
        title: `${budget.category} is over budget`,
        body: `You have spent ${formatUSD(spent)} of your ${formatUSD(budget.limit_amount)} ${budget.category} budget this month.`,
        targetRoute: '/money?tab=budget',
        dedupe: true,
      });
      if (added) created.push(`${budget.category}:over_budget`);
    } else if (spent >= budget.limit_amount * 0.8) {
      const added = createNotification(userId, {
        type: 'spending_alert',
        title: `${budget.category} is close to its limit`,
        body: `${Math.round((spent / budget.limit_amount) * 100)}% of your ${formatUSD(budget.limit_amount)} ${budget.category} budget is used.`,
        targetRoute: '/money?tab=budget',
        dedupe: true,
      });
      if (added) created.push(`${budget.category}:near_limit`);
    }
  }

  return created;
}
