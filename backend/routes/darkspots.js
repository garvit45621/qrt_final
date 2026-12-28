import { campus } from '../services/sosTracking.js';
import { staffSessions, authenticateStaff, allowRoles } from '../security/staffAccess.js';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { dbAll, dbRun } from '../db/adapter.js';
import { demoMode } from '../security/demoData.js';

const router = express.Router();
const scope = async (req) => {
  const id = staffSessions.resolve(req.headers.authorization?.slice(7))?.id || '';
  return id ? (await campus(id)) || null : null;
};

router.get('/', async (req, res) => {
  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const sc = await scope(req);
    const darkSpots = await dbAll(
      'SELECT * FROM dark_spots WHERE demo_only = ? AND (campus IS NULL OR campus=?) ORDER BY reported_at DESC',
      [isDemo, sc],
    );
    return res.json({ success: true, darkSpots });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.post('/', async (req, res) => {
  const { title, location, lumens, severity, description, latitude = null, longitude = null } = req.body;
  if (
    !title?.trim() ||
    !location?.trim() ||
    ((latitude !== null || longitude !== null) &&
      (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180))
  ) {
    return res.status(400).json({ error: 'Provide a hazard, location and valid GPS if available.' });
  }
  const id = `DS-${randomUUID()}`;
  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const sc = await scope(req);
    await dbRun(
      `INSERT INTO dark_spots (id, title, location, lumens, severity, status, description, demo_only, latitude, longitude, campus)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        title || 'Unlit Corridor Area',
        location || 'Campus Rear Ground',
        lumens ?? 0,
        severity || 'High',
        'Pending Clearance',
        description || 'Reported low light infrastructure hazard.',
        isDemo,
        latitude,
        longitude,
        sc,
      ],
    );

    return res.status(201).json({
      success: true,
      darkSpot: { id, title, location, lumens, severity, status: 'Pending Clearance', description },
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.patch('/:id/clear', authenticateStaff, allowRoles('admin'), async (req, res) => {
  const { id } = req.params;
  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const sc = await scope(req);
    const result = await dbRun(
      'UPDATE dark_spots SET status = ? WHERE id = ? AND demo_only = ? AND (campus IS NULL OR campus=?)',
      ['Resolved', id, isDemo, sc],
    );
    if (!result.changes) return res.status(404).json({ error: 'Dark spot not found.' });
    return res.json({ success: true, message: `Dark spot ${id} cleared.` });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;
