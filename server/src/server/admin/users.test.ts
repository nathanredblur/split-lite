import { describe, expect, it } from 'vitest';

import { AdminInputError, createUser, removeUser, resetPassword } from '~/server/admin/users';
import { db } from '~/server/db';
import { verifyPassword } from '~/server/password';
import { createSession } from '~/server/sessions';
import { callerFor, createTestUser } from '~/server/testing';

const passwordHashOf = async (id: number) =>
  (
    await db.user.findUniqueOrThrow({
      where: { id },
      select: { passwordHash: true },
    })
  ).passwordHash;

describe('createUser', () => {
  it('stores the username in lower case and the name, or the username if empty', async () => {
    const named = await createUser({ username: ' Ivan.K ', name: ' Ivan ', password: 'password1' });
    const unnamed = await createUser({ username: 'judy_1', name: '', password: 'password1' });

    expect(named).toMatchObject({ username: 'ivan.k', name: 'Ivan' });
    expect(unnamed.name).toBe('judy_1');
    expect(await verifyPassword('password1', await passwordHashOf(named.id))).toBe(true);
  });

  it.each([
    ['a', 'password1', /2 to 32 characters/],
    ['has space', 'password1', /2 to 32 characters/],
    ['<script>', 'password1', /2 to 32 characters/],
    ['shortpass', 'seven77', /at least 8/],
  ])('rejects username %j / password %j', async (username, password, message) => {
    await expect(createUser({ username, name: '', password })).rejects.toThrow(message);
  });

  it('rejects a taken username in any case', async () => {
    await createUser({ username: 'mallory', name: '', password: 'password1' });

    await expect(
      createUser({ username: 'MALLORY', name: '', password: 'password1' }),
    ).rejects.toBeInstanceOf(AdminInputError);
  });
});

describe('resetPassword', () => {
  it('sets the new password and signs the person out everywhere', async () => {
    const user = await createTestUser('niaj');
    await createSession(user.id);

    await resetPassword(user.id, 'brand-new-pass');

    expect(await verifyPassword('brand-new-pass', await passwordHashOf(user.id))).toBe(true);
    expect(await db.session.count({ where: { userId: user.id } })).toBe(0);
  });

  it('refuses unknown accounts', async () => {
    await expect(resetPassword(999_999, 'brand-new-pass')).rejects.toBeInstanceOf(AdminInputError);
  });
});

describe('removeUser', () => {
  it('keeps shared expenses but the person can no longer be added', async () => {
    const owner = await createTestUser('olivia');
    const removed = await createTestUser('peggy');
    await callerFor(owner).user.addFriend({ username: removed.username });
    await callerFor(owner).user.addOrEditExpense({
      paidBy: owner.id,
      name: 'Taxi',
      category: 'general',
      amount: 20,
      splitType: 'EQUAL',
      currency: 'EUR',
      participants: [
        { userId: owner.id, amount: 10 },
        { userId: removed.id, amount: -10 },
      ],
    });

    await removeUser(removed.id);

    const balances = await callerFor(owner).user.getBalancesWithFriend({ friendId: removed.id });
    expect(balances.map((b) => b.amount)).toEqual([1000]);
    await expect(
      callerFor(await createTestUser('quinn')).user.addFriend({ username: removed.username }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(removeUser(removed.id)).rejects.toBeInstanceOf(AdminInputError);
  });
});
