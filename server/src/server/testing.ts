/** Helpers for tests that run against the test database (see vitest.config.ts). */
import { randomBytes } from 'node:crypto';

import { createUser } from '~/server/admin/users';
import { appRouter } from '~/server/api/root';
import { createCallerFactory, createInnerTRPCContext } from '~/server/api/trpc';

export const TEST_PASSWORD = 'correct-horse';

const createCaller = createCallerFactory(appRouter);

/** A new account with a unique username starting with `name`. */
export const createTestUser = (name: string) =>
  createUser({
    username: `${name}-${randomBytes(4).toString('hex')}`,
    name,
    password: TEST_PASSWORD,
  });

type TestUser = Awaited<ReturnType<typeof createTestUser>>;

/** The API as `user` sees it, signed in. */
export const callerFor = (user: TestUser) =>
  createCaller(
    createInnerTRPCContext({
      session: {
        user: { id: user.id, username: user.username, name: user.name, currency: user.currency },
      },
      ip: 'test',
    }),
  );

/** The API without a session, from `ip`. */
export const anonymousCaller = (ip = 'test') =>
  createCaller(createInnerTRPCContext({ session: null, ip }));

/** Two accounts that are friends with each other. */
export const createFriends = async () => {
  const alice = await createTestUser('alice');
  const bob = await createTestUser('bob');
  await callerFor(alice).user.addFriend({ username: bob.username });
  return { alice, bob };
};
