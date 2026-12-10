import { describe, expect, it } from 'vitest';

import { isSameOrigin } from '~/server/sameOrigin';

const host = 'split.example';

describe('isSameOrigin', () => {
  it('accepts an Origin that names this host', () => {
    const headers = { host, origin: `https://${host}` };
    expect(isSameOrigin(headers, { requireOrigin: true })).toBe(true);
    expect(isSameOrigin(headers, { requireOrigin: false })).toBe(true);
  });

  it('compares the port too', () => {
    expect(
      isSameOrigin(
        { host: 'localhost:3000', origin: 'http://localhost:3001' },
        { requireOrigin: true },
      ),
    ).toBe(false);
  });

  it('refuses another site, a malformed Origin and a missing Host', () => {
    for (const headers of [
      { host, origin: 'https://evil.example' },
      { host, origin: 'null' },
      { origin: `https://${host}` },
    ]) {
      expect(isSameOrigin(headers, { requireOrigin: false })).toBe(false);
    }
  });

  it('lets a missing Origin through only when it is not required', () => {
    expect(isSameOrigin({ host }, { requireOrigin: false })).toBe(true);
    expect(isSameOrigin({ host }, { requireOrigin: true })).toBe(false);
  });
});
