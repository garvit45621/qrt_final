import express from 'express';
import { randomUUID } from 'node:crypto';
import { dbGet, dbRun } from '../db/adapter.js';
import { hashPassword, staffSessions, STAFF_ROLES } from '../security/staffAccess.js';
import { mobileVerification } from '../services/mobileVerification.js';

const validPassword = value => typeof value === 'string' && value.length >= 12 && value.length <= 512;
const clean = value => typeof value === 'string' ? value.trim() : '';
export const normalizeMobile = value => clean(value).replace(/[\s()-]/g, '');
const validMobile = value => /^\+[1-9]\d{7,14}$/.test(value);

export function createAccountAccessRouter({ verification = mobileVerification, now = Date.now } = {}) {
  const router = express.Router();
  const limits = new Map();
  const challenges = new Map();
  const limited = (key, max, period = 900000) => {
    for (const [entry, value] of limits) if (value.until <= now()) limits.delete(entry);
    const item = limits.get(key) || { count: 0, until: now() + period };
    item.count++; limits.set(key, item);
    return item.count > max;
  };
  const prune = () => { for (const [key, value] of challenges) if (value.until <= now()) challenges.delete(key); };

  router.post('/signup', async (req, res) => {
    if (limited(`signup:${req.ip}`, 10)) return res.status(429).json({ error: 'Too many signup attempts. Try again in 15 minutes.' });
    const id = clean(req.body.id) || `USER-${randomUUID()}`, name = clean(req.body.name), college = clean(req.body.collegeName) || process.env.SURAKSHA_DEFAULT_COLLEGE || 'BMS Institute Of Technology And Management';
    const mobile = normalizeMobile(req.body.mobile), email = clean(req.body.email).toLowerCase();
    const { password, role } = req.body;
    if (!['student', 'qrt', 'officer', 'admin'].includes(role)) return res.status(400).json({ error: 'Choose a valid staff role for your signup request.' });
    if (!/^[\w-]{3,80}$/.test(id) || !name || name.length > 120 || !college || college.length > 200 || (mobile && !validMobile(mobile)) || email.length > 254 || (!email && !clean(req.body.id)) || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || !validPassword(password)) {
      return res.status(400).json({ error: 'Enter a valid name, ID, email, college, mobile with country code, and a password of 12–512 characters.' });
    }
    try {
      const existing = await dbGet('SELECT id FROM users WHERE id = ? OR mobile = ? OR email = ?', [id, mobile || null, email || null]);
      if (existing) return res.status(409).json({ error: 'An account with these details already exists. Sign in or contact your administrator.' });
      // Store the requested role, with no dashboard access until administrator approval.
      await dbRun(
        'INSERT INTO users (id, name, role, passkey, college_name, mobile, email, disabled, registration_pending) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [id, name, role, hashPassword(password), college, mobile || null, email || null, role === 'student' ? 0 : 1, role === 'student' ? 0 : 1],
      );
      return res.status(201).json({ success: true, message: role === 'student' ? 'Account created. You can sign in now.' : 'Account created. Your requested role requires System Admin approval before you can sign in.' });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.post('/password/request', async (req, res) => {
    prune();
    const mobile = normalizeMobile(req.body.mobile);
    if (!validMobile(mobile)) return res.status(400).json({ error: 'Enter your registered mobile number with country code, for example +919876543210.' });
    if (limited(`send-ip:${req.ip}`, 10) || limited(`send-phone:${mobile}`, 3)) return res.status(429).json({ error: 'Too many code requests. Try again in 15 minutes.' });
    if (!verification.configured()) return res.status(503).json({ error: 'SMS recovery is not configured yet. Please contact your campus administrator.' });
    const requestId = randomUUID();
    const user = await dbGet('SELECT id, mobile, role FROM users WHERE mobile = ? AND disabled = 0 AND registration_pending = 0', [mobile]);
    if (user && STAFF_ROLES.includes(user.role)) {
      for (const [key, value] of challenges) if (value.id === user.id) challenges.delete(key);
      try {
        await verification.send(mobile);
        challenges.set(requestId, { id: user.id, mobile, until: now() + 600000, attempts: 0, busy: false });
      } catch {
        return res.status(503).json({ error: 'Unable to send a recovery code right now. Please try again later.' });
      }
    }
    return res.json({ success: true, requestId, message: 'If this number belongs to an active account, a verification code will arrive by SMS.' });
  });

  router.post('/password/reset', async (req, res) => {
    prune();
    if (limited(`reset:${req.ip}`, 20)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
    const { requestId, code, password } = req.body;
    if (!validPassword(password) || typeof code !== 'string' || !/^\d{4,10}$/.test(code) || typeof requestId !== 'string') return res.status(400).json({ error: 'Enter the SMS code and a new password of 12–512 characters.' });
    const challenge = challenges.get(requestId);
    const invalid = () => res.status(400).json({ error: 'Invalid or expired code. Request a new code and try again.' });
    if (!challenge || challenge.busy) return invalid();
    challenge.attempts++;
    if (challenge.attempts > 5) { challenges.delete(requestId); return invalid(); }
    challenge.busy = true;
    try {
      if (!await verification.check(challenge.mobile, code)) {
        if (challenge.attempts >= 5) challenges.delete(requestId);
        return invalid();
      }
      challenges.delete(requestId);
      const changed = await dbRun('UPDATE users SET passkey = ? WHERE id = ? AND mobile = ? AND disabled = 0 AND registration_pending = 0', [hashPassword(password), challenge.id, challenge.mobile]);
      if (!changed.changes) return invalid();
      staffSessions.revokeUser(challenge.id);
      return res.json({ success: true, message: 'Password reset. Sign in with your ID and new password.' });
    } catch {
      challenges.delete(requestId);
      return invalid();
    } finally { challenge.busy = false; }
  });
  return router;
}
