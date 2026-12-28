import express from 'express';
import db from '../db.js';
import { authenticateStaff, allowRoles, STAFF_ROLES, ROLE_LABELS, hashPassword, staffSessions } from '../security/staffAccess.js';
const router = express.Router();
router.use(authenticateStaff, allowRoles('superadmin'));
router.use((req, res, next) => {
  const admin = db.prepare('SELECT college_name, role, disabled FROM users WHERE id = ?').get(req.staff.id);
  if (!admin || admin.role !== 'superadmin' || admin.disabled || !admin.college_name?.trim()) return res.status(403).json({ error: 'Your System Admin account needs a college assigned before managing staff.' });
  req.adminCollege = admin.college_name.trim();
  next();
});
const sameCollege = 'lower(trim(college_name)) = lower(?)';
router.get('/overview', (req, res) => {
  const rows = db.prepare(`SELECT role, disabled, registration_pending FROM users WHERE ${sameCollege} AND role IN ('superadmin', 'officer', 'qrt', 'admin')`).all(req.adminCollege);
  res.json({ collegeName: req.adminCollege, total: rows.length, pending: rows.filter(row => row.registration_pending).length, active: rows.filter(row => !row.disabled && !row.registration_pending).length, responders: rows.filter(row => row.role === 'qrt' && !row.disabled && !row.registration_pending).length });
});
router.get('/', (req, res) => res.json({ roles: ROLE_LABELS, collegeName: req.adminCollege, users: db.prepare(`SELECT id, name, role, college_name, mobile, email, registration_pending, disabled, created_at FROM users WHERE ${sameCollege} AND role IN ('superadmin', 'officer', 'qrt', 'admin') ORDER BY name`).all(req.adminCollege) }));
router.post('/', (req, res) => {
  const { id, name, role, password, collegeName } = req.body;
  if (collegeName !== undefined && (typeof collegeName !== 'string' || collegeName.trim().toLowerCase() !== req.adminCollege.toLowerCase())) return res.status(403).json({ error: 'Staff accounts must belong to your college.' });
  if (typeof id !== 'string' || !/^[\w-]{3,80}$/.test(id) || typeof name !== 'string' || !name.trim() || name.length > 120 || !STAFF_ROLES.includes(role) || typeof password !== 'string' || password.length < 12 || password.length > 512) return res.status(400).json({ error: 'Provide a valid ID, name, staff role and password of at least 12 characters' });
  if (db.prepare('SELECT id FROM users WHERE id = ?').get(id)) return res.status(409).json({ error: 'Staff ID already exists' });
  db.prepare('INSERT INTO users (id, name, role, passkey, college_name) VALUES (?, ?, ?, ?, ?)').run(id, name.trim(), role, hashPassword(password), req.adminCollege);
  res.status(201).json({ success: true });
});
router.patch('/:id', (req, res) => {
  const user = db.prepare(`SELECT id, role, registration_pending FROM users WHERE id = ? AND ${sameCollege}`).get(req.params.id, req.adminCollege);
  if (!user || !STAFF_ROLES.includes(user.role)) return res.status(404).json({ error: 'Staff account not found' });
  const { role, disabled, password } = req.body;
  if (req.staff.id === user.id) return res.status(409).json({ error: 'Use another System Admin account to change your own access' });
  if (role !== undefined && !STAFF_ROLES.includes(role)) return res.status(400).json({ error: 'Unsupported staff role' });
  if (disabled !== undefined && typeof disabled !== 'boolean') return res.status(400).json({ error: 'Disabled must be true or false' });
  if (user.registration_pending && disabled === false && !STAFF_ROLES.includes(role)) return res.status(400).json({ error: 'Assign a staff role when approving this account' });
  if (password !== undefined && (typeof password !== 'string' || password.length < 12 || password.length > 512)) return res.status(400).json({ error: 'Password must contain 12–512 characters' });
  db.transaction(() => {
    if (role !== undefined) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, user.id);
    if (disabled !== undefined) db.prepare('UPDATE users SET disabled = ? WHERE id = ?').run(disabled ? 1 : 0, user.id);
    if (disabled === false) db.prepare('UPDATE users SET registration_pending = 0 WHERE id = ?').run(user.id);
    if (password !== undefined) db.prepare('UPDATE users SET passkey = ? WHERE id = ?').run(hashPassword(password), user.id);
  })();
  staffSessions.revokeUser(user.id);
  res.json({ success: true });
});
export default router;
