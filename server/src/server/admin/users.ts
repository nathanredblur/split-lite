import { toUsername } from '~/lib/users';
import { db } from '~/server/db';
import { MIN_PASSWORD_LENGTH, hashPassword } from '~/server/password';
import { runBalanceTransaction } from '~/server/api/services/balanceTransaction';
import { sendRecurringStatusPushNotification } from '~/server/api/services/notificationService';
import { prepareUserRemoval } from '~/server/api/services/recurringService';

/** A problem with what the admin typed, shown back on the page. */
export class AdminInputError extends Error {}

const normalizeUsername = (input: string) => {
  const username = toUsername(input);
  if (!username) {
    throw new AdminInputError(
      'Usernames are 2 to 32 characters: letters, numbers, dot, dash or underscore.',
    );
  }
  return username;
};

const assertPassword = (password: string) => {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new AdminInputError(`Passwords need at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
};

const assertActiveUser = async (userId: number) => {
  const user = await db.user.findUnique({ where: { id: userId }, select: { deletedAt: true } });
  if (!user || user.deletedAt) {
    throw new AdminInputError('That account does not exist or was removed.');
  }
};

export const listUsers = () =>
  db.user.findMany({
    orderBy: [{ deletedAt: 'asc' }, { username: 'asc' }],
    select: {
      id: true,
      username: true,
      name: true,
      createdAt: true,
      deletedAt: true,
      _count: { select: { sessions: true } },
    },
  });

export const createUser = async (input: { username: string; name: string; password: string }) => {
  const username = normalizeUsername(input.username);
  assertPassword(input.password);
  if (await db.user.findUnique({ where: { username } })) {
    throw new AdminInputError(`The username "${username}" is taken.`);
  }

  return db.user.create({
    data: {
      username,
      name: input.name.trim() || username,
      passwordHash: await hashPassword(input.password),
    },
  });
};

/** Sets a new password and signs the person out of every device. */
export const resetPassword = async (userId: number, password: string) => {
  assertPassword(password);
  await assertActiveUser(userId);
  const passwordHash = await hashPassword(password);
  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { passwordHash } }),
    db.session.deleteMany({ where: { userId } }),
  ]);
};

/**
 * Removes someone: they are signed out and can't sign in or be added to anything again, but the
 * expenses and balances they share with others stay. Their repeating expenses stop or pause.
 */
export const removeUser = async (userId: number) => {
  await assertActiveUser(userId);
  const pausedIds = await runBalanceTransaction(async (tx) => {
    const pausedIds = await prepareUserRemoval(tx, userId);
    await tx.user.update({ where: { id: userId }, data: { deletedAt: new Date() } });
    await tx.session.deleteMany({ where: { userId } });
    return pausedIds;
  });
  pausedIds.forEach((id) => {
    sendRecurringStatusPushNotification(id).catch(console.error);
  });
};
