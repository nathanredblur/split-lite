import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseSessionUser, userAfterSessionCheck } from './sessionUser';

const saved = { id: 1, username: 'ana', name: 'Ana', currency: 'EUR' };
const fresh = { ...saved, currency: 'USD' };

describe('parseSessionUser', () => {
  it('reads the saved user', () => {
    assert.deepEqual(parseSessionUser(JSON.stringify(saved)), saved);
  });

  it('gives null when nothing or garbage was saved', () => {
    assert.equal(parseSessionUser(null), null);
    assert.equal(parseSessionUser(''), null);
    assert.equal(parseSessionUser('{not json'), null);
  });
});

describe('userAfterSessionCheck', () => {
  it("uses the server's user when the cookie is valid", () => {
    assert.deepEqual(userAfterSessionCheck(saved, { kind: 'valid', user: fresh }), fresh);
    assert.deepEqual(userAfterSessionCheck(null, { kind: 'valid', user: fresh }), fresh);
  });

  it('signs out when the server rejects the cookie, even with a saved user', () => {
    assert.equal(userAfterSessionCheck(saved, { kind: 'unauthorized' }), null);
  });

  it('keeps the saved user when the server does not answer', () => {
    assert.deepEqual(userAfterSessionCheck(saved, { kind: 'unreachable' }), saved);
    assert.equal(userAfterSessionCheck(null, { kind: 'unreachable' }), null);
  });
});
