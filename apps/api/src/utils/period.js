const pad = (value) => String(value).padStart(2, '0');

export const toDateString = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const today = () => toDateString(new Date());

const monthBounds = (offset) => {
  const now = new Date();
  return {
    start: toDateString(new Date(now.getFullYear(), now.getMonth() + offset, 1)),
    end: toDateString(new Date(now.getFullYear(), now.getMonth() + offset + 1, 0)),
  };
};

export const PERIODS = ['this_month', 'last_month', 'this_year', 'all'];
export const MONTHLY_PERIODS = ['this_month', 'last_month'];

export function periodRange(period = 'this_month') {
  const year = new Date().getFullYear();
  switch (period) {
    case 'last_month':
      return { key: period, label: 'Last month', ...monthBounds(-1) };
    case 'this_year':
      return { key: period, label: 'This year', start: `${year}-01-01`, end: `${year}-12-31` };
    case 'all':
      return { key: period, label: 'All time', start: '0000-01-01', end: '9999-12-31' };
    default:
      return { key: 'this_month', label: 'This month', ...monthBounds(0) };
  }
}

const isRealDate = (year, month, day) => {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
};

export function normalizeDate(value) {
  if (!value) return null;
  const raw = String(value).trim().slice(0, 10);

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [year, month, day] = raw.split('-').map(Number);
    return isRealDate(year, month, day) ? raw : null;
  }

  const short = raw.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
  if (short) {
    let month = Number(short[1]);
    let day = Number(short[2]);
    if (month > 12 && day <= 12) [month, day] = [day, month];
    const year = short[3]
      ? short[3].length === 2
        ? 2000 + Number(short[3])
        : Number(short[3])
      : new Date().getFullYear();
    return isRealDate(year, month, day) ? `${year}-${pad(month)}-${pad(day)}` : null;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : toDateString(parsed);
}

export function monthsUntil(deadline) {
  if (!deadline) return null;
  const target = new Date(`${deadline}T00:00:00`);
  const now = new Date();
  return Math.max(
    0,
    (target.getFullYear() - now.getFullYear()) * 12 + target.getMonth() - now.getMonth(),
  );
}
