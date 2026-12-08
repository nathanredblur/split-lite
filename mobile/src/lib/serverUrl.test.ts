import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { normalizeServerUrl } from './serverUrl';

describe('normalizeServerUrl', () => {
  it('adds https:// when no scheme is typed', () => {
    assert.equal(normalizeServerUrl(' split.example.com '), 'https://split.example.com');
  });

  it('keeps http, ports and a path prefix, without trailing slashes', () => {
    assert.equal(normalizeServerUrl('http://192.168.1.20:3000/'), 'http://192.168.1.20:3000');
    assert.equal(
      normalizeServerUrl('https://home.example.com/splitself//'),
      'https://home.example.com/splitself',
    );
  });

  it('drops a query or fragment', () => {
    assert.equal(normalizeServerUrl('https://a.example.com/?x=1#y'), 'https://a.example.com');
  });

  it('rejects what is not a web address', () => {
    assert.equal(normalizeServerUrl(''), null);
    assert.equal(normalizeServerUrl('   '), null);
    assert.equal(normalizeServerUrl('ftp://files.example.com'), null);
    assert.equal(normalizeServerUrl('http://'), null);
    assert.equal(normalizeServerUrl('not a url'), null);
  });
});
