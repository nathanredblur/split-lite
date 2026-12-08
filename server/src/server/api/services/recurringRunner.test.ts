import { describe, expect, it } from 'vitest';

import { db } from '~/server/db';
import { runRecurringTick } from '~/server/api/services/recurringRunner';
import { callerFor, createFriends } from '~/server/testing';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('recurring expenses', () => {
  it('adds each due occurrence once and moves the balances', async () => {
    const { alice, bob } = await createFriends();
    // Today at noon UTC: the rule starts today, so the next one is due tomorrow at midnight
    const start = new Date(new Date().setUTCHours(12, 0, 0, 0));
    await callerFor(alice).user.addOrEditExpense({
      paidBy: alice.id,
      name: 'Rent',
      category: 'rent',
      amount: 100,
      splitType: 'EQUAL',
      currency: 'USD',
      participants: [
        { userId: alice.id, amount: 50 },
        { userId: bob.id, amount: -50 },
      ],
      expenseDate: start,
      recurrence: { frequency: 'DAILY', timezone: 'UTC' },
    });
    const rule = await db.recurringExpense.findFirstOrThrow({ where: { createdById: alice.id } });

    const tomorrowAtNoon = new Date(start.getTime() + DAY_MS);
    await runRecurringTick({ now: tomorrowAtNoon });
    // Running again at the same time adds nothing new
    await runRecurringTick({ now: tomorrowAtNoon });

    const occurrences = await db.expense.findMany({ where: { recurringId: rule.id } });
    expect(occurrences).toHaveLength(2);
    const [balance] = await callerFor(alice).user.getBalancesWithFriend({ friendId: bob.id });
    expect(balance?.amount).toBe(10_000);
  });
});
