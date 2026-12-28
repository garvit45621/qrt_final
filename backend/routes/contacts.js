import express from 'express';
import { dbAll, dbRun } from '../db/adapter.js';
import { isPostgresConfigured } from '../db/postgres.js';

const router = express.Router();

router.get('/:userId', async (req, res) => {
  const userId = String(req.params.userId || '').trim();
  if (!userId) return res.status(400).json({ error: 'userId is required' });
  try {
    const contacts = await dbAll(
      'SELECT id, user_id, name, phone, relation, created_at FROM emergency_contacts WHERE user_id = ? ORDER BY created_at DESC',
      [userId],
    );
    return res.json({ success: true, storage: isPostgresConfigured() ? 'postgres' : 'sqlite', contacts });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/:userId', async (req, res) => {
  const userId = String(req.params.userId || '').trim();
  const { id, name, phone, relation } = req.body;
  if (!userId || !name || !phone) {
    return res.status(400).json({ error: 'userId, name, and phone are required' });
  }
  const contactId = id || `cnt_${Date.now()}`;
  const cleanRelation = relation || 'Emergency Contact';
  try {
    await dbRun(
      'INSERT INTO emergency_contacts (id, user_id, name, phone, relation) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, phone = excluded.phone, relation = excluded.relation',
      [contactId, userId, String(name).trim(), String(phone).trim(), cleanRelation],
    );
    const contacts = await dbAll(
      'SELECT id, user_id, name, phone, relation, created_at FROM emergency_contacts WHERE user_id = ? ORDER BY created_at DESC',
      [userId],
    );
    return res.status(201).json({ success: true, storage: isPostgresConfigured() ? 'postgres' : 'sqlite', contacts });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete('/:userId/:id', async (req, res) => {
  const userId = String(req.params.userId || '').trim();
  const id = String(req.params.id || '').trim();
  try {
    await dbRun('DELETE FROM emergency_contacts WHERE id = ? AND user_id = ?', [id, userId]);
    const contacts = await dbAll(
      'SELECT id, user_id, name, phone, relation, created_at FROM emergency_contacts WHERE user_id = ? ORDER BY created_at DESC',
      [userId],
    );
    return res.json({ success: true, storage: isPostgresConfigured() ? 'postgres' : 'sqlite', contacts });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
