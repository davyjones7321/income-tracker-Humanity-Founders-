import { Router } from 'express';
import { all, get, now, run, tx } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { ApiError } from '../middleware/errors.js';
import { toProfileDTO, toUserDTO } from '../utils/dto.js';
import { ah } from '../utils/http.js';
import { email as parseEmail, text } from '../utils/validate.js';
import { applyProfilePatch, ensureProfile } from '../services/profile.js';

const router = Router();
router.use(requireAuth);

router.put(
  '/profile',
  ah(async (req, res) => {
    const user = get('SELECT * FROM users WHERE id = ?', [req.userId]);
    if (!user) throw new ApiError(401, 'Sign in to continue', 'unauthorized');

    const name = req.body?.name === undefined ? user.name : text(req.body.name, 'Name', { max: 80 });
    const email = req.body?.email === undefined ? user.email : parseEmail(req.body.email);
    if (email !== user.email) {
      const taken = get('SELECT id FROM users WHERE email = ? AND id <> ?', [email, req.userId]);
      if (taken) throw new ApiError(409, 'An account with that email already exists', 'email_taken');
    }

    tx(() => {
      run('UPDATE users SET name = ?, email = ? WHERE id = ?', [name, email, req.userId]);
      applyProfilePatch(req.userId, req.body ?? {});
    });

    const updated = get('SELECT * FROM users WHERE id = ?', [req.userId]);
    res.json({ user: toUserDTO(updated, ensureProfile(req.userId)) });
  }),
);

router.post('/clear-history', (req, res) => {
  const threads = all('SELECT id FROM chat_threads WHERE user_id = ?', [req.userId]);
  const threadIds = threads.map((row) => row.id);
  const messages = threadIds.length
    ? get(
        `SELECT COUNT(*) AS count FROM chat_messages WHERE thread_id IN (${threadIds.map(() => '?').join(', ')})`,
        threadIds,
      ).count
    : 0;

  tx(() => {
    for (const id of threadIds) run('DELETE FROM chat_messages WHERE thread_id = ?', [id]);
    run('DELETE FROM chat_threads WHERE user_id = ?', [req.userId]);
  });

  res.json({ cleared: true, threadsDeleted: threadIds.length, messagesDeleted: messages, clearedAt: now() });
});

router.get('/profile', (req, res) => {
  res.json({ profile: toProfileDTO(ensureProfile(req.userId)) });
});

export default router;
