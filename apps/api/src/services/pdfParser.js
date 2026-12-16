import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import { ApiError } from '../middleware/errors.js';
import { toCents, toDollars } from '../utils/money.js';
import { normalizeDate } from '../utils/period.js';

const MAX_TRANSACTIONS = 500;
const MIN_TEXT_LENGTH = 20;

const CATEGORY_RULES = [
  { category: 'Income', pattern: /payroll|salary|direct dep|deposit|refund|interest paid|transfer in|zelle from|venmo from|wire from|payment received/i },
  { category: 'Housing', pattern: /rent|mortgage|landlord|property mgmt|hoa/i },
  { category: 'Subscriptions', pattern: /netflix|spotify|hulu|disney|icloud|apple\.com|adobe|dropbox|youtube|membership/i },
  { category: 'Groceries', pattern: /whole foods|trader joe|safeway|kroger|grocery|market|aldi|costco|instacart/i },
  { category: 'Utilities', pattern: /power|electric|water bill|internet|comcast|xfinity|at&t|verizon|utility|gas company/i },
  { category: 'Transportation', pattern: /shell|chevron|exxon|fuel|\bgas\b|uber|lyft|metro|transit|parking|toll|airline|delta|united/i },
  { category: 'Healthcare', pattern: /pharmacy|cvs|walgreens|clinic|medical|dental|hospital|health/i },
  { category: 'Shopping', pattern: /amazon|target|walmart|uniqlo|nike|best buy|etsy|store|shop/i },
  { category: 'Entertainment', pattern: /cinema|movie|theater|restaurant|doordash|grubhub|starbucks|coffee|concert|steam|bar\b/i },
];

const DATE_PREFIX = /^(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)\s+/;
const AMOUNT_SUFFIX = /(\(?\$?-?\d{1,3}(?:,\d{3})*\.\d{2}\)?)\s*(CR|DR|DB)?\s*$/i;

const unreadable = (message) => new ApiError(422, message, 'statement_unreadable');

const categoryFor = (description) =>
  CATEGORY_RULES.find((rule) => rule.pattern.test(description))?.category ?? 'Other';

function parseAmount(raw, marker) {
  const negative = raw.startsWith('(') || raw.startsWith('-') || /^DR$/i.test(marker ?? '');
  const cents = toCents(raw.replace(/[()$]/g, ''));
  if (cents === null) return null;
  return negative ? -Math.abs(cents) : cents;
}

function toTransaction(line) {
  const dateMatch = line.match(DATE_PREFIX);
  if (!dateMatch) return null;
  const date = normalizeDate(dateMatch[1]);
  if (!date) return null;
  const rest = line.slice(dateMatch[0].length).trim();
  const amountMatch = rest.match(AMOUNT_SUFFIX);
  if (!amountMatch) return null;
  const amount = parseAmount(amountMatch[1], amountMatch[2]);
  if (!amount) return null;
  const description = rest.slice(0, amountMatch.index).replace(/\s{2,}/g, ' ').trim();
  if (description.length < 2) return null;
  const category = categoryFor(description);
  const credit = /^CR$/i.test(amountMatch[2] ?? '');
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
  const transactions = [];
  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line || !DATE_PREFIX.test(line)) continue;
    const transaction = toTransaction(line);
    if (transaction) transactions.push(transaction);
  }
  return transactions;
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

  const allTransactions = extractTransactions(text);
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
