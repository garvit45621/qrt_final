import { campus } from '../services/sosTracking.js';
import { demoMode } from '../security/demoData.js';
import express from 'express';
import { randomUUID } from 'node:crypto';
import db from '../db.js';
import { dbAll, dbGet, dbRun, dbTransaction } from '../db/adapter.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';

db.exec(
  `CREATE TABLE IF NOT EXISTS maintenance_tasks (id TEXT PRIMARY KEY, hazard_id TEXT NOT NULL, assignee TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', notes TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
);

const router = express.Router();
router.use(authenticateStaff, allowRoles('admin'));

router.get('/', async (req, res) => {
  const isDemo = (await demoMode(req)) ? 1 : 0;
  const staffCampus = await campus(req.staff.id);
  const hazards = await dbAll(
    'SELECT * FROM dark_spots WHERE demo_only=? AND (campus IS NULL OR campus=?) ORDER BY reported_at DESC',
    [isDemo, staffCampus],
  );
  const tasks = await dbAll(
    'SELECT t.* FROM maintenance_tasks t JOIN dark_spots d ON d.id=t.hazard_id WHERE d.demo_only=? AND (d.campus IS NULL OR d.campus=?) ORDER BY t.updated_at DESC',
    [isDemo, staffCampus],
  );
  res.json({ hazards, tasks });
});

router.post('/', async (req, res) => {
  const { hazard_id, assignee, notes = '' } = req.body;
  if (
    typeof assignee !== 'string' ||
    !assignee.trim() ||
    assignee.length > 120 ||
    typeof notes !== 'string' ||
    notes.length > 10000
  )
    return res.status(400).json({ error: 'Provide a maintenance owner and notes up to 10000 characters' });
  const isDemo = (await demoMode(req)) ? 1 : 0;
  const staffCampus = await campus(req.staff.id);
  if (
    !(await dbGet('SELECT id FROM dark_spots WHERE id = ? AND demo_only=? AND (campus IS NULL OR campus=?)', [
      hazard_id || '',
      isDemo,
      staffCampus,
    ]))
  )
    return res.status(404).json({ error: 'Hazard not found' });
  if (await dbGet("SELECT id FROM maintenance_tasks WHERE hazard_id = ? AND status != 'resolved'", [hazard_id]))
    return res.status(409).json({ error: 'This hazard already has an active maintenance task' });
  const id = randomUUID();
  await dbRun('INSERT INTO maintenance_tasks (id, hazard_id, assignee, notes, created_by) VALUES (?, ?, ?, ?, ?)', [
    id,
    hazard_id,
    assignee.trim(),
    notes,
    req.staff.id,
  ]);
  await dbRun("UPDATE dark_spots SET status='Assigned' WHERE id=?", [hazard_id]);
  const task = await dbGet('SELECT * FROM maintenance_tasks WHERE id = ?', [id]);
  res.status(201).json({ task });
});

router.patch('/:id', async (req, res) => {
  const isDemo = (await demoMode(req)) ? 1 : 0;
  const staffCampus = await campus(req.staff.id);
  const task = await dbGet(
    'SELECT t.* FROM maintenance_tasks t JOIN dark_spots d ON d.id=t.hazard_id WHERE t.id=? AND d.demo_only=? AND (d.campus IS NULL OR d.campus=?)',
    [req.params.id, isDemo, staffCampus],
  );
  if (!task) return res.status(404).json({ error: 'Task not found' });
  const { status } = req.body;
  if (!['open', 'in_progress', 'resolved'].includes(status))
    return res.status(400).json({ error: 'Unsupported maintenance status' });
  await dbTransaction(async (tx) => {
    await tx.run('UPDATE maintenance_tasks SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
      status,
      task.id,
    ]);
    await tx.run('UPDATE dark_spots SET status = ? WHERE id = ?', [
      status === 'resolved' ? 'Resolved' : status === 'in_progress' ? 'Under Maintenance' : 'Assigned',
      task.hazard_id,
    ]);
  });
  res.json({ success: true });
});

export default router;
