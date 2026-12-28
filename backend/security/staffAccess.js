import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const STAFF_ROLES = Object.freeze(['superadmin', 'officer', 'qrt', 'admin', 'student']);
export const ROLE_LABELS = Object.freeze({
  superadmin: 'System Admin', officer: 'Security Officer', qrt: 'QRT Responder',
  admin: 'Estates Admin', student: 'Student',
});

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

export function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const [scheme, salt, encoded] = stored.split(':');
  if (scheme !== 'scrypt' || !salt || !/^[a-f0-9]{128}$/.test(encoded || '')) return false;
  const actual = scryptSync(password, salt, 64);
  return timingSafeEqual(actual, Buffer.from(encoded, 'hex'));
}

/** Opaque, expiring sessions. Restart revokes every session. */
export function createSessionStore({ ttlMs = 8 * 60 * 60 * 1000, now = Date.now } = {}) {
  const sessions = new Map();
  const prune = () => { for (const [token, session] of sessions) if (session.expiresAt <= now()) sessions.delete(token); };
  return {
    issue(user) {
      if (!STAFF_ROLES.includes(user.role)) throw new Error('Unsupported staff role');
      prune();
      const token = randomBytes(32).toString('base64url');
      sessions.set(token, { user: { id: user.id, name: user.name, role: user.role }, expiresAt: now() + ttlMs });
      return token;
    },
    resolve(token) {
      const session = sessions.get(token);
      if (!session || session.expiresAt <= now()) { sessions.delete(token); return null; }
      return { ...session.user };
    },
    active() { prune(); return [...sessions.values()].map(s=>({id:s.user.id,expiresAt:s.expiresAt})); },
    revoke(token) { sessions.delete(token); },
    revokeUser(id) { for (const [token, session] of sessions) if (session.user.id === id) sessions.delete(token); },
  };
}

export const staffSessions = createSessionStore();
export function authenticateStaff(req, res, next) {
  const token = /^Bearer (\S+)$/.exec(req.headers.authorization || '')?.[1];
  const user = token ? staffSessions.resolve(token) : null;
  if (!user || !STAFF_ROLES.includes(user.role)) return res.status(401).json({ error: 'Staff sign-in required' });
  req.staff = user;
  next();
}

export function allowRoles(...roles) {
  return (req, res, next) => {
    if (!req.staff) return res.status(401).json({ error: 'Staff sign-in required' });
    if (!roles.includes(req.staff.role)) return res.status(403).json({ error: 'This role cannot access this resource' });
    next();
  };
}

export function canAccessAssignment(user, assignment) {
  return user?.role === 'officer' || (user?.role === 'qrt' && assignment?.responder_id === user.id);
}
