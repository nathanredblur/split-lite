import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '~': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    globalSetup: ['./vitest.setup.ts'],
    // One SQLite file for the run, in its own folder so its vapid.json isn't the dev server's; tests make their own users, so they don't collide.
    fileParallelism: false,
    env: {
      DATABASE_URL: 'file:./data/test/test.db',
      ADMIN_PASSWORD: 'test-admin-password',
      NODE_ENV: 'test',
    },
  },
});
