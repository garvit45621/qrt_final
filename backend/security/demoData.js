import { dbGet } from '../db/adapter.js';
import { staffSessions } from './staffAccess.js';

export async function demoMode(req) {
  const token = /^Bearer (\S+)$/.exec(req.headers.authorization || '')?.[1];
  const staff = req.staff || (token ? staffSessions.resolve(token) : null);
  if (!staff) return false;
  const row = await dbGet('SELECT is_demo FROM users WHERE id = ? AND disabled = 0', [staff.id]);
  return Boolean(row?.is_demo);
}
