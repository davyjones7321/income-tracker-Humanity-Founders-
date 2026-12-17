import { Router } from 'express';
import multer from 'multer';
import { all, get, now, run, tx, uid } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { ApiError } from '../middleware/errors.js';
import { toStatementDTO, toTransactionDTO } from '../utils/dto.js';
import { ah } from '../utils/http.js';
import { cents, dateValue, oneOf, text } from '../utils/validate.js';
import { ALL_CATEGORIES, INCOME_CATEGORY } from '../utils/constants.js';
import { parseStatement } from '../services/pdfParser.js';
import { syncSpendingAlerts } from '../services/notifications.js';

const router = Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    const isPdf =
      file.mimetype === 'application/pdf' ||
      file.mimetype === 'application/x-pdf' ||
      file.mimetype === 'application/octet-stream' ||
      /\.pdf$/i.test(file.originalname || '');
    callback(isPdf ? null : new ApiError(400, 'Upload a PDF bank statement.', 'invalid_file_type'), isPdf);
  },
});

const ownedStatement = (id, userId) => {
  const row = get('SELECT * FROM statements WHERE id = ? AND user_id = ?', [id, userId]);
  if (!row) throw new ApiError(404, 'Statement not found', 'not_found');
  return row;
};

router.post(
  '/upload',
  (req, res, next) => {
    if (req.is('application/json')) return next();
    return upload.single('file')(req, res, next);
  },
  ah(async (req, res) => {
    let buffer = req.file?.buffer ?? null;
    let filename = req.file?.originalname || 'statement.pdf';

    if (!buffer && req.body?.dataBase64) {
      buffer = Buffer.from(String(req.body.dataBase64), 'base64');
      filename = String(req.body.filename || 'statement.pdf');
    }

    if (!buffer || buffer.length === 0) {
      throw new ApiError(400, 'Attach a PDF bank statement in the file field', 'missing_file');
    }

    const statementId = uid();
    run(
      'INSERT INTO statements (id, user_id, filename, status, summary_json, error_message, created_at) VALUES (?, ?, ?, ?, NULL, NULL, ?)',
      [statementId, req.userId, filename, 'processing', now()],
    );

    try {
      const summary = await parseStatement(buffer, filename);
      run('UPDATE statements SET status = ?, summary_json = ? WHERE id = ?', [
        'extracted',
        JSON.stringify(summary),
        statementId,
      ]);
      res.status(201).json({ statement: toStatementDTO(ownedStatement(statementId, req.userId)) });
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'We could not process that statement.';
      run('UPDATE statements SET status = ?, error_message = ? WHERE id = ?', ['failed', message, statementId]);
      if (error instanceof ApiError) throw error;
      throw new ApiError(422, message, 'statement_unreadable');
    }
  }),
);

router.get('/', (req, res) => {
  const statements = all(
    'SELECT * FROM statements WHERE user_id = ? ORDER BY created_at DESC',
    [req.userId],
  ).map((row) => {
    const summary = toStatementDTO(row).summary;
    return {
      id: row.id,
      filename: row.filename,
      status: row.status,
      errorMessage: row.error_message,
      createdAt: row.created_at,
      totals: summary?.totals ?? null,
      period: summary?.period ?? null,
      transactionCount: summary?.transactions?.length ?? 0,
    };
  });
  res.json({ statements });
});

router.get('/:id', (req, res) => {
  res.json({ statement: toStatementDTO(ownedStatement(req.params.id, req.userId)) });
});

router.post('/:id/confirm', (req, res) => {
  const statement = ownedStatement(req.params.id, req.userId);
  const submitted = req.body?.transactions;
  if (!Array.isArray(submitted) || submitted.length === 0) {
    throw new ApiError(400, 'Send at least one reviewed transaction', 'empty_review');
  }

  const reviewed = submitted.map((row, index) => {
    const label = `Transaction ${index + 1}`;
    const type = oneOf(row?.type, ['income', 'expense'], `${label} type`);
    const category = oneOf(
      row?.category ?? (type === 'income' ? INCOME_CATEGORY : 'Other'),
      ALL_CATEGORIES,
      `${label} category`,
    );
    if (type === 'income' && category !== INCOME_CATEGORY) {
      throw new ApiError(400, `${label} category must be Income for income transactions`);
    }
    return {
      type,
      category,
      amount: cents(row?.amount, `${label} amount`, { allowZero: false }),
      description: text(row?.description, `${label} description`, { max: 200 }),
      date: dateValue(row?.date, `${label} date`),
    };
  });

  const inserted = [];
  let skipped = 0;

  tx(() => {
    for (const row of reviewed) {
      const duplicate = get(
        'SELECT id FROM transactions WHERE user_id = ? AND date = ? AND amount = ? AND description = ? AND type = ?',
        [req.userId, row.date, row.amount, row.description, row.type],
      );
      if (duplicate) {
        skipped += 1;
        continue;
      }
      const id = uid();
      run(
        'INSERT INTO transactions (id, user_id, type, category, amount, description, date, source, statement_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [id, req.userId, row.type, row.category, row.amount, row.description, row.date, 'statement', statement.id, now()],
      );
      inserted.push(id);
    }

    const summary = toStatementDTO(statement).summary ?? {};
    const confirmedCount = get('SELECT COUNT(*) AS count FROM transactions WHERE statement_id = ?', [
      statement.id,
    ]).count;
    run('UPDATE statements SET status = ?, summary_json = ? WHERE id = ?', [
      'confirmed',
      JSON.stringify({ ...summary, confirmedCount, lastRunSkipped: skipped, confirmedAt: now() }),
      statement.id,
    ]);
  });

  syncSpendingAlerts(req.userId);

  const transactions = inserted.length
    ? all(
        `SELECT * FROM transactions WHERE id IN (${inserted.map(() => '?').join(', ')}) ORDER BY date DESC`,
        inserted,
      )
    : [];

  res.status(inserted.length ? 201 : 200).json({
    statement: toStatementDTO(ownedStatement(statement.id, req.userId)),
    inserted: inserted.length,
    skipped,
    transactions: transactions.map(toTransactionDTO),
  });
});

export default router;
