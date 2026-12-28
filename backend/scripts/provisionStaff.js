import db, { initDatabase } from '../db.js';
import { STAFF_ROLES, hashPassword } from '../security/staffAccess.js';
const [id, name, role, collegeName] = process.argv.slice(2);
const password = process.env.SURAKSHA_STAFF_PASSWORD;
if (!id || !name || !STAFF_ROLES.includes(role) || !collegeName?.trim() || !password || password.length < 12) {
  console.error('Set SURAKSHA_STAFF_PASSWORD (12+ characters), then run node backend/scripts/provisionStaff.js <id> <name> <role> <college-name>. Roles: ' + STAFF_ROLES.join(', '));
  process.exit(1);
}
initDatabase();
if (db.prepare('SELECT id FROM users WHERE id = ?').get(id)) {
  console.error('ID already exists. Existing records were not changed.');
  process.exit(1);
}
db.prepare('INSERT INTO users (id, name, role, passkey, college_name) VALUES (?, ?, ?, ?, ?)').run(id, name, role, hashPassword(password), collegeName.trim());
console.log('Staff account provisioned:', id, role);
