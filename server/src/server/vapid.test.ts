import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadVapidKeys, vapidFilePath } from '~/server/vapid';

const tempDir = () => mkdtempSync(join(tmpdir(), 'split-lite-vapid-'));

describe('vapidFilePath', () => {
  it('is vapid.json in the database folder', () => {
    expect(vapidFilePath('file:./data/split-lite.db')).toBe(resolve('data/vapid.json'));
    expect(vapidFilePath('file:/srv/db/app.db')).toBe('/srv/db/vapid.json');
  });
});

describe('loadVapidKeys', () => {
  it('makes keys the first time, readable by the owner only, and reuses them after', () => {
    const path = join(tempDir(), 'nested', 'vapid.json');

    const first = loadVapidKeys(path);
    const second = loadVapidKeys(path);

    expect(first.publicKey).toMatch(/^[\w-]{87}$/);
    expect(first.privateKey).toMatch(/^[\w-]{43}$/);
    expect(second).toEqual(first);
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it('refuses a file without keys instead of making new ones over it', () => {
    const path = join(tempDir(), 'vapid.json');
    writeFileSync(path, '{"publicKey": 1}');

    expect(() => loadVapidKeys(path)).toThrow(/no publicKey and privateKey/);
    expect(readFileSync(path, 'utf8')).toBe('{"publicKey": 1}');
  });
});
