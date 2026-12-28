import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import { initPostgresSchema, isPostgresConfigured } from './db/postgres.js';
import { hashPassword } from './security/staffAccess.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = process.env.SURAKSHA_DB_PATH || path.join(__dirname, 'database.sqlite');
const db = new Database(dbPath);

// Enable WAL mode for performance
db.pragma('journal_mode = WAL');

export function initDatabase() {
  console.log('[DB] Initializing SQLite database at:', dbPath);

  // 1. Users Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      passkey TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  if (!db.pragma('table_info(users)').some(column => column.name === 'disabled')) db.exec('ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0');
  if (!db.pragma('table_info(users)').some(column => column.name === 'college_name')) db.exec('ALTER TABLE users ADD COLUMN college_name TEXT');
  for (const column of ['mobile', 'email']) {
    if (!db.pragma('table_info(users)').some(item => item.name === column)) db.exec(`ALTER TABLE users ADD COLUMN ${column} TEXT`);
  }
  if (!db.pragma('table_info(users)').some(column => column.name === 'registration_pending')) db.exec('ALTER TABLE users ADD COLUMN registration_pending INTEGER NOT NULL DEFAULT 0');
  if (!db.pragma('table_info(users)').some(column => column.name === 'is_demo')) db.exec('ALTER TABLE users ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_mobile_unique ON users(mobile) WHERE mobile IS NOT NULL');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(email) WHERE email IS NOT NULL');
  // 2. SOS Alerts Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS sos_alerts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      location_name TEXT NOT NULL,
      help_origin_location TEXT,
      help_origin_lat REAL,
      help_origin_lng REAL,
      transit_distance TEXT,
      status TEXT NOT NULL,
      assigned_unit TEXT,
      eta_seconds INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  // Existing installations used NOT NULL GPS fields. Preserve alerts while allowing an
  // emergency to be dispatched even when the device has not acquired a GPS fix.
  if (db.pragma('table_info(sos_alerts)').some(column => ['latitude', 'longitude'].includes(column.name) && column.notnull)) {
    const schema = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='sos_alerts'").get().sql;
    const indexes = db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='sos_alerts' AND sql IS NOT NULL").all().map(row => row.sql);
    const columns = db.pragma('table_info(sos_alerts)').map(column => column.name);
    db.transaction(() => {
      db.exec(schema.replace(/CREATE TABLE(?: IF NOT EXISTS)? sos_alerts/i, 'CREATE TABLE sos_alerts_location_migration').replace(/(latitude|longitude) REAL NOT NULL/gi, '$1 REAL'));
      db.exec(`INSERT INTO sos_alerts_location_migration (${columns.join(',')}) SELECT ${columns.join(',')} FROM sos_alerts`);
      db.exec('DROP TABLE sos_alerts');
      db.exec('ALTER TABLE sos_alerts_location_migration RENAME TO sos_alerts');
      for (const index of indexes) db.exec(index);
    })();
  }
  if (!db.pragma('table_info(sos_alerts)').some(column => column.name === 'acoustic_triage')) db.exec('ALTER TABLE sos_alerts ADD COLUMN acoustic_triage TEXT');

  // 3. Incidents Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      location TEXT NOT NULL,
      help_origin_location TEXT,
      help_origin_lat REAL,
      help_origin_lng REAL,
      transit_distance TEXT,
      description TEXT NOT NULL,
      date_reported TEXT NOT NULL,
      status TEXT NOT NULL,
      status_step INTEGER NOT NULL,
      sla_remaining TEXT NOT NULL,
      assigned_officer TEXT NOT NULL,
      committee TEXT NOT NULL,
      timeline TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Migration helper for existing DB instances
  try {
    const sosCols = db.pragma('table_info(sos_alerts)').map((c) => c.name);
    if (!sosCols.includes('help_origin_location')) {
      db.exec(`ALTER TABLE sos_alerts ADD COLUMN help_origin_location TEXT`);
      db.exec(`ALTER TABLE sos_alerts ADD COLUMN help_origin_lat REAL`);
      db.exec(`ALTER TABLE sos_alerts ADD COLUMN help_origin_lng REAL`);
      db.exec(`ALTER TABLE sos_alerts ADD COLUMN transit_distance TEXT`);
    }
    const incCols = db.pragma('table_info(incidents)').map((c) => c.name);
    if (!incCols.includes('help_origin_location')) {
      db.exec(`ALTER TABLE incidents ADD COLUMN help_origin_location TEXT`);
      db.exec(`ALTER TABLE incidents ADD COLUMN help_origin_lat REAL`);
      db.exec(`ALTER TABLE incidents ADD COLUMN help_origin_lng REAL`);
      db.exec(`ALTER TABLE incidents ADD COLUMN transit_distance TEXT`);
    }
  } catch (migErr) {
    console.warn('[DB Migration] Column check notice:', migErr.message);
  }

  // 4. Dark Spots Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS dark_spots (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      location TEXT NOT NULL,
      lumens INTEGER NOT NULL,
      severity TEXT NOT NULL,
      status TEXT NOT NULL,
      description TEXT NOT NULL,
      reported_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  for (const [table, field, type] of [
    ['incidents','campus','TEXT'],['dark_spots','campus','TEXT'],['dark_spots','latitude','REAL'],['dark_spots','longitude','REAL'],
    ['incidents','reporter','TEXT'],['incidents','severity',"TEXT DEFAULT 'Unrated'"],['incidents','media_url','TEXT']
  ]) if (!db.pragma('table_info('+table+')').some(c=>c.name===field))
    db.exec('ALTER TABLE '+table+' ADD COLUMN '+field+' '+type);
  // 5. POSH Inquiry Vault Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS posh_cases (
      id TEXT PRIMARY KEY,
      case_code TEXT NOT NULL,
      category TEXT NOT NULL,
      status TEXT NOT NULL,
      mandate_days_left INTEGER NOT NULL,
      confidential_level TEXT NOT NULL,
      encrypted_notes TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 6. Safety Analytics & Metrics Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS safety_metrics (
      id TEXT PRIMARY KEY,
      campus_index INTEGER NOT NULL,
      active_qrt_units INTEGER NOT NULL,
      posh_compliance INTEGER NOT NULL,
      avg_sla_minutes INTEGER NOT NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 7. Community Watch & Crowdsourced Monitoring Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS community_watch (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      location TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      upvotes_count INTEGER DEFAULT 1,
      upvoted_by_users TEXT DEFAULT '[]',
      severity TEXT NOT NULL,
      status TEXT NOT NULL,
      reported_by_role TEXT NOT NULL,
      verification_update TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 8. WhatsApp Baileys Persistent Auth Store Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS wa_auth_store (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL
    )
  `);

  // 9. WhatsApp Opt-In Subscribers Table (QR Scan Auto-Registration)
  db.exec(`
    CREATE TABLE IF NOT EXISTS wa_subscribers (
      phone TEXT PRIMARY KEY,
      student_name TEXT,
      student_id TEXT,
      connected_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 10. Mobile Emergency Contacts Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS emergency_contacts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      relation TEXT NOT NULL DEFAULT 'Emergency Contact',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 11. User Feedback Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_feedback (
      id TEXT PRIMARY KEY,
      sos_id TEXT,
      user_id TEXT,
      category TEXT NOT NULL DEFAULT 'general',
      rating INTEGER NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      comment TEXT NOT NULL DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  if (isPostgresConfigured()) {
    void initPostgresSchema().catch((err) => console.warn('[DB] Postgres init warning:', err.message));
  }
  // Seed Initial Demo Users if Empty
  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get();
  if (userCount.count === 0) {
    console.log('[DB] Seeding default database records...');

    const insertUser = db.prepare('INSERT INTO users (id, name, role, passkey) VALUES (?, ?, ?, ?)');
    insertUser.run('BMS-2026-8941', 'Aanya Sharma', 'student', 'pass123');
    insertUser.run('QRT-ALPHA-04', 'Officer Vikram S.', 'officer', 'badge123');
    insertUser.run('ADM-ESTATES-09', 'Estate Office Admin', 'admin', 'admin123');
    insertUser.run('SUPER-GOV-01', 'Platform Super Admin', 'superadmin', 'super123');

    // Seed Active Alerts / Cases
    const insertIncident = db.prepare(`
      INSERT INTO incidents (id, category, location, description, date_reported, status, status_step, sla_remaining, assigned_officer, committee, timeline)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertIncident.run(
      'CASE-2026-8941',
      'Unsafe Infrastructure & Dark Spot',
      'North Library Rear Pathway',
      'Faulty lighting fixture creating unlit hazard along North Library rear walkway.',
      'Aug 12, 2026',
      'In Investigation',
      3,
      '02h 45m',
      'Officer Rajesh Kumar (QRT Alpha)',
      'Campus Safety & Transport Infra Committee',
      JSON.stringify([
        { title: 'Report Submitted', time: 'Aug 12, 19:40', done: true },
        { title: 'AI Risk Analyzed (Score: 78 - High Risk)', time: 'Aug 12, 19:41', done: true },
        { title: 'Under Review by Dispatch', time: 'Aug 12, 19:55', done: true },
        { title: 'Assigned to QRT Unit & Facilities', time: 'Aug 13, 08:30', done: true },
        { title: 'On-Site Verification & Patrol', time: 'In Progress', done: false },
        { title: 'Resolution & Clearance', time: 'Pending', done: false },
      ])
    );

    insertIncident.run(
      'CASE-2026-8712',
      'Cyber Harassment / Threat',
      'Digital Student Forum',
      'Reported unsolicited messages on campus forum board.',
      'Aug 04, 2026',
      'Resolved',
      6,
      'Resolved within SLA',
      'Investigator Priya Verma',
      'ICC / POSH Statutory Committee',
      JSON.stringify([
        { title: 'Report Submitted (Confidential)', time: 'Aug 04, 11:20', done: true },
        { title: 'Statutory Committee Review', time: 'Aug 04, 14:00', done: true },
        { title: 'Digital Evidence Verification', time: 'Aug 05, 10:00', done: true },
        { title: 'Account Redacted & Escalation Completed', time: 'Aug 07, 16:30', done: true },
        { title: 'Case Closed & Verification Verified', time: 'Aug 08, 09:00', done: true },
      ])
    );

    // Seed Dark Spots
    const insertDarkSpot = db.prepare(`
      INSERT INTO dark_spots (id, title, location, lumens, severity, status, description)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    insertDarkSpot.run('DS-101', 'North Library Pathway', 'North Campus', 12, 'High', 'Pending Clearance', 'Broken overhead lamp fixture causing dark corridor after 20:00.');
    insertDarkSpot.run('DS-102', 'Engineering Block B Rear Parking', 'South Block', 25, 'Medium', 'Under Maintenance', 'Vegetation covering floodlight sensor.');
    insertDarkSpot.run('DS-103', 'Hostel Block 3 Entry Gate', 'West Campus', 45, 'Low', 'Resolved', 'Luminance restored with new high-lumen solar LED fixture.');

    // Seed Metrics
    const insertMetrics = db.prepare(`
      INSERT INTO safety_metrics (id, campus_index, active_qrt_units, posh_compliance, avg_sla_minutes)
      VALUES (?, ?, ?, ?, ?)
    `);
    insertMetrics.run('METRIC-01', 94, 4, 100, 18);

  }

  // Keep the local QRT demo account available even when an existing database
  // already contains users and therefore skips the initial seed block.
  db.prepare("INSERT OR IGNORE INTO users (id, name, role, passkey, is_demo, disabled, registration_pending) VALUES (?, ?, ?, ?, 1, 0, 0)")
    .run('QRT-DEMO-01', 'Demo QRT Responder', 'qrt', hashPassword('qrt123'));
  db.prepare("UPDATE users SET role='qrt', passkey=?, is_demo=1, disabled=0, registration_pending=0 WHERE id='QRT-DEMO-01'")
    .run(hashPassword('qrt123'));

  // Seed Community Watch Records if empty
  const cwCount = db.prepare('SELECT COUNT(*) as count FROM community_watch').get();
  if (cwCount.count === 0) {
    console.log('[DB] Seeding default community watch records...');
    const insertCommunityWatch = db.prepare(`
      INSERT INTO community_watch (id, title, category, location, latitude, longitude, upvotes_count, upvoted_by_users, severity, status, reported_by_role, verification_update)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertCommunityWatch.run(
      'CW-201',
      'Unlit Pathway near North Library',
      'Infrastructure Hazard',
      'North Library Rear Walkway',
      13.1340,
      77.5682,
      14,
      JSON.stringify(['BMS-2026-8941', 'STUDENT-7712', 'STUDENT-3319']),
      'High Risk',
      'In Investigation',
      'student',
      'Officer Vikram S.: QRT Unit Alpha dispatched on-site. Temporary solar floodlight requested from Estates Office.'
    );

    insertCommunityWatch.run(
      'CW-202',
      'Suspicious Activity near South Parking Gate 3',
      'Security Concern',
      'South Block Parking Gate 3',
      13.1315,
      77.5660,
      8,
      JSON.stringify(['STUDENT-4412', 'STUDENT-9910']),
      'Medium Risk',
      'Under Review',
      'student',
      'Dispatch Base #1: CCTV camera feed #08 re-aligned to monitor entry area continuously.'
    );

    insertCommunityWatch.run(
      'CW-203',
      'Hostel Block B Rear Motion Sensor Offline',
      'Infrastructure Hazard',
      'Hostel Block B Perimeter',
      13.1355,
      77.5645,
      22,
      JSON.stringify(['BMS-2026-8941', 'STUDENT-1102', 'STUDENT-8821', 'STUDENT-4401']),
      'High Risk',
      'Resolved',
      'student',
      'Facilities Team: Motion sensor and dual high-lumen solar LED replace completed. Area luminance restored.'
    );
  }

  // Preserve the original reference records while keeping them out of live workspaces.
  for (const table of ['sos_alerts', 'incidents', 'dark_spots', 'community_watch', 'safety_metrics']) {
    if (!db.pragma(`table_info(${table})`).some(column => column.name === 'demo_only')) db.exec(`ALTER TABLE ${table} ADD COLUMN demo_only INTEGER NOT NULL DEFAULT 0`);
  }
  db.prepare("UPDATE sos_alerts SET demo_only = 1 WHERE user_id = 'BMS-2026-8941'").run();
  for (const [table, ids] of [
    ['incidents', ['CASE-2026-8941', 'CASE-2026-8712']],
    ['dark_spots', ['DS-101', 'DS-102', 'DS-103']],
    ['community_watch', ['CW-201', 'CW-202', 'CW-203']],
    ['safety_metrics', ['METRIC-01']],
  ]) {
    const mark = db.prepare(`UPDATE ${table} SET demo_only = 1 WHERE id = ?`);
    for (const id of ids) mark.run(id);
  }

  console.log('[DB] Database tables ready.');
  if (isPostgresConfigured()) return initPostgresSchema();
}

export default db;
