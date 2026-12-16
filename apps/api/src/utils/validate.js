import { ApiError } from '../middleware/errors.js';
import { toCents } from './money.js';
import { normalizeDate } from './period.js';

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function required(value, label) {
  if (value === undefined || value === null || String(value).trim() === '') {
    throw new ApiError(400, `${label} is required`);
  }
  return value;
}

export function text(value, label, { max = 200, min = 1, required: must = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (must) throw new ApiError(400, `${label} is required`);
    return null;
  }
  const trimmed = String(value).trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new ApiError(400, `${label} must be ${min}-${max} characters`);
  }
  return trimmed;
}

export function email(value) {
  const normalized = String(required(value, 'Email')).trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized)) throw new ApiError(400, 'Enter a valid email address');
  return normalized;
}

export function password(value, { min = 8 } = {}) {
  const raw = String(required(value, 'Password'));
  if (raw.length < min) throw new ApiError(400, `Password must be at least ${min} characters`);
  return raw;
}

export function cents(value, label, { allowNegative = false, allowZero = true } = {}) {
  const parsed = toCents(value);
  if (parsed === null) throw new ApiError(400, `${label} must be a number`);
  if (!allowNegative && parsed < 0) throw new ApiError(400, `${label} cannot be negative`);
  if (!allowZero && parsed === 0) throw new ApiError(400, `${label} must be greater than zero`);
  return parsed;
}

export function oneOf(value, allowed, label) {
  if (!allowed.includes(value)) {
    throw new ApiError(400, `${label} must be one of: ${allowed.join(', ')}`);
  }
  return value;
}

export const flag = (value) => (value === true || value === 1 || value === '1' || value === 'true' ? 1 : 0);

export function dateValue(value, label = 'Date') {
  const normalized = normalizeDate(required(value, label));
  if (!normalized) throw new ApiError(400, `${label} must be a valid date`);
  return normalized;
}

export const integer = (value, label, { min = 1, max = 6, fallback } = {}) => {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new ApiError(400, `${label} must be a whole number between ${min} and ${max}`);
  }
  return parsed;
};
