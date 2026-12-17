import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import { ApiError } from '../middleware/errors.js';
import { toCents, toDollars } from '../utils/money.js';
import { normalizeDate } from '../utils/period.js';

const MAX_TRANSACTIONS = 500;
const MIN_TEXT_LENGTH = 20;

const CATEGORY_RULES = [
  { category: 'Income', pattern: /payroll|salary|direct dep|deposit|refund|interest paid|transfer in|zelle.*from|venmo.*from|wire.*from|payment received/i },
  { category: 'Housing', pattern: /rent|mortgage|landlord|property mgmt|hoa/i },
  { category: 'Subscriptions', pattern: /netflix|spotify|hulu|disney|icloud|apple\.com|adobe|dropbox|youtube|membership/i },
  { category: 'Groceries', pattern: /whole foods|trader joe|safeway|kroger|grocery|market|aldi|costco|instacart/i },
  { category: 'Utilities', pattern: /power|electric|water bill|internet|comcast|xfinity|at&t|verizon|utility|gas company/i },
  { category: 'Transportation', pattern: /shell|chevron|exxon|fuel|\bgas\b|uber|lyft|metro|transit|parking|toll|airline|delta|united/i },
  { category: 'Healthcare', pattern: /pharmacy|cvs|walgreens|clinic|medical|dental|hospital|health/i },
  { category: 'Shopping', pattern: /amazon|target|walmart|uniqlo|nike|best buy|etsy|store|shop/i },
  { category: 'Entertainment', pattern: /cinema|movie|theater|restaurant|doordash|grubhub|starbucks|coffee|concert|steam|bar\b/i },
];

const MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

const DATE_PREFIX = /^(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|\d{1,2}[\s-][A-Za-z]{3,9}(?:[\s,-]+\d{2,4})?|[A-Za-z]{3,9}\s+\d{1,2}(?:,?\s+\d{2,4})?)(?:\s+|$)/;
const AMOUNT_TOKEN = /(\(?[+-]?\$?-?\d{1,3}(?:,\d{3})*\.\d{2}\)?|\(?[+-]?\$?-?\d+\.\d{2}\)?)\s*(CR|DR|DB)?/i;
const TRAILING_TWO_AMOUNTS = new RegExp(`(${AMOUNT_TOKEN.source})\\s+(${AMOUNT_TOKEN.source})\\s*$`, 'i');
const AMOUNT_SUFFIX = new RegExp(`(${AMOUNT_TOKEN.source})\\s*$`, 'i');
const SUMMARY_LINE = /\b(opening balance|closing balance|beginning balance|ending balance|previous balance|new balance|total deposits|total withdrawals|statement period|account summary|page \d+ of \d+)\b/i;

const unreadable = (message) => new ApiError(422, message, 'statement_unreadable');

const categoryFor = (description) =>
  CATEGORY_RULES.find((rule) => rule.pattern.test(description))?.category ?? 'Other';

function parseStatementDate(raw) {
  const cleaned = String(raw ?? '').trim().replace(/,/g, '');
  let m = cleaned.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,9})(?:[\s-]+(\d{2,4}))?$/);
  if (m) {
    const month = MONTHS[m[2].toLowerCase()];
    if (!month) return null;
    const day = Number(m[1]);
    const year = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : new Date().getFullYear();
    return normalizeDate(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  }
  m = cleaned.match(/^([A-Za-z]{3,9})\s+(\d{1,2})(?:\s+(\d{2,4}))?$/);
  if (m) {
    const month = MONTHS[m[1].toLowerCase()];
    if (!month) return null;
    const day = Number(m[2]);
    const year = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : new Date().getFullYear();
    return normalizeDate(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  }
  return normalizeDate(raw);
}

function parseAmount(raw, marker) {
  const negative = raw.startsWith('(') || raw.startsWith('-') || /^DR|DB$/i.test(marker ?? '');
  const cents = toCents(raw.replace(/[()$+]/g, ''));
  if (cents === null) return null;
  return negative ? -Math.abs(cents) : cents;
}

function toTransaction(line) {
  if (SUMMARY_LINE.test(line)) return null;
  const dateMatch = line.match(DATE_PREFIX);
  if (!dateMatch) return null;
  const date = parseStatementDate(dateMatch[1]);
  if (!date) return null;
  const rest = line.slice(dateMatch[0].length).trim();
  if (!rest) return null;

  let amountRaw = null;
  let marker = null;
  let cutIndex = -1;

  // Handle "DESCRIPTION  AMOUNT  RUNNING_BALANCE" rows by taking the transaction amount, not the balance.
  const twoMatch = rest.match(TRAILING_TWO_AMOUNTS);
  if (twoMatch) {
    amountRaw = twoMatch[2];
    marker = twoMatch[3];
    cutIndex = twoMatch.index;
  } else {
    const oneMatch = rest.match(AMOUNT_SUFFIX);
    if (!oneMatch) return null;
    amountRaw = oneMatch[2];
    marker = oneMatch[3];
    cutIndex = oneMatch.index;
  }

  const amount = parseAmount(amountRaw, marker);
  if (!amount) return null;
  const description = rest.slice(0, cutIndex).replace(/\s{2,}/g, ' ').trim();
  if (description.length < 2) return null;
  const category = categoryFor(description);
  const credit = /^CR$/i.test(marker ?? '') || amountRaw.startsWith('+');
  const isIncome = credit || (amount > 0 && category === 'Income');
  return {
    date,
    description,
    amount: Math.abs(amount),
    type: isIncome ? 'income' : 'expense',
    category: isIncome ? 'Income' : category,
  };
}

export function extractTransactions(text) {
  const rawLines = String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  // Stitch lines where a date appears alone or without an amount on its own line.
  const lines = [];
  for (let i = 0; i < rawLines.length; i += 1) {
    const cur = rawLines[i];
    if (DATE_PREFIX.test(cur) && !AMOUNT_SUFFIX.test(cur) && i + 1 < rawLines.length && !DATE_PREFIX.test(rawLines[i + 1])) {
      lines.push(`${cur} ${rawLines[i + 1]}`);
      i += 1;
    } else {
      lines.push(cur);
    }
  }

  const transactions = [];
  for (const line of lines) {
    if (!DATE_PREFIX.test(line)) continue;
    const transaction = toTransaction(line);
    if (transaction) transactions.push(transaction);
  }
  return transactions;
}

async function extractWithAi(text) {
  const apiKey = process.env.AI_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) return [];
  const endpoint = `${(process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: process.env.AI_MODEL || 'gpt-4o-mini',
        temperature: 0,
        messages: [
          {
            role: 'system',
            content:
              'Extract bank/card statement transactions from the text. Return ONLY a JSON array of objects with keys: date (YYYY-MM-DD), description (string), amount (positive number), type ("income" or "expense"). Ignore opening/closing balances and summary totals. Return [] if none.',
          },
          { role: 'user', content: text.slice(0, 12000) },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return [];
    const payload = await response.json();
    const raw = payload?.choices?.[0]?.message?.content?.trim() ?? '';
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return [];
    const parsed = JSON.parse(jsonMatch[0]);
    if (!Array.isArray(parsed)) return [];
    const results = [];
    for (const row of parsed) {
      const date = parseStatementDate(row?.date);
      const amount = toCents(row?.amount);
      const description = String(row?.description ?? '').trim();
      if (!date || !amount || description.length < 2) continue;
      const category = categoryFor(description);
      const isIncome = row?.type === 'income' || category === 'Income';
      results.push({
        date,
        description: description.slice(0, 120),
        amount: Math.abs(amount),
        type: isIncome ? 'income' : 'expense',
        category: isIncome ? 'Income' : category,
      });
    }
    return results;
  } catch {
    return [];
  }
}

export async function parseStatement(buffer, filename = 'statement.pdf') {
  if (!buffer?.length) throw unreadable('That file is empty. Upload a PDF bank statement.');

  let text = '';
  try {
    const bytes = new Uint8Array(buffer.byteLength ?? buffer.length);
    bytes.set(buffer);
    const parsed = await pdfParse(bytes.buffer);
    text = parsed.text ?? '';
  } catch {
    throw unreadable('We could not read that PDF. It may be encrypted, image-only, or corrupted.');
  }
  if (text.trim().length < MIN_TEXT_LENGTH) {
    throw unreadable('That PDF has no readable text. Export the statement directly from your bank and try again.');
  }

  let allTransactions = extractTransactions(text);
  if (!allTransactions.length) {
    allTransactions = await extractWithAi(text);
  }
  if (!allTransactions.length) {
    throw unreadable('We found no transactions in that PDF. Make sure it is a bank or card statement.');
  }

  const transactions = allTransactions.slice(0, MAX_TRANSACTIONS);
  const dates = transactions.map((row) => row.date).sort();
  const totals = transactions.reduce(
    (accumulator, row) => {
      if (row.type === 'income') accumulator.incomeCents += row.amount;
      else accumulator.expenseCents += row.amount;
      return accumulator;
    },
    { incomeCents: 0, expenseCents: 0 },
  );

  const byCategory = new Map();
  for (const row of transactions) {
    const entry = byCategory.get(row.category) ?? { category: row.category, count: 0, totalCents: 0 };
    entry.count += 1;
    entry.totalCents += row.amount;
    byCategory.set(row.category, entry);
  }

  const warnings = [];
  if (allTransactions.length > MAX_TRANSACTIONS) {
    warnings.push(`Only the first ${MAX_TRANSACTIONS} transactions were extracted from ${filename}.`);
  }
  if (!totals.expenseCents) warnings.push('No expenses were detected. Check the review list before confirming.');

  return {
    filename,
    transactions: transactions.map((row) => ({ ...row, amount: toDollars(row.amount) })),
    totals: {
      income: toDollars(totals.incomeCents),
      expenses: toDollars(totals.expenseCents),
      count: transactions.length,
    },
    period: { start: dates[0] ?? null, end: dates.at(-1) ?? null },
    categories: [...byCategory.values()]
      .sort((a, b) => b.totalCents - a.totalCents)
      .map((row) => ({ category: row.category, count: row.count, total: toDollars(row.totalCents) })),
    warnings,
  };
}
