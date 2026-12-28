// Explicit local verification server: in-memory records, no messaging routes.
import express from 'express';
import cors from 'cors';
import { randomBytes } from 'node:crypto';
process.env.SURAKSHA_DB_PATH = ':memory:';
delete process.env.DATABASE_URL;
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
  ['agnes', 'agnes'],
]) {
  const { default: router } = await import(`../routes/${file}.js`);
  app.use(`/api/${path}`, router);
}
// Seed one clearly labelled alert so the local officer workflow can be reviewed immediately.
const previewSosId = 'SOS-PREVIEW-001';
db.prepare("DELETE FROM sos_locations WHERE sos_id=?").run(previewSosId);
db.prepare("DELETE FROM sos_tracking WHERE sos_id=?").run(previewSosId);
db.prepare("DELETE FROM sos_alerts WHERE id=?").run(previewSosId);
db.prepare("INSERT INTO sos_alerts (id,user_id,user_name,latitude,longitude,location_name,status,created_at) VALUES (?,?,?,?,?,?,?,datetime('now','-2 minutes'))")
  .run(previewSosId, 'verify-student', 'Preview Student', 13.1332, 77.5670, 'North Library Pathway · Preview SOS', 'ACTIVE_DISPATCH');
db.prepare('INSERT INTO sos_tracking (sos_id,user_id) VALUES (?,?)').run(previewSosId, 'verify-student');
db.prepare('INSERT INTO sos_locations (sos_id,user_id,latitude,longitude,accuracy) VALUES (?,?,?,?,?)')
  .run(previewSosId, 'verify-student', 13.1332, 77.5670, 8);
db.prepare("INSERT INTO safety_events (subject,actor,action,note) VALUES (?,?,?,?)")
  .run(previewSosId, 'verify-student', 'triggered', 'Local preview alert. No real emergency or message was sent.');
db.prepare('INSERT INTO qrt_assignments (id,emergency_id,responder_id,assigned_by,emergency_json,route_json,history_json) VALUES (?,?,?,?,?,?,?)').run(
  'ASSIGNMENT-PREVIEW-001', previewSosId, 'verify-qrt', 'verify-officer',
  JSON.stringify({ user_id:'verify-student',user_name:'Preview Student',location_name:'North Library Pathway · Preview SOS',category:'SOS' }),
  '{}', JSON.stringify([{status:'assigned',at:new Date().toISOString()}]),
);
app.get('/api/health', (req, res) => res.json({ status: 'online', isolatedPreview: true }));
const { attachTrackingSocket } = await import('../services/sosTracking.js');
const server = app.listen(5006, '127.0.0.1', () => {
  console.log(
    'Isolated preview API: http://localhost:5006. Staff IDs: verify-superadmin, verify-officer, verify-qrt, verify-student, verify-admin',
  );
  console.log('Ephemeral preview password:', password);
});
attachTrackingSocket(server);
