import express from 'express';
import { dbAll, dbGet, dbRun } from '../db/adapter.js';
import { STAFF_ROLES, verifyPassword, staffSessions, authenticateStaff } from '../security/staffAccess.js';
import { createAccountAccessRouter } from './accountAccess.js';
import { stopTracking, record } from '../services/sosTracking.js';

const router = express.Router();
router.use(createAccountAccessRouter());
const attempts = new Map();

router.post('/login', async (req, res) => {
  const { id, passkey, role, portal } = req.body;
  const now = Date.now();
  for (const [ip, item] of attempts) if (item.until <= now) attempts.delete(ip);
  const previous = attempts.get(req.ip);
  if (previous?.count >= 10) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  if (
    typeof id !== 'string' ||
    typeof passkey !== 'string' ||
    passkey.length > 512 ||
    (role !== undefined && !STAFF_ROLES.includes(role)) ||
    (portal !== undefined && !['personnel', 'admin'].includes(portal))
  ) {
    return res.status(400).json({ error: 'A valid staff ID and password are required' });
  }
  try {
    const user = await dbGet(
      'SELECT id, name, role, passkey, is_demo FROM users WHERE (id = ? OR lower(email) = lower(?)) AND disabled = 0 AND registration_pending = 0',
      [id.trim(), id.trim()],
    );
    if (
      !user ||
      !STAFF_ROLES.includes(user.role) ||
      (role !== undefined && user.role !== role) ||
      (portal === 'admin' && !['admin', 'superadmin'].includes(user.role)) ||
      (portal === 'personnel' && ['admin', 'superadmin'].includes(user.role)) ||
      !verifyPassword(passkey, user.passkey)
    ) {
      attempts.set(req.ip, { count: (previous?.count || 0) + 1, until: previous?.until || now + 900000 });
      return res.status(401).json({ error: 'ID, password or selected role is incorrect, or your account is awaiting approval.' });
    }
    attempts.delete(req.ip);
    await record(user.id, user.id, 'login');
    return res.json({
      success: true,
      token: staffSessions.issue(user),
      user: { id: user.id, name: user.name, role: user.role, isDemo: Boolean(user.is_demo) },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/verify', authenticateStaff, (req, res) => res.json({ valid: true, user: req.staff }));

router.post('/logout', authenticateStaff, async (req, res) => {
  try {
    const activeRows = await dbAll('SELECT sos_id FROM sos_tracking WHERE user_id = ? AND active = 1', [req.staff.id]);
    for (const row of activeRows) {
      await dbRun("UPDATE sos_alerts SET status = 'CANCELLED' WHERE id = ?", [row.sos_id]);
      await stopTracking(row.sos_id);
    }
    await record(req.staff.id, req.staff.id, 'logout');
    staffSessions.revoke(req.headers.authorization.slice(7));
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
