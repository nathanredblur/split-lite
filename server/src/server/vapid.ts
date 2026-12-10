/**
 * The server's VAPID keys, which sign Web Push requests. They're made the first time and kept in
 * vapid.json next to the database, so nothing has to be configured and browsers' subscriptions
 * keep working after a restart.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { generateVAPIDKeys } from 'web-push';

export type VapidKeys = { publicKey: string; privateKey: string };

/** vapid.json in the folder of a SQLite `DATABASE_URL` (`file:<path>`, relative to the cwd). */
export const vapidFilePath = (databaseUrl: string) =>
  join(dirname(resolve(databaseUrl.replace(/^file:/, ''))), 'vapid.json');

const readKeys = (path: string): VapidKeys => {
  const keys: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (
    'object' !== typeof keys ||
    null === keys ||
    !('publicKey' in keys) ||
    !('privateKey' in keys) ||
    'string' !== typeof keys.publicKey ||
    'string' !== typeof keys.privateKey
  ) {
    throw new Error(
      `${path} has no publicKey and privateKey. Delete it to make new keys; installed web apps ` +
        'will then have to turn notifications on again.',
    );
  }
  return { publicKey: keys.publicKey, privateKey: keys.privateKey };
};

/** The keys in `path`, made and saved (readable by this user only) if the file doesn't exist. */
export const loadVapidKeys = (path: string): VapidKeys => {
  if (existsSync(path)) {
    return readKeys(path);
  }

  const keys = generateVAPIDKeys();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(keys, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  // The mode above is filtered by the umask; the private key must stay private either way.
  chmodSync(path, 0o600);
  return keys;
};
