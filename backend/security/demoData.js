import db from '../db.js';
import { staffSessions } from './staffAccess.js';

export function demoMode(req) {
  const token = /^Bearer (\S+)$/.exec(req.headers.authorization || '')?.[1];
  const staff = req.staff || (token ? staffSessions.resolve(token) : null);
  if (!staff) return false;
  return Boolean(db.prepare('SELECT is_demo FROM users WHERE id = ? AND disabled = 0').get(staff.id)?.is_demo);
}
