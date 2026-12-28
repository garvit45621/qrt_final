import {campus} from '../services/sosTracking.js';
import {staffSessions} from '../security/staffAccess.js';
const scope=req=>campus(staffSessions.resolve(req.headers.authorization?.slice(7))?.id||'')||null;
import {randomUUID} from 'node:crypto';
import express from 'express';
import db from '../db.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import { demoMode } from '../security/demoData.js';

const router = express.Router();

// GET /api/darkspots - List dark spots
router.get('/', (req, res) => {
  try {
    const darkSpots = db.prepare('SELECT * FROM dark_spots WHERE demo_only = ? AND (campus IS NULL OR campus=?) ORDER BY reported_at DESC').all(+demoMode(req),scope(req));
    return res.json({ success: true, darkSpots });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

// POST /api/darkspots - Report new dark spot
router.post('/', (req, res) => {
  const { title, location, lumens, severity, description } = req.body;

  const {latitude=null,longitude=null}=req.body;
  if(!title?.trim()||!location?.trim()||((latitude!==null||longitude!==null)&&(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180))) return res.status(400).json({error:'Provide a hazard, location and valid GPS if available.'});
  const id = `DS-${randomUUID()}`;
  try {
    const stmt = db.prepare(`
      INSERT INTO dark_spots (id, title, location, lumens, severity, status, description, demo_only, latitude, longitude, campus)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      id,
      title || 'Unlit Corridor Area',
      location || 'Campus Rear Ground',
      lumens ?? 0,
      severity || 'High',
      'Pending Clearance',
      description || 'Reported low light infrastructure hazard.',
      demoMode(req) ? 1 : 0, latitude, longitude, scope(req)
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
    const stmt = db.prepare('UPDATE dark_spots SET status = ? WHERE id = ? AND demo_only = ? AND (campus IS NULL OR campus=?)');
    const result = stmt.run('Resolved', id, +demoMode(req), scope(req));
    if (!result.changes) return res.status(404).json({ error: 'Dark spot not found.' });
    return res.json({ success: true, message: `Dark spot ${id} cleared.` });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;
