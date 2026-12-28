import db from '../db.js';
import { getPgPool, isPostgresConfigured, queryPg } from './postgres.js';

export async function dbGet(sql, params = []) {
  if (isPostgresConfigured()) {
    const { rows } = await queryPg(sql, params);
    return rows[0];
  }
  return db.prepare(sql).get(...params);
}

export async function dbAll(sql, params = []) {
  if (isPostgresConfigured()) {
    const { rows } = await queryPg(sql, params);
    return rows;
  }
  return db.prepare(sql).all(...params);
}

export async function dbRun(sql, params = []) {
  if (isPostgresConfigured()) {
    const res = await queryPg(sql, params);
    return { changes: res.rowCount ?? 0, lastInsertRowid: res.rows?.[0]?.id };
  }
  return db.prepare(sql).run(...params);
}

export async function dbTransaction(fn) {
  if (isPostgresConfigured()) {
    const client = await getPgPool().connect();
    const tx = {
      get: async (sql, params = []) => {
        let i = 0;
        const { rows } = await client.query(sql.replace(/\?/g, () => `$${++i}`), params);
        return rows[0];
      },
      all: async (sql, params = []) => {
        let i = 0;
        const { rows } = await client.query(sql.replace(/\?/g, () => `$${++i}`), params);
        return rows;
      },
      run: async (sql, params = []) => {
        let i = 0;
        const res = await client.query(sql.replace(/\?/g, () => `$${++i}`), params);
        return { changes: res.rowCount ?? 0 };
      },
    };
    try {
      await client.query('BEGIN');
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  const tx = {
    get: async (sql, params = []) => db.prepare(sql).get(...params),
    all: async (sql, params = []) => db.prepare(sql).all(...params),
    run: async (sql, params = []) => db.prepare(sql).run(...params),
  };
  db.exec('BEGIN');
  try {
    const result = await fn(tx);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }
}
