import { describe, expect, it } from 'vitest';

import { clientAddress } from '~/server/clientAddress';

describe('clientAddress', () => {
  it('uses CF-Connecting-IP only when Cloudflare is trusted', () => {
    const headers = { 'cf-connecting-ip': '203.0.113.7' };
    expect(clientAddress(headers, '172.18.0.1', true)).toBe('203.0.113.7');
    expect(clientAddress(headers, '172.18.0.1', false)).toBe('172.18.0.1');
  });

  it('falls back to the connection when the header is missing or empty', () => {
    expect(clientAddress({}, '172.18.0.1', true)).toBe('172.18.0.1');
    expect(clientAddress({ 'cf-connecting-ip': ' ' }, '172.18.0.1', true)).toBe('172.18.0.1');
  });
});
