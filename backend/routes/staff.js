import express from 'express';
import db from '../db.js';
import { authenticateStaff, allowRoles, STAFF_ROLES, ROLE_LABELS, hashPassword, staffSessions } from '../security/staffAccess.js';
const router = express.Router();
router.use(authenticateStaff, allowRoles('superadmin'));
router.get('/', (req, res) => res.json({ roles: ROLE_LABELS, users: db.prepare("SELECT id, name, role, disabled, created_at FROM users WHERE role IN ('superadmin', 'officer', 'qrt', 'admin') ORDER BY name").all() }));
router.post('/', (req, res) => {
  const { id, name, role, password } = req.body;
  if (typeof id !== 'string' || !/^[\w-]{3,80}$/.test(id) || typeof name !== 'string' || !name.trim() || name.length > 120 || !STAFF_ROLES.includes(role) || typeof password !== 'string' || password.length < 12 || password.length > 512) return res.status(400).json({ error: 'Provide a valid ID, name, staff role and password of at least 12 characters' });
  if (db.prepare('SELECT id FROM users WHERE id = ?').get(id)) return res.status(409).json({ error: 'Staff ID already exists' });
  db.prepare('INSERT INTO users (id, name, role, passkey) VALUES (?, ?, ?, ?)').run(id, name.trim(), role, hashPassword(password));
  res.status(201).json({ success: true });
});
router.patch('/:id', (req, res) => {
  const user = db.prepare('SELECT id, role FROM users WHERE id = ?').get(req.params.id);
  if (!user || !STAFF_ROLES.includes(user.role)) return res.status(404).json({ error: 'Staff account not found' });
  const { role, disabled, password } = req.body;
  if (req.staff.id === user.id) return res.status(409).json({ error: 'Use another System Admin account to change your own access' });
  if (role !== undefined && !STAFF_ROLES.includes(role)) return res.status(400).json({ error: 'Unsupported staff role' });
  if (disabled !== undefined && typeof disabled !== 'boolean') return res.status(400).json({ error: 'Disabled must be true or false' });
  if (password !== undefined && (typeof password !== 'string' || password.length < 12 || password.length > 512)) return res.status(400).json({ error: 'Password must contain 12–512 characters' });
  db.transaction(() => {
    if (role !== undefined) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, user.id);
    if (disabled !== undefined) db.prepare('UPDATE users SET disabled = ? WHERE id = ?').run(disabled ? 1 : 0, user.id);
    if (password !== undefined) db.prepare('UPDATE users SET passkey = ? WHERE id = ?').run(hashPassword(password), user.id);
  })();
  staffSessions.revokeUser(user.id);
  res.json({ success: true });
});
export default router;
