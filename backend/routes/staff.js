import { record, campus } from '../services/sosTracking.js';
import express from 'express';
import { dbAll, dbGet, dbRun, dbTransaction } from '../db/adapter.js';
import { authenticateStaff, allowRoles, STAFF_ROLES, ROLE_LABELS, hashPassword, staffSessions } from '../security/staffAccess.js';

const router = express.Router();
router.use(authenticateStaff, allowRoles('superadmin'));
router.use(async (req, res, next) => {
  try {
    const admin = await dbGet('SELECT college_name, role, disabled FROM users WHERE id = ?', [req.staff.id]);
    if (!admin || admin.role !== 'superadmin' || admin.disabled || !admin.college_name?.trim()) {
      return res.status(403).json({ error: 'Your System Admin account needs a college assigned before managing staff.' });
    }
    req.adminCollege = admin.college_name.trim();
    next();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const sameCollege = 'lower(trim(college_name)) = lower(?)';

router.get('/overview', async (req, res) => {
  const rows = await dbAll(
    `SELECT role, disabled, registration_pending FROM users WHERE ${sameCollege} AND role IN ('superadmin', 'officer', 'qrt', 'admin', 'student')`,
    [req.adminCollege],
  );
  res.json({
    collegeName: req.adminCollege,
    total: rows.length,
    pending: rows.filter(row => row.registration_pending).length,
    active: rows.filter(row => !row.disabled && !row.registration_pending).length,
    responders: rows.filter(row => row.role === 'qrt' && !row.disabled && !row.registration_pending).length,
  });
});

router.get('/', async (req, res) => {
  const users = await dbAll(
    `SELECT id, name, role, college_name, mobile, email, registration_pending, disabled, created_at FROM users WHERE ${sameCollege} AND role IN ('superadmin', 'officer', 'qrt', 'admin', 'student') ORDER BY name`,
    [req.adminCollege],
  );
  res.json({ roles: ROLE_LABELS, collegeName: req.adminCollege, users });
});

router.post('/', async (req, res) => {
  const { id, name, role, password, collegeName } = req.body;
  if (collegeName !== undefined && (typeof collegeName !== 'string' || collegeName.trim().toLowerCase() !== req.adminCollege.toLowerCase())) {
    return res.status(403).json({ error: 'Staff accounts must belong to your college.' });
  }
  if (typeof id !== 'string' || !/^[\w-]{3,80}$/.test(id) || typeof name !== 'string' || !name.trim() || name.length > 120 || !STAFF_ROLES.includes(role) || typeof password !== 'string' || password.length < 12 || password.length > 512) {
    return res.status(400).json({ error: 'Provide a valid ID, name, staff role and password of at least 12 characters' });
  }
  if (await dbGet('SELECT id FROM users WHERE id = ?', [id])) {
    return res.status(409).json({ error: 'Staff ID already exists' });
  }
  await dbRun('INSERT INTO users (id, name, role, passkey, college_name) VALUES (?, ?, ?, ?, ?)', [id, name.trim(), role, hashPassword(password), req.adminCollege]);
  await record(id, req.staff.id, 'created ' + role);
  res.status(201).json({ success: true });
});

router.patch('/:id', async (req, res) => {
  const user = await dbGet(`SELECT id, role, registration_pending FROM users WHERE id = ? AND ${sameCollege}`, [req.params.id, req.adminCollege]);
  if (!user || !STAFF_ROLES.includes(user.role)) return res.status(404).json({ error: 'Staff account not found' });
  const { role, disabled, password } = req.body;
  if (req.staff.id === user.id) return res.status(409).json({ error: 'Use another System Admin account to change your own access' });
  if (role !== undefined && !STAFF_ROLES.includes(role)) return res.status(400).json({ error: 'Unsupported staff role' });
  if (disabled !== undefined && typeof disabled !== 'boolean') return res.status(400).json({ error: 'Disabled must be true or false' });
  if (user.registration_pending && disabled === false && !STAFF_ROLES.includes(role)) return res.status(400).json({ error: 'Assign a staff role when approving this account' });
  if (password !== undefined && (typeof password !== 'string' || password.length < 12 || password.length > 512)) return res.status(400).json({ error: 'Password must contain 12–512 characters' });
  await dbTransaction(async (tx) => {
    if (role !== undefined) await tx.run('UPDATE users SET role = ? WHERE id = ?', [role, user.id]);
    if (disabled !== undefined) await tx.run('UPDATE users SET disabled = ? WHERE id = ?', [disabled ? 1 : 0, user.id]);
    if (disabled === false) await tx.run('UPDATE users SET registration_pending = 0 WHERE id = ?', [user.id]);
    if (password !== undefined) await tx.run('UPDATE users SET passkey = ? WHERE id = ?', [hashPassword(password), user.id]);
  });
  await record(user.id, req.staff.id, [role && 'role ' + role, disabled === true ? 'disabled' : disabled === false ? 'approved' : null, password && 'password changed'].filter(Boolean).join(', '));
  staffSessions.revokeUser(user.id);
  res.json({ success: true });
});

router.get('/operations', async (req, res) => {
  const key = await campus(req.staff.id);
  const policy = (await dbGet('SELECT retention,sms FROM safety_policy WHERE college=?', [key])) || { retention: null, sms: 0 };
  const events = await dbAll('SELECT e.action,e.actor,e.subject,e.at FROM safety_events e JOIN users u ON e.actor=u.id WHERE lower(trim(u.college_name))=? ORDER BY e.id DESC LIMIT 100', [key]);
  const allSessions = staffSessions.active();
  const sessions = [];
  for (const s of allSessions) {
    if ((await campus(s.id)) === key) sessions.push(s);
  }
  const dbCheck = await dbGet('SELECT 1 AS ok');
  const twilioReady = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER && process.env.EMERGENCY_RECIPIENT_PHONE);
  const greenApiReady = Boolean(process.env.GREENAPI_ID_INSTANCE && process.env.GREENAPI_API_TOKEN_INSTANCE && process.env.EMERGENCY_RECIPIENT_PHONE);
  res.json({
    policy,
    events,
    sessions,
    database: dbCheck?.ok ?? 1,
    smsReady: twilioReady || greenApiReady,
  });
});

router.put('/operations', async (req, res) => {
  const { retention, sms } = req.body;
  if (![30, 90, 365, null].includes(retention) || typeof sms !== 'boolean') return res.status(400).json({ error: 'Invalid settings' });
  const key = await campus(req.staff.id);
  await dbRun(
    'INSERT INTO safety_policy (college, retention, sms) VALUES (?, ?, ?) ON CONFLICT (college) DO UPDATE SET retention = excluded.retention, sms = excluded.sms',
    [key, retention, +sms],
  );
  await record(req.staff.id, req.staff.id, 'updated notification and retention policy');
  res.json({ success: true });
});

export default router;
