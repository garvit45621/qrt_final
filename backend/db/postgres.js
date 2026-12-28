import pg from 'pg/lib/index.js';
import { hashPassword } from '../security/staffAccess.js';

const { Pool } = pg;

let pool = null;

export function isPostgresConfigured() {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim());
}

export function getPgPool() {
  if (!isPostgresConfigured()) return null;
  if (!pool) {
    const url = process.env.DATABASE_URL.trim();
    const isLocal = url.includes('localhost') || url.includes('127.0.0.1');
    pool = new Pool({
      connectionString: url,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
  }
  return pool;
}

/** Convert `?` placeholders to PostgreSQL `$1, $2, ...` and run query. */
export async function queryPg(sql, params = []) {
  const p = getPgPool();
  if (!p) throw new Error('DATABASE_URL is not configured');
  let index = 0;
  const pgSql = sql.replace(/\?/g, () => `$${++index}`);
  return p.query(pgSql, params);
}

export async function initPostgresSchema() {
  const p = getPgPool();
  if (!p) return false;

  await p.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      passkey TEXT NOT NULL,
      disabled INTEGER NOT NULL DEFAULT 0,
      college_name TEXT,
      mobile TEXT,
      email TEXT,
      registration_pending INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sos_alerts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      location_name TEXT NOT NULL,
      help_origin_location TEXT,
      help_origin_lat DOUBLE PRECISION,
      help_origin_lng DOUBLE PRECISION,
      transit_distance TEXT,
      status TEXT NOT NULL,
      assigned_unit TEXT,
      eta_seconds INTEGER,
      acoustic_triage TEXT,
      demo_only INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sos_locations (
      id SERIAL PRIMARY KEY,
      sos_id TEXT NOT NULL,
      user_id TEXT,
      latitude DOUBLE PRECISION NOT NULL,
      longitude DOUBLE PRECISION NOT NULL,
      accuracy DOUBLE PRECISION,
      received_at TIMESTAMPTZ DEFAULT NOW()
    );
    ALTER TABLE sos_locations ADD COLUMN IF NOT EXISTS user_id TEXT;

    CREATE TABLE IF NOT EXISTS qrt_assignments (
      id TEXT PRIMARY KEY,
      emergency_id TEXT NOT NULL,
      responder_id TEXT NOT NULL,
      assigned_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'assigned',
      emergency_json TEXT NOT NULL,
      route_json TEXT NOT NULL,
      history_json TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      location TEXT NOT NULL,
      help_origin_location TEXT,
      help_origin_lat DOUBLE PRECISION,
      help_origin_lng DOUBLE PRECISION,
      transit_distance TEXT,
      description TEXT NOT NULL,
      date_reported TEXT NOT NULL,
      status TEXT NOT NULL,
      status_step INTEGER NOT NULL,
      sla_remaining TEXT NOT NULL,
      assigned_officer TEXT NOT NULL,
      committee TEXT NOT NULL,
      timeline TEXT NOT NULL,
      campus TEXT,
      reporter TEXT,
      severity TEXT DEFAULT 'Unrated',
      media_url TEXT,
      demo_only INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    ALTER TABLE incidents ADD COLUMN IF NOT EXISTS media_url TEXT;

    CREATE TABLE IF NOT EXISTS dark_spots (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      location TEXT NOT NULL,
      lumens INTEGER NOT NULL,
      severity TEXT NOT NULL,
      status TEXT NOT NULL,
      description TEXT NOT NULL,
      campus TEXT,
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      demo_only INTEGER NOT NULL DEFAULT 0,
      reported_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS community_watch (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      location TEXT NOT NULL,
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      upvotes_count INTEGER DEFAULT 1,
      upvoted_by_users TEXT DEFAULT '[]',
      severity TEXT NOT NULL,
      status TEXT NOT NULL,
      reported_by_role TEXT NOT NULL,
      verification_update TEXT,
      demo_only INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS safety_metrics (
      id TEXT PRIMARY KEY,
      campus_index INTEGER NOT NULL,
      active_qrt_units INTEGER NOT NULL,
      posh_compliance INTEGER NOT NULL,
      avg_sla_minutes INTEGER NOT NULL,
      demo_only INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS wa_subscribers (
      phone TEXT PRIMARY KEY,
      student_name TEXT,
      student_id TEXT,
      connected_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS wa_auth_store (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS emergency_contacts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      relation TEXT NOT NULL DEFAULT 'Emergency Contact',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sos_tracking (
      sos_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      started_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS safety_events (
      id SERIAL PRIMARY KEY,
      subject TEXT NOT NULL,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS safety_policy (
      college TEXT PRIMARY KEY,
      retention INTEGER NOT NULL,
      sms INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS safety_preferences (
      user_id TEXT PRIMARY KEY,
      contact TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS maintenance_tasks (
      id TEXT PRIMARY KEY,
      hazard_id TEXT NOT NULL,
      assignee TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS mobile_sos_sessions (
      sos_id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS rescue_plans (
      id TEXT PRIMARY KEY, sos_id TEXT NOT NULL, created_by TEXT NOT NULL,
      plan_json TEXT NOT NULL, review_status TEXT NOT NULL DEFAULT 'pending',
      generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS rescue_plans_incident ON rescue_plans(sos_id);
    CREATE TABLE IF NOT EXISTS campus_waypoints (
      id TEXT PRIMARY KEY, campus TEXT NOT NULL, name TEXT NOT NULL,
      latitude DOUBLE PRECISION NOT NULL, longitude DOUBLE PRECISION NOT NULL,
      kind TEXT NOT NULL, lumens DOUBLE PRECISION, verified INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS user_feedback (
      id TEXT PRIMARY KEY,
      sos_id TEXT,
      user_id TEXT,
      category TEXT NOT NULL DEFAULT 'general',
      rating INTEGER NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      comment TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  // Keep the local QRT demo account available for development environments.
  await p.query(
    `INSERT INTO users (id, name, role, passkey, is_demo, disabled, registration_pending)
     VALUES ($1, $2, $3, $4, 1, 0, 0)
     ON CONFLICT (id) DO UPDATE SET role=EXCLUDED.role, passkey=EXCLUDED.passkey, is_demo=1, disabled=0, registration_pending=0`,
    ['QRT-DEMO-01', 'Demo QRT Responder', 'qrt', hashPassword('qrt123')],
  );

  console.log('[DB] PostgreSQL schema verified.');
  return true;
}
