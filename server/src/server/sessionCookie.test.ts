import { describe, expect, it } from 'vitest';

import { expiredSessionCookie, readSessionCookie, sessionCookie } from '~/server/sessionCookie';

describe('sessionCookie', () => {
  it('is Secure on any host but plain-http localhost', () => {
    expect(sessionCookie('abc', 'split.example')).toContain('; Secure');
    expect(sessionCookie('abc', 'localhost.evil.example')).toContain('; Secure');
    expect(sessionCookie('abc', undefined)).toContain('; Secure');
    for (const host of ['localhost:3000', '127.0.0.1:3000', '[::1]:3000', 'LOCALHOST']) {
      expect(sessionCookie('abc', host)).not.toContain('Secure');
    }
  });

  it('expires right away when cleared', () => {
    expect(expiredSessionCookie('split.example')).toMatch(/^split_lite_session=; .*Max-Age=0/);
  });
});

describe('readSessionCookie', () => {
  it('finds the session among other cookies', () => {
    expect(readSessionCookie('theme=dark; split_lite_session=tok-en_1; lang=es')).toBe('tok-en_1');
  });

  it('is undefined without the cookie or with it empty', () => {
    expect(readSessionCookie(undefined)).toBeUndefined();
    expect(readSessionCookie('theme=dark')).toBeUndefined();
    expect(readSessionCookie('split_lite_session=')).toBeUndefined();
  });
});
