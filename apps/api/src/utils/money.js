export function toCents(value) {
  if (value === null || value === undefined || value === '') return null;
  const raw = typeof value === 'string' ? value.replace(/[$,\s]/g, '') : value;
  const amount = Number(raw);
  if (!Number.isFinite(amount)) return null;
  return Math.round(amount * 100);
}

export const toDollars = (cents) => Math.round(Number(cents ?? 0)) / 100;

export function formatUSD(cents) {
  const dollars = Number(cents ?? 0) / 100;
  return dollars.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: Number.isInteger(dollars) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

export const sumCents = (rows, key = 'amount') =>
  rows.reduce((total, row) => total + Number(row[key] ?? 0), 0);
