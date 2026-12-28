import test from 'node:test';
import assert from 'node:assert/strict';
import { STAFF_ROLES, hashPassword, verifyPassword, createSessionStore, allowRoles, canAccessAssignment } from './staffAccess.js';

test('four staff roles exclude students and the retired committee role', () => {
  assert.equal(STAFF_ROLES.length, 4);
  assert.equal(STAFF_ROLES.includes('student'), false);
  assert.equal(STAFF_ROLES.includes('posh'), false);
  assert.throws(() => createSessionStore().issue({ role: 'student' }));
});
test('password hashes verify correct credentials and reject plaintext or malformed hashes', () => {
  const hash = hashPassword('a-test-password');
  assert.equal(verifyPassword('a-test-password', hash), true);
  assert.equal(verifyPassword('wrong', hash), false);
  assert.equal(verifyPassword('pass123', 'pass123'), false);
  assert.equal(verifyPassword('anything', 'scrypt:bad:no'), false);
});
test('sessions expire, revoke and never include passkeys', () => {
  let time = 1;
  const store = createSessionStore({ ttlMs: 100, now: () => time });
  const user = { id: 'responder-1', name: 'Responder', role: 'qrt', passkey: 'private' };
  const token = store.issue(user);
  assert.deepEqual(store.resolve(token), { id: user.id, name: user.name, role: user.role });
  assert.equal(store.resolve('invented-token'), null);
  time = 102;
  assert.equal(store.resolve(token), null);
  const second = store.issue(user);
  store.revoke(second);
  assert.equal(store.resolve(second), null);
});
test('retired committee policy denies all supported staff roles', () => {
  for (const role of STAFF_ROLES) {
    let status, passed = false;
    const res = { status(code) { status = code; return this; }, json() {} };
    allowRoles('posh')({ staff: { role } }, res, () => { passed = true; });
    assert.equal(passed, role === 'posh');
    if (role !== 'posh') assert.equal(status, 403);
  }
});
test('responders only access their assignments', () => {
  const assignment = { responder_id: 'r-1' };
  assert.equal(canAccessAssignment({ role: 'qrt', id: 'r-1' }, assignment), true);
  assert.equal(canAccessAssignment({ role: 'qrt', id: 'r-2' }, assignment), false);
  assert.equal(canAccessAssignment({ role: 'posh', id: 'r-1' }, assignment), false);
  assert.equal(canAccessAssignment({ role: 'officer' }, assignment), true);
});
