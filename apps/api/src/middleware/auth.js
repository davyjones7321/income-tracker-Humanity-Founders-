import jwt from 'jsonwebtoken';
import { get } from '../db/database.js';
import { ApiError } from './errors.js';

const secret = () => process.env.JWT_SECRET || 'nemo-dev-secret-change-me';

export const signToken = (userId) => jwt.sign({ uid: userId }, secret(), { expiresIn: '7d' });

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) return next(new ApiError(401, 'Sign in to continue', 'unauthorized'));
  try {
    const payload = jwt.verify(token, secret());
    const user = get('SELECT id FROM users WHERE id = ?', [payload.uid]);
    if (!user) return next(new ApiError(401, 'Sign in to continue', 'unauthorized'));
    req.userId = user.id;
    next();
  } catch {
    next(new ApiError(401, 'Your session expired. Please sign in again.', 'unauthorized'));
  }
}
