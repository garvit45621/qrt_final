/**
 * Migrate all tables from local SQLite (database.sqlite) into PostgreSQL (DATABASE_URL).
 * Usage: DATABASE_URL=postgres://... node backend/scripts/migrateSqliteToPostgres.js
 */
import 'dotenv/config';
import db, { initDatabase } from '../db.js';
import { getPgPool, initPostgresSchema, isPostgresConfigured } from '../db/postgres.js';

const TABLES = [
  'users',
  'sos_alerts',
  'sos_locations',
  'qrt_assignments',
  'incidents',
  'dark_spots',
  'community_watch',
  'safety_metrics',
  'wa_subscribers',
  'wa_auth_store',
  'emergency_contacts',
];

async function run() {
  if (!isPostgresConfigured()) {
    console.error('Set DATABASE_URL before running migrateSqliteToPostgres.js');
    process.exit(1);
  }
  initDatabase();
  await initPostgresSchema();
  const pool = getPgPool();

  for (const table of TABLES) {
    let rows = [];
    try {
      rows = db.prepare(`SELECT * FROM ${table}`).all();
    } catch {
      console.log(`[SKIP] Table ${table} not found in SQLite`);
      continue;
    }
    if (!rows.length) {
      console.log(`[OK] ${table}: 0 rows`);
      continue;
    }
    let migrated = 0;
    const numericCols = new Set(['latitude', 'longitude', 'help_origin_lat', 'help_origin_lng', 'accuracy', 'eta_seconds', 'lumens', 'upvotes_count', 'status_step', 'mandate_days_left', 'campus_index', 'active_qrt_units', 'posh_compliance', 'avg_sla_minutes', 'disabled', 'registration_pending', 'is_demo', 'demo_only']);
    for (const row of rows) {
      const cols = Object.keys(row);
      const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
      const values = cols.map((c) => {
        const v = row[c];
        if (numericCols.has(c) && typeof v === 'string') {
          const n = Number(v);
          return Number.isFinite(n) ? n : null;
        }
        return v;
      });
      const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
      await pool.query(sql, values);
      migrated++;
    }
    console.log(`[OK] ${table}: migrated ${migrated} rows`);
  }
  await pool.end();
}

run().catch((err) => {
  console.error('[MIGRATION ERROR]', err);
  process.exit(1);
});
