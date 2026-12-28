// Explicit local verification server: in-memory records, no messaging routes.
import express from 'express';
import cors from 'cors';
import { randomBytes } from 'node:crypto';
process.env.SURAKSHA_DB_PATH = ':memory:';
const { default: db, initDatabase } = await import('../db.js');
initDatabase();
const { hashPassword } = await import('../security/staffAccess.js');
const password = randomBytes(18).toString('base64url');
for (const role of ['superadmin', 'officer', 'qrt', 'admin']) db.prepare('INSERT INTO users (id, name, role, passkey) VALUES (?, ?, ?, ?)').run(`verify-${role}`, `Verification ${role}`, role, hashPassword(password));
const app = express(); app.use(cors()); app.use(express.json());
for (const [path, file] of [['auth', 'auth'], ['maintenance', 'maintenance'], ['staff', 'staff'], ['assignments', 'assignments'], ['incidents', 'incidents'], ['darkspots', 'darkspots'], ['analytics', 'analytics'], ['community', 'community']]) {
  const { default: router } = await import(`../routes/${file}.js`);
  app.use(`/api/${path}`, router);
}
app.get('/api/health', (req, res) => res.json({ status: 'online', isolatedPreview: true }));
app.get('/api/sos/active', (req, res) => res.json({ alerts: [] }));
app.use('/api/sos', (req, res) => res.status(503).json({ error: 'Outbound messaging is disabled in this verification server' }));
app.listen(5006, '127.0.0.1', () => {
  console.log('Isolated preview API: http://localhost:5006. Staff IDs: verify-superadmin, verify-officer, verify-qrt, verify-posh, verify-admin');
  console.log('Ephemeral preview password:', password);
});
