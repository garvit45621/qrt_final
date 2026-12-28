import { campus } from '../services/sosTracking.js';
import { demoMode } from '../security/demoData.js';
import express from 'express';
import { randomUUID } from 'node:crypto';
import db from '../db.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
db.exec(
  `CREATE TABLE IF NOT EXISTS maintenance_tasks (id TEXT PRIMARY KEY, hazard_id TEXT NOT NULL, assignee TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', notes TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
);
const router = express.Router();
router.use(authenticateStaff, allowRoles('admin'));
router.get('/', (req, res) =>
  res.json({
    hazards: db
      .prepare(
        'SELECT * FROM dark_spots WHERE demo_only=? AND (campus IS NULL OR campus=?) ORDER BY reported_at DESC',
      )
      .all(+demoMode(req), campus(req.staff.id)),
    tasks: db
      .prepare(
        'SELECT t.* FROM maintenance_tasks t JOIN dark_spots d ON d.id=t.hazard_id WHERE d.demo_only=? AND (d.campus IS NULL OR d.campus=?) ORDER BY t.updated_at DESC',
      )
      .all(+demoMode(req), campus(req.staff.id)),
  }),
);
router.post('/', (req, res) => {
  const { hazard_id, assignee, notes = '' } = req.body;
  if (
    typeof assignee !== 'string' ||
    !assignee.trim() ||
    assignee.length > 120 ||
    typeof notes !== 'string' ||
    notes.length > 10000
  )
    return res.status(400).json({ error: 'Provide a maintenance owner and notes up to 10000 characters' });
  if (
    !db
      .prepare('SELECT id FROM dark_spots WHERE id = ? AND demo_only=? AND (campus IS NULL OR campus=?)')
      .get(hazard_id || '', +demoMode(req), campus(req.staff.id))
  )
    return res.status(404).json({ error: 'Hazard not found' });
  if (
    db.prepare("SELECT id FROM maintenance_tasks WHERE hazard_id = ? AND status != 'resolved'").get(hazard_id)
  )
    return res.status(409).json({ error: 'This hazard already has an active maintenance task' });
  const id = randomUUID();
  db.prepare(
    'INSERT INTO maintenance_tasks (id, hazard_id, assignee, notes, created_by) VALUES (?, ?, ?, ?, ?)',
  ).run(id, hazard_id, assignee.trim(), notes, req.staff.id);
  db.prepare("UPDATE dark_spots SET status='Assigned' WHERE id=?").run(hazard_id);
  res.status(201).json({ task: db.prepare('SELECT * FROM maintenance_tasks WHERE id = ?').get(id) });
});
router.patch('/:id', (req, res) => {
  const task = db
    .prepare(
      'SELECT t.* FROM maintenance_tasks t JOIN dark_spots d ON d.id=t.hazard_id WHERE t.id=? AND d.demo_only=? AND (d.campus IS NULL OR d.campus=?)',
    )
    .get(req.params.id, +demoMode(req), campus(req.staff.id));
  if (!task) return res.status(404).json({ error: 'Task not found' });
  const { status } = req.body;
  if (!['open', 'in_progress', 'resolved'].includes(status))
    return res.status(400).json({ error: 'Unsupported maintenance status' });
  db.transaction(() => {
    db.prepare('UPDATE maintenance_tasks SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(
      status,
      task.id,
    );
    db.prepare('UPDATE dark_spots SET status = ? WHERE id = ?').run(
      status === 'resolved' ? 'Resolved' : status === 'in_progress' ? 'Under Maintenance' : 'Assigned',
      task.hazard_id,
    );
  })();
  res.json({ success: true });
});
export default router;
