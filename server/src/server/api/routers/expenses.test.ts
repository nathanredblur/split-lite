import { describe, expect, it } from 'vitest';

import { callerFor, createFriends, createTestUser } from '~/server/testing';

const pizzaFor = (payerId: number, otherId: number, amount = 30) => ({
  paidBy: payerId,
  name: 'Pizza',
  category: 'food',
  amount,
  splitType: 'EQUAL' as const,
  currency: 'USD',
  participants: [
    { userId: payerId, amount: amount / 2 },
    { userId: otherId, amount: -amount / 2 },
  ],
});

describe('friends', () => {
  it('adds a friend by username, both ways, without sending the password hash', async () => {
    const { alice, bob } = await createFriends();

    const [aliceFriends, bobFriends] = await Promise.all([
      callerFor(alice).user.getFriends(),
      callerFor(bob).user.getFriends(),
    ]);

    expect(aliceFriends.map((f) => f.id)).toEqual([bob.id]);
    expect(bobFriends.map((f) => f.id)).toEqual([alice.id]);
    expect(aliceFriends[0]).not.toHaveProperty('passwordHash');
  });

  it('refuses unknown usernames and yourself', async () => {
    const user = await createTestUser('rupert');

    await expect(
      callerFor(user).user.addFriend({ username: 'no-such-user' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(callerFor(user).user.addFriend({ username: user.username })).rejects.toMatchObject(
      { code: 'BAD_REQUEST' },
    );
  });
});

describe('expenses between friends', () => {
  it('moves the balances on add, edit and delete', async () => {
    const { alice, bob } = await createFriends();
    const balanceOf = async (user: typeof alice, friendId: number) =>
      (await callerFor(user).user.getBalancesWithFriend({ friendId }))[0]?.amount ?? 0;

    const expense = await callerFor(alice).user.addOrEditExpense(pizzaFor(alice.id, bob.id));
    expect(await balanceOf(alice, bob.id)).toBe(1500);
    expect(await balanceOf(bob, alice.id)).toBe(-1500);

    await callerFor(bob).user.addOrEditExpense({
      ...pizzaFor(alice.id, bob.id, 50),
      expenseId: expense.id,
    });
    expect(await balanceOf(alice, bob.id)).toBe(2500);

    await callerFor(bob).user.deleteExpense({ expenseId: expense.id });
    expect(await balanceOf(alice, bob.id)).toBe(0);
  });

  it('refuses expenses with strangers', async () => {
    const alice = await createTestUser('sybil');
    const stranger = await createTestUser('trent');

    await expect(
      callerFor(alice).user.addOrEditExpense(pizzaFor(alice.id, stranger.id)),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('settles up to zero', async () => {
    const { alice, bob } = await createFriends();
    await callerFor(alice).user.addOrEditExpense(pizzaFor(alice.id, bob.id));

    await callerFor(bob).user.addOrEditExpense({
      paidBy: bob.id,
      name: 'Settle up',
      category: 'general',
      amount: 15,
      splitType: 'SETTLEMENT',
      currency: 'USD',
      participants: [
        { userId: bob.id, amount: 15 },
        { userId: alice.id, amount: -15 },
      ],
    });

    const { balances } = await callerFor(alice).user.getBalances();
    expect(balances.find((b) => b.friendId === bob.id)?.amount).toBe(0);
  });
});

describe('groups', () => {
  it('splits a group expense and keeps members with a balance from leaving', async () => {
    const { alice, bob } = await createFriends();
    const group = await callerFor(alice).group.create({ name: 'Trip', currency: 'EUR' });
    await callerFor(alice).group.addMembers({ groupId: group.id, userIds: [bob.id, bob.id] });

    await callerFor(bob).group.addOrEditExpense({
      ...pizzaFor(bob.id, alice.id, 40),
      currency: 'EUR',
      groupId: group.id,
    });

    const details = await callerFor(alice).group.getGroupDetails({ groupId: group.id });
    expect(details?.groupUsers.map((member) => member.userId).sort()).toEqual(
      [alice.id, bob.id].sort(),
    );
    const groups = await callerFor(alice).group.getAllGroupsWithBalances();
    expect(groups.find((g) => g.id === group.id)?.balances).toEqual({ EUR: -2000 });
    await expect(callerFor(alice).group.leaveGroup({ groupId: group.id })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(callerFor(alice).group.archive({ groupId: group.id })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('is only visible to its members', async () => {
    const owner = await createTestUser('ursula');
    const outsider = await createTestUser('victor');
    const group = await callerFor(owner).group.create({ name: 'Private' });

    await expect(
      callerFor(outsider).group.getGroupDetails({ groupId: group.id }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('lets people join with the group link id', async () => {
    const owner = await createTestUser('walter');
    const joiner = await createTestUser('xena');
    const group = await callerFor(owner).group.create({ name: 'Flat' });

    await callerFor(joiner).group.joinGroup({ groupId: group.publicId });

    const groups = await callerFor(joiner).group.getAllGroups();
    expect(groups.map((g) => g.groupId)).toEqual([group.id]);
  });
});
