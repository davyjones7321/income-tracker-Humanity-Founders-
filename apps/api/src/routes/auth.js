import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { DEMO_EMAIL } from '../utils/constants.js';
import { get, now, run, tx, uid } from '../db/database.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { ApiError } from '../middleware/errors.js';
import { ah } from '../utils/http.js';
import { toUserDTO } from '../utils/dto.js';
import { email as parseEmail, password as parsePassword, text } from '../utils/validate.js';

const router = Router();

const profileFor = (userId) => get('SELECT * FROM financial_profiles WHERE user_id = ?', [userId]);

const authPayload = (user) => ({
  token: signToken(user.id),
  user: toUserDTO(user, profileFor(user.id)),
});

router.post(
  '/register',
  ah(async (req, res) => {
    const name = text(req.body?.name, 'Name', { max: 80 });
    const email = parseEmail(req.body?.email);
    const password = parsePassword(req.body?.password);

    if (get('SELECT id FROM users WHERE email = ?', [email])) {
      throw new ApiError(409, 'An account with that email already exists', 'email_taken');
    }

    const user = {
      id: uid(),
      name,
      email,
      password_hash: await bcrypt.hash(password, 10),
      created_at: now(),
    };

    tx(() => {
      run('INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)', [
        user.id,
        user.name,
        user.email,
        user.password_hash,
        user.created_at,
      ]);
      run(
        'INSERT INTO financial_profiles (user_id, pay_frequency, onboarding_step, onboarding_completed, updated_at) VALUES (?, ?, 1, 0, ?)',
        [user.id, 'Monthly', now()],
      );
      run(
        'INSERT INTO notification_prefs (user_id, budget_reminders, goal_reminders, spending_alerts, monthly_summary) VALUES (?, 1, 1, 1, 1)',
        [user.id],
      );
    });

    res.status(201).json(authPayload(user));
  }),
);

router.post(
  '/login',
  ah(async (req, res) => {
    const email = parseEmail(req.body?.email);
    const password = String(req.body?.password ?? '');
    const user = get('SELECT * FROM users WHERE email = ?', [email]);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      throw new ApiError(401, 'Email or password is incorrect', 'invalid_credentials');
    }
    res.json(authPayload(user));
  }),
);

router.post('/demo', (req, res) => {
  const user = get('SELECT * FROM users WHERE email = ?', [DEMO_EMAIL]);
  if (!user) throw new ApiError(404, 'The demo profile is unavailable. Restart the API to reseed it.', 'demo_missing');
  res.json(authPayload(user));
});

router.get('/me', requireAuth, (req, res) => {
  const user = get('SELECT * FROM users WHERE id = ?', [req.userId]);
  if (!user) throw new ApiError(401, 'Sign in to continue', 'unauthorized');
  res.json({ user: toUserDTO(user, profileFor(user.id)) });
});

export default router;
