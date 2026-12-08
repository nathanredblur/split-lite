import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

/** A fresh, migrated test database for each run. */
export default function setup() {
  rmSync('./data/test.db', { force: true });
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: 'file:./data/test.db' },
    stdio: 'pipe',
  });
}
