import express from 'express';
import { randomUUID } from 'node:crypto';
import { dbAll, dbRun } from '../db/adapter.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';

const router = express.Router();
const ALLOWED_CATEGORIES = new Set(['sos_response', 'voice_sos', 'bug', 'feature', 'general']);

router.post('/', async (req, res) => {
  try {
    const rating = Number(req.body.rating);
    const category = ALLOWED_CATEGORIES.has(req.body.category) ? req.body.category : 'general';
    const sosId = typeof req.body.sos_id === 'string' && req.body.sos_id.trim() ? req.body.sos_id.trim() : null;
    const anonymous = Boolean(req.body.anonymous);
    const userId = !anonymous && typeof req.body.user_id === 'string' && req.body.user_id.trim() ? req.body.user_id.trim() : null;
    const tags = Array.isArray(req.body.tags)
      ? req.body.tags.filter((t) => typeof t === 'string').map((t) => t.trim()).slice(0, 8)
      : [];
    const comment = typeof req.body.comment === 'string' ? req.body.comment.trim().slice(0, 1000) : '';

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be an integer between 1 and 5.' });
    }

    const id = `FB-${randomUUID()}`;
    await dbRun(
      'INSERT INTO user_feedback (id, sos_id, user_id, category, rating, tags, comment) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, sosId, userId, category, rating, JSON.stringify(tags), comment],
    );

    return res.status(201).json({
      success: true,
      feedback: { id, sos_id: sosId, category, rating, tags, comment, anonymous },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/', authenticateStaff, allowRoles('superadmin', 'admin', 'officer'), async (_req, res) => {
  try {
    const rows = await dbAll('SELECT id, sos_id, user_id, category, rating, tags, comment, created_at FROM user_feedback ORDER BY created_at DESC LIMIT 100');
    const feedback = rows.map((r) => {
      let parsedTags = [];
      try { parsedTags = JSON.parse(r.tags || '[]'); } catch {}
      return { ...r, tags: parsedTags };
    });
    const total = feedback.length;
    const avgRating = total ? Number((feedback.reduce((sum, f) => sum + Number(f.rating || 0), 0) / total).toFixed(2)) : null;
    return res.json({ success: true, summary: { total, avgRating }, feedback });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
