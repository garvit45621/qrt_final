import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import Database from 'better-sqlite3';

test('existing SOS records survive migration to optional GPS fields', () => {
  const dir = mkdtempSync(join(tmpdir(), 'suraksha-gps-'));
  const path = join(dir, 'old.sqlite');
  try {
    const old = new Database(path);
    old.exec("CREATE TABLE sos_alerts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, user_name TEXT NOT NULL, latitude REAL NOT NULL, longitude REAL NOT NULL, location_name TEXT NOT NULL, status TEXT NOT NULL); INSERT INTO sos_alerts VALUES ('old-sos','old-user','Old User',12.1,77.1,'Campus','ACTIVE_DISPATCH')");
    old.close();
    execFileSync(process.execPath, ['--input-type=module', '-e', "import { initDatabase } from './db.js'; initDatabase();"], {
      cwd: new URL('..', import.meta.url),
      env: { ...process.env, SURAKSHA_DB_PATH: path },
    });
    const migrated = new Database(path);
    assert.equal(migrated.prepare("SELECT latitude FROM sos_alerts WHERE id='old-sos'").get().latitude, 12.1);
    migrated.prepare("INSERT INTO sos_alerts (id,user_id,user_name,latitude,longitude,location_name,status) VALUES ('no-gps','user','User',NULL,NULL,'Location unavailable','ACTIVE_DISPATCH')").run();
    migrated.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
