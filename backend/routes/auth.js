import express from 'express';
import db from '../db.js';
import { STAFF_ROLES, verifyPassword, staffSessions, authenticateStaff } from '../security/staffAccess.js';
import { createAccountAccessRouter } from './accountAccess.js';
const router = express.Router();
router.use(createAccountAccessRouter());
const attempts = new Map();
router.post('/login', (req, res) => {
  const { id, passkey, role } = req.body;
  const now = Date.now();
  for (const [ip, item] of attempts) if (item.until <= now) attempts.delete(ip);
  const previous = attempts.get(req.ip);
  if (previous?.count >= 10) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  if (typeof id !== 'string' || typeof passkey !== 'string' || passkey.length > 512 || (role !== undefined && !STAFF_ROLES.includes(role))) return res.status(400).json({ error: 'A valid staff ID and password are required' });
  const user = db.prepare('SELECT id, name, role, passkey, is_demo FROM users WHERE id = ? AND disabled = 0').get(id.trim());
  if (!user || !STAFF_ROLES.includes(user.role) || (role !== undefined && user.role !== role) || !verifyPassword(passkey, user.passkey)) {
    attempts.set(req.ip, { count: (previous?.count || 0) + 1, until: previous?.until || now + 900000 });
    return res.status(401).json({ error: 'ID, password or selected role is incorrect, or your account is awaiting approval.' });
  }
  attempts.delete(req.ip);
  return res.json({ success: true, token: staffSessions.issue(user), user: { id: user.id, name: user.name, role: user.role, isDemo: Boolean(user.is_demo) } });
});
router.get('/verify', authenticateStaff, (req, res) => res.json({ valid: true, user: req.staff }));
router.post('/logout', authenticateStaff, (req, res) => {
  staffSessions.revoke(req.headers.authorization.slice(7));
  res.json({ success: true });
});
export default router;
