import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';

/** A fresh, migrated test database for each run. */
export default function setup() {
  mkdirSync('./data/test', { recursive: true });
  rmSync('./data/test/test.db', { force: true });
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: 'file:./data/test/test.db' },
    stdio: 'pipe',
  });
}
