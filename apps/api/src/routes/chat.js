import { Router } from 'express';
import { all, get, now, run, tx, uid } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { ApiError } from '../middleware/errors.js';
import { parseJson } from '../utils/dto.js';
import { ah } from '../utils/http.js';
import { text } from '../utils/validate.js';
import { buildSnapshot } from '../services/financeEngine.js';
import { generateReply } from '../services/nemoAi.js';

const router = Router();
router.use(requireAuth);

const toMessageDTO = (row) => ({
  id: row.id,
  role: row.role,
  content: row.content,
  metadata: parseJson(row.metadata_json, null),
  createdAt: row.created_at,
});

const ownedThread = (id, userId) => {
  const row = get('SELECT * FROM chat_threads WHERE id = ? AND user_id = ?', [id, userId]);
  if (!row) throw new ApiError(404, 'Conversation not found', 'not_found');
  return row;
};

const threadDTO = (row) => ({
  id: row.id,
  title: row.title,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

router.get('/threads', (req, res) => {
  const threads = all('SELECT * FROM chat_threads WHERE user_id = ? ORDER BY updated_at DESC', [
    req.userId,
  ]).map((row) => {
    const last = get('SELECT content FROM chat_messages WHERE thread_id = ? ORDER BY rowid DESC LIMIT 1', [
      row.id,
    ]);
    const count = get('SELECT COUNT(*) AS count FROM chat_messages WHERE thread_id = ?', [row.id]).count;
    return { ...threadDTO(row), messageCount: count, lastMessage: last?.content ?? null };
  });
  res.json({ threads });
});

router.post('/threads', (req, res) => {
  const row = {
    id: uid(),
    user_id: req.userId,
    title: text(req.body?.title, 'Title', { max: 120, required: false }) ?? 'New conversation',
    created_at: now(),
    updated_at: now(),
  };
  run('INSERT INTO chat_threads (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [
    row.id,
    row.user_id,
    row.title,
    row.created_at,
    row.updated_at,
  ]);
  res.status(201).json({ thread: { ...threadDTO(row), messageCount: 0, lastMessage: null } });
});

router.delete('/threads/:id', (req, res) => {
  const thread = ownedThread(req.params.id, req.userId);
  const messages = get('SELECT COUNT(*) AS count FROM chat_messages WHERE thread_id = ?', [thread.id]).count;
  tx(() => {
    run('DELETE FROM chat_messages WHERE thread_id = ?', [thread.id]);
    run('DELETE FROM chat_threads WHERE id = ? AND user_id = ?', [thread.id, req.userId]);
  });
  res.json({ deleted: true, id: thread.id, messagesDeleted: messages });
});

router.get('/threads/:id/messages', (req, res) => {
  const thread = ownedThread(req.params.id, req.userId);
  const messages = all('SELECT * FROM chat_messages WHERE thread_id = ? ORDER BY rowid', [thread.id]);
  res.json({ thread: threadDTO(thread), messages: messages.map(toMessageDTO) });
});

router.post(
  '/threads/:id/messages',
  ah(async (req, res) => {
    const thread = ownedThread(req.params.id, req.userId);
    const content = text(req.body?.content, 'Message', { max: 2000 });

    const snapshot = buildSnapshot(req.userId, 'this_month');
    const history = all(
      'SELECT role, content FROM chat_messages WHERE thread_id = ? ORDER BY rowid DESC LIMIT 6',
      [thread.id],
    ).reverse();
    const reply = await generateReply({ snapshot, question: content, history });

    const userMessage = {
      id: uid(),
      thread_id: thread.id,
      role: 'user',
      content,
      metadata_json: null,
      created_at: now(),
    };
    const assistantMessage = {
      id: uid(),
      thread_id: thread.id,
      role: 'assistant',
      content: reply.text,
      metadata_json: JSON.stringify({
        intent: reply.intent,
        source: reply.source,
        numbers: reply.numbers,
        suggestions: reply.suggestions,
      }),
      created_at: now(),
    };

    const title = thread.title === 'New conversation' ? content.slice(0, 60) : thread.title;
    tx(() => {
      run(
        'INSERT INTO chat_messages (id, thread_id, role, content, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [userMessage.id, thread.id, userMessage.role, userMessage.content, null, userMessage.created_at],
      );
      run(
        'INSERT INTO chat_messages (id, thread_id, role, content, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [
          assistantMessage.id,
          thread.id,
          assistantMessage.role,
          assistantMessage.content,
          assistantMessage.metadata_json,
          assistantMessage.created_at,
        ],
      );
      run('UPDATE chat_threads SET title = ?, updated_at = ? WHERE id = ?', [title, now(), thread.id]);
    });

    res.status(201).json({
      thread: { ...threadDTO(ownedThread(thread.id, req.userId)) },
      messages: [toMessageDTO(userMessage), toMessageDTO(assistantMessage)],
      reply: { intent: reply.intent, source: reply.source, suggestions: reply.suggestions },
    });
  }),
);

export default router;
