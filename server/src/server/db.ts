import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

import { env } from '~/env';
import { PrismaClient } from '~/generated/prisma/client';
import { type ITXClientDenyList } from '@prisma/client/runtime/client';

export const db = new PrismaClient({
  adapter: new PrismaBetterSqlite3({ url: env.DATABASE_URL }),
  // Users are returned to other users (friends, group members): never send the hash along.
  // Sign-in asks for it explicitly with `omit: { passwordHash: false }`.
  omit: { user: { passwordHash: true } },
  log: 'development' === env.NODE_ENV ? ['error', 'warn'] : ['error'],
});

/** The client inside `db.$transaction`, also accepted where either one works. */
export type TransactionClient = Omit<typeof db, ITXClientDenyList>;
