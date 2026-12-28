import express from 'express';
import db from '../db.js';
import { isPostgresConfigured, queryPg } from '../db/postgres.js';

const router = express.Router();

// GET /api/contacts/:userId - List emergency contacts for a mobile user
router.get('/:userId', async (req, res) => {
  const userId = String(req.params.userId || '').trim();
  if (!userId) return res.status(400).json({ error: 'userId is required' });
  try {
    if (isPostgresConfigured()) {
      const result = await queryPg(
        'SELECT id, user_id, name, phone, relation, created_at FROM emergency_contacts WHERE user_id = ? ORDER BY created_at DESC',
        [userId]
      );
      return res.json({ success: true, storage: 'postgres', contacts: result.rows });
    }
    const rows = db
      .prepare('SELECT id, user_id, name, phone, relation, created_at FROM emergency_contacts WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId);
    return res.json({ success: true, storage: 'sqlite', contacts: rows });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/contacts/:userId - Add an emergency contact
router.post('/:userId', async (req, res) => {
  const userId = String(req.params.userId || '').trim();
  const { id, name, phone, relation } = req.body;
  if (!userId || !name || !phone) {
    return res.status(400).json({ error: 'userId, name, and phone are required' });
  }
  const contactId = id || `cnt_${Date.now()}`;
  const cleanRelation = relation || 'Emergency Contact';
  try {
    if (isPostgresConfigured()) {
      await queryPg(
        'INSERT INTO emergency_contacts (id, user_id, name, phone, relation) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone, relation = EXCLUDED.relation',
        [contactId, userId, String(name).trim(), String(phone).trim(), cleanRelation]
      );
      const result = await queryPg(
        'SELECT id, user_id, name, phone, relation, created_at FROM emergency_contacts WHERE user_id = ? ORDER BY created_at DESC',
        [userId]
      );
      return res.status(201).json({ success: true, storage: 'postgres', contacts: result.rows });
    }
    db.prepare(
      'INSERT OR REPLACE INTO emergency_contacts (id, user_id, name, phone, relation) VALUES (?, ?, ?, ?, ?)'
    ).run(contactId, userId, String(name).trim(), String(phone).trim(), cleanRelation);
    const rows = db
      .prepare('SELECT id, user_id, name, phone, relation, created_at FROM emergency_contacts WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId);
    return res.status(201).json({ success: true, storage: 'sqlite', contacts: rows });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// DELETE /api/contacts/:userId/:id - Remove an emergency contact
router.delete('/:userId/:id', async (req, res) => {
  const userId = String(req.params.userId || '').trim();
  const id = String(req.params.id || '').trim();
  try {
    if (isPostgresConfigured()) {
      await queryPg('DELETE FROM emergency_contacts WHERE id = ? AND user_id = ?', [id, userId]);
      const result = await queryPg(
        'SELECT id, user_id, name, phone, relation, created_at FROM emergency_contacts WHERE user_id = ? ORDER BY created_at DESC',
        [userId]
      );
      return res.json({ success: true, storage: 'postgres', contacts: result.rows });
    }
    db.prepare('DELETE FROM emergency_contacts WHERE id = ? AND user_id = ?').run(id, userId);
    const rows = db
      .prepare('SELECT id, user_id, name, phone, relation, created_at FROM emergency_contacts WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId);
    return res.json({ success: true, storage: 'sqlite', contacts: rows });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
