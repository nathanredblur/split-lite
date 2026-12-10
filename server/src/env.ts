/** Server settings, read once from the environment. See .env.example for what each one does. */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** server/, which relative paths in the settings start from. */
const SERVER_DIR = fileURLToPath(new URL('..', import.meta.url));

const read = (name: string) => process.env[name]?.trim() || undefined;

const readAdminPassword = () => {
  const value = read('ADMIN_PASSWORD');
  if (!value || value.length < 12) {
    throw new Error(
      'ADMIN_PASSWORD is missing or shorter than 12 characters. Set it in .env: it protects the ' +
        'admin page (/admin) where accounts are created.',
    );
  }
  return value;
};

const readPort = () => {
  const port = Number(read('PORT') ?? '3000');
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`PORT must be a number between 1 and 65535, got "${read('PORT')}".`);
  }
  return port;
};

const DEFAULT_VAPID_SUBJECT = 'https://github.com/nathanredblur/split-lite';

/** Who push services can contact about this server's Web Push: a mailto: or https: URL. */
const readVapidSubject = () => {
  const value = read('VAPID_SUBJECT') ?? DEFAULT_VAPID_SUBJECT;
  if (!/^(mailto:|https:\/\/)\S+$/.test(value)) {
    throw new Error(
      `VAPID_SUBJECT must start with mailto: or https://, got "${value}". ` +
        'Use e.g. mailto:you@example.com, or leave it out.',
    );
  }
  return value;
};

export const env = {
  NODE_ENV: read('NODE_ENV') ?? 'development',
  PORT: readPort(),
  DATABASE_URL: read('DATABASE_URL') ?? 'file:./data/split-lite.db',
  ADMIN_PASSWORD: readAdminPassword(),
  /** Set to 1 only when Cloudflare (a tunnel) is the one way in: see src/server/clientAddress.ts. */
  TRUST_CF_CONNECTING_IP: '1' === read('TRUST_CF_CONNECTING_IP'),
  /** The web app's files (the Expo web export of mobile/), served at /. */
  WEB_DIR: resolve(SERVER_DIR, read('WEB_DIR') ?? 'web'),
  /** Optional: only needed if push security is turned on in the Expo account. */
  EXPO_ACCESS_TOKEN: read('EXPO_ACCESS_TOKEN'),
  /** Optional contact sent to Web Push services; the VAPID keys themselves are made on their own. */
  VAPID_SUBJECT: readVapidSubject(),
};
