// Explicit local verification server: in-memory records, no messaging routes.
import express from 'express';
import cors from 'cors';
import { randomBytes } from 'node:crypto';
process.env.SURAKSHA_DB_PATH = ':memory:';
process.env.SURAKSHA_PREVIEW = '1';
process.env.SURAKSHA_DEFAULT_COLLEGE = 'Preview campus';
for (const key of Object.keys(process.env))
  if (/^(TWILIO_|GREENAPI_|EMERGENCY_RECIPIENT)/.test(key)) delete process.env[key];
const { default: db, initDatabase } = await import('../db.js');
initDatabase();
const { hashPassword } = await import('../security/staffAccess.js');
const password = randomBytes(18).toString('base64url');
for (const role of ['student', 'superadmin', 'officer', 'qrt', 'admin'])
  db.prepare('INSERT INTO users (id, name, role, passkey,college_name) VALUES (?, ?, ?, ?, ?)').run(
    `verify-${role}`,
    `Verification ${role}`,
    role,
    hashPassword(password),
    'Preview campus',
  );
const app = express();
app.use(cors());
app.use(express.json());
for (const [path, file] of [
  ['tracking', 'tracking'],
  ['sos', 'sos'],
  ['auth', 'auth'],
  ['maintenance', 'maintenance'],
  ['staff', 'staff'],
  ['assignments', 'assignments'],
  ['incidents', 'incidents'],
  ['darkspots', 'darkspots'],
  ['analytics', 'analytics'],
  ['community', 'community'],
]) {
  const { default: router } = await import(`../routes/${file}.js`);
  app.use(`/api/${path}`, router);
}
app.get('/api/health', (req, res) => res.json({ status: 'online', isolatedPreview: true }));
const { attachTrackingSocket } = await import('../services/sosTracking.js');
const server = app.listen(5006, '127.0.0.1', () => {
  console.log(
    'Isolated preview API: http://localhost:5006. Staff IDs: verify-superadmin, verify-officer, verify-qrt, verify-student, verify-admin',
  );
  console.log('Ephemeral preview password:', password);
});
attachTrackingSocket(server);
