import { Router } from 'express';
import { all, get, run } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { ApiError } from '../middleware/errors.js';
import { flag } from '../utils/validate.js';
import { ensurePrefs } from '../services/notifications.js';

const router = Router();
router.use(requireAuth);

const toNotificationDTO = (row) => ({
  id: row.id,
  type: row.type,
  title: row.title,
  body: row.body,
  targetRoute: row.target_route,
  isRead: Boolean(row.is_read),
  createdAt: row.created_at,
});

const toPrefsDTO = (row) => ({
  budgetReminders: Boolean(row.budget_reminders),
  goalReminders: Boolean(row.goal_reminders),
  spendingAlerts: Boolean(row.spending_alerts),
  monthlySummary: Boolean(row.monthly_summary),
});

const PREFS_COLUMNS = {
  budgetReminders: 'budget_reminders',
  goalReminders: 'goal_reminders',
  spendingAlerts: 'spending_alerts',
  monthlySummary: 'monthly_summary',
};

router.get('/', (req, res) => {
  const rows = all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, rowid DESC', [
    req.userId,
  ]);
  res.json({
    notifications: rows.map(toNotificationDTO),
    unreadCount: rows.filter((row) => !row.is_read).length,
  });
});

router.post('/read-all', (req, res) => {
  run('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [req.userId]);
  res.json({ unreadCount: 0 });
});

router.post('/:id/read', (req, res) => {
  const row = get('SELECT * FROM notifications WHERE id = ? AND user_id = ?', [req.params.id, req.userId]);
  if (!row) throw new ApiError(404, 'Notification not found', 'not_found');
  run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [row.id, req.userId]);
  res.json({ notification: toNotificationDTO({ ...row, is_read: 1 }) });
});

router.get('/prefs', (req, res) => {
  res.json({ prefs: toPrefsDTO(ensurePrefs(req.userId)) });
});

router.put('/prefs', (req, res) => {
  ensurePrefs(req.userId);
  const assignments = [];
  const values = [];
  for (const [field, column] of Object.entries(PREFS_COLUMNS)) {
    if (req.body?.[field] === undefined) continue;
    assignments.push(`${column} = ?`);
    values.push(flag(req.body[field]));
  }
  if (!assignments.length) throw new ApiError(400, 'Send at least one notification preference');
  run(`UPDATE notification_prefs SET ${assignments.join(', ')} WHERE user_id = ?`, [...values, req.userId]);
  res.json({ prefs: toPrefsDTO(ensurePrefs(req.userId)) });
});

export default router;
