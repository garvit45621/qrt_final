import express from 'express';
import db from '../db.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import { demoMode } from '../security/demoData.js';

const router = express.Router();

// GET /api/darkspots - List dark spots
router.get('/', (req, res) => {
  try {
    const darkSpots = db.prepare('SELECT * FROM dark_spots WHERE demo_only = ? ORDER BY reported_at DESC').all(demoMode(req) ? 1 : 0);
    return res.json({ success: true, darkSpots });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// POST /api/darkspots - Report new dark spot
router.post('/', (req, res) => {
  const { title, location, lumens, severity, description } = req.body;

  const id = `DS-${Date.now().toString().slice(-3)}`;
  try {
    const stmt = db.prepare(`
      INSERT INTO dark_spots (id, title, location, lumens, severity, status, description, demo_only)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      id,
      title || 'Unlit Corridor Area',
      location || 'Campus Rear Ground',
      lumens || 15,
      severity || 'High',
      'Pending Clearance',
      description || 'Reported low light infrastructure hazard.',
      demoMode(req) ? 1 : 0
    );

    return res.status(201).json({
      success: true,
      darkSpot: { id, title, location, lumens, severity, status: 'Pending Clearance', description },
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// PATCH /api/darkspots/:id/clear - Mark dark spot resolved
router.patch('/:id/clear', authenticateStaff, allowRoles('admin'), (req, res) => {
  const { id } = req.params;
  try {
    const stmt = db.prepare('UPDATE dark_spots SET status = ?, lumens = 100 WHERE id = ? AND demo_only = ?');
    const result = stmt.run('Resolved', id, demoMode(req) ? 1 : 0);
    if (!result.changes) return res.status(404).json({ error: 'Dark spot not found.' });
    return res.json({ success: true, message: `Dark spot ${id} cleared.` });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;
