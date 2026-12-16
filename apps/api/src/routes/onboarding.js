import { Router } from 'express';
import { get, now, run, tx, uid } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { toProfileDTO } from '../utils/dto.js';
import { integer, text } from '../utils/validate.js';
import { applyProfilePatch, ensureProfile } from '../services/profile.js';
import { ensurePrefs, createNotification } from '../services/notifications.js';

const router = Router();
router.use(requireAuth);

const payload = (profileRow) => ({
  profile: toProfileDTO(profileRow),
  step: profileRow.onboarding_step ?? 1,
  completed: Boolean(profileRow.onboarding_completed),
});

router.get('/', (req, res) => {
  res.json(payload(ensureProfile(req.userId)));
});

router.post('/save', (req, res) => {
  ensureProfile(req.userId);
  const step = integer(req.body?.step, 'Step', { min: 1, max: 6, fallback: undefined });
  const profile = applyProfilePatch(req.userId, req.body ?? {});
  if (step !== undefined) {
    run('UPDATE financial_profiles SET onboarding_step = ?, updated_at = ? WHERE user_id = ?', [
      Math.max(step, profile.onboarding_step ?? 1),
      now(),
      req.userId,
    ]);
  }
  res.json(payload(get('SELECT * FROM financial_profiles WHERE user_id = ?', [req.userId])));
});

router.post('/complete', (req, res) => {
  const profile = ensureProfile(req.userId);
  let incomeCreated = false;

  tx(() => {
    run(
      'UPDATE financial_profiles SET onboarding_completed = 1, onboarding_step = 6, updated_at = ? WHERE user_id = ?',
      [now(), req.userId],
    );

    const hasIncome = get('SELECT COUNT(*) AS count FROM incomes WHERE user_id = ?', [req.userId]).count > 0;
    if (!hasIncome && Number(profile.monthly_income ?? 0) > 0) {
      run(
        'INSERT INTO incomes (id, user_id, source, amount, frequency, is_estimate, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)',
        [
          uid(),
          req.userId,
          text(profile.income_source, 'Income source', { max: 80, required: false }) ?? 'Primary income',
          Number(profile.monthly_income),
          'Monthly',
          now(),
        ],
      );
      incomeCreated = true;
    }

    ensurePrefs(req.userId);
    createNotification(req.userId, {
      type: 'welcome',
      title: 'Your money plan is live',
      body: 'Nemo will keep your dashboard and budgets in sync from here. Ask a question any time.',
      targetRoute: '/nemo',
      dedupe: true,
    });
  });

  const updated = get('SELECT * FROM financial_profiles WHERE user_id = ?', [req.userId]);
  res.json({ ...payload(updated), incomeCreated });
});

export default router;
