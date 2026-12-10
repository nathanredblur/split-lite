import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { getLinkPath } from '@/lib/pendingLink';

import { buildInviteLink } from './inviteLink';

describe('buildInviteLink', () => {
  it('uses the app scheme without a web origin', () => {
    assert.equal(buildInviteLink('abc', null), 'splitlite://join-group?groupId=abc');
  });

  it("points to this server's join screen on web", () => {
    assert.equal(
      buildInviteLink('abc', 'https://split.example.com'),
      'https://split.example.com/join-group?groupId=abc',
    );
  });

  it('encodes the group id', () => {
    assert.equal(
      buildInviteLink('a b&c', 'http://localhost:3100'),
      'http://localhost:3100/join-group?groupId=a%20b%26c',
    );
  });

  it('opens the join screen when followed while signed out', () => {
    assert.equal(
      getLinkPath(buildInviteLink('abc', 'https://split.example.com')),
      '/join-group?groupId=abc',
    );
    assert.equal(getLinkPath(buildInviteLink('abc', null)), '/join-group?groupId=abc');
  });
});
