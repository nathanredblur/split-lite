import { describe, expect, it } from 'vitest';

import { hashPassword, verifyPassword } from '~/server/password';

describe('password hashing', () => {
  it('accepts the right password and rejects others', async () => {
    const stored = await hashPassword('s3cret-pass');

    expect(await verifyPassword('s3cret-pass', stored)).toBe(true);
    expect(await verifyPassword('s3cret-pasS', stored)).toBe(false);
    expect(await verifyPassword('', stored)).toBe(false);
  });

  it('salts each hash', async () => {
    expect(await hashPassword('same')).not.toBe(await hashPassword('same'));
  });

  it('fails loudly on a hash it does not know', async () => {
    await expect(verifyPassword('x', 'md5$abc')).rejects.toThrow(/unknown format/);
    await expect(verifyPassword('x', '')).rejects.toThrow(/unknown format/);
  });
});
