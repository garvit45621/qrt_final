import express from 'express';
import { dbAll, dbGet, dbRun } from '../db/adapter.js';
import { authenticateStaff, allowRoles } from '../security/staffAccess.js';
import { demoMode } from '../security/demoData.js';

const router = express.Router();

router.get('/feed', async (req, res) => {
  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const rawItems = await dbAll(
      'SELECT * FROM community_watch WHERE demo_only = ? ORDER BY upvotes_count DESC, created_at DESC LIMIT 50',
      [isDemo],
    );

    const items = rawItems.map((item) => {
      let upvotedBy = [];
      try {
        upvotedBy = JSON.parse(item.upvoted_by_users || '[]');
      } catch {}
      return { ...item, upvoted_by_users: upvotedBy };
    });

    return res.json({ success: true, count: items.length, items });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.post('/upvote', async (req, res) => {
  const { id, user_id } = req.body;
  if (!id) return res.status(400).json({ error: 'Report ID is required.' });
  const userId = user_id || 'BMS-2026-8941';

  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const existing = await dbGet('SELECT * FROM community_watch WHERE id = ? AND demo_only = ?', [id, isDemo]);
    if (!existing) return res.status(404).json({ error: 'Community watch report not found.' });

    let upvotedUsers = [];
    try {
      upvotedUsers = JSON.parse(existing.upvoted_by_users || '[]');
    } catch {}

    if (upvotedUsers.includes(userId)) {
      return res.json({
        success: true,
        alreadyUpvoted: true,
        upvotes_count: existing.upvotes_count,
        message: 'Already endorsed by this user.',
      });
    }

    upvotedUsers.push(userId);
    const newCount = Number(existing.upvotes_count || 0) + 1;

    let newStatus = existing.status;
    let newUpdate = existing.verification_update;
    if (newCount >= 3 && existing.status === 'Under Review') {
      newStatus = 'QRT Priority Escalated';
      newUpdate = `Community Watch AI: Auto-escalated to QRT Priority Queue due to high community upvotes (${newCount} endorsements).`;
    }

    await dbRun(
      'UPDATE community_watch SET upvotes_count = ?, upvoted_by_users = ?, status = ?, verification_update = ? WHERE id = ?',
      [newCount, JSON.stringify(upvotedUsers), newStatus, newUpdate, id],
    );

    return res.json({
      success: true,
      id,
      upvotes_count: newCount,
      status: newStatus,
      verification_update: newUpdate,
      message: 'Community endorsement (+1) recorded.',
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.post('/report', async (req, res) => {
  const { title, category, location, latitude, longitude, severity, reported_by_role } = req.body;
  if (!title || !location) return res.status(400).json({ error: 'Title and Location are required.' });

  const id = `CW-${Date.now().toString().slice(-4)}`;
  const role = reported_by_role || 'student';
  const sev = severity || 'Medium Risk';
  const cat = category || 'Infrastructure Hazard';

  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    await dbRun(
      `INSERT INTO community_watch (id, title, category, location, latitude, longitude, upvotes_count, upvoted_by_users, severity, status, reported_by_role, verification_update, demo_only)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        title,
        cat,
        location,
        latitude || 13.1332,
        longitude || 77.5670,
        1,
        JSON.stringify(['BMS-2026-8941']),
        sev,
        'Under Review',
        role,
        'Community Watch AI: Report logged & flagged across all role portals.',
        isDemo,
      ],
    );

    return res.status(201).json({
      success: true,
      report: {
        id,
        title,
        category: cat,
        location,
        latitude,
        longitude,
        upvotes_count: 1,
        severity: sev,
        status: 'Under Review',
        reported_by_role: role,
        verification_update: 'Community Watch AI: Report logged & flagged across all role portals.',
        created_at: new Date().toISOString(),
      },
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

router.patch('/:id/verify', authenticateStaff, allowRoles('officer'), async (req, res) => {
  const { id } = req.params;
  const { verification_update, status } = req.body;

  try {
    const isDemo = (await demoMode(req)) ? 1 : 0;
    const existing = await dbGet('SELECT * FROM community_watch WHERE id = ? AND demo_only = ?', [id, isDemo]);
    if (!existing) return res.status(404).json({ error: 'Community watch item not found.' });

    const newStatus = status || existing.status;
    const newUpdate = verification_update || existing.verification_update;

    await dbRun('UPDATE community_watch SET status = ?, verification_update = ? WHERE id = ?', [newStatus, newUpdate, id]);

    return res.json({
      success: true,
      id,
      status: newStatus,
      verification_update: newUpdate,
      message: `Report ${id} updated to ${newStatus}.`,
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;
