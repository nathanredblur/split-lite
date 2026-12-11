import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { db } from '~/server/db';
import { callerFor, createTestUser } from '~/server/testing';

import { ImportFileError } from './csv';
import { countAlreadyImported, importSplitwiseExport } from './importSplitwise';
import { parseSplitwiseExport } from './splitwise';

const SAMPLE = parseSplitwiseExport(
  readFileSync(new URL('./fixtures/splitwise-sample.csv', import.meta.url), 'utf8'),
);

const setUp = async () => {
  const ana = await createTestUser('ana');
  const ben = await createTestUser('ben');
  const cleo = await createTestUser('cleo');
  const group = await callerFor(ana).group.create({ name: 'Splitwise', currency: 'EUR' });
  return { userIds: [ana.id, ben.id, cleo.id], groupId: group.id };
};

/** Each user's balance in the group, in cents: what everyone else owes them. */
const balancesOf = async (groupId: number, userIds: number[]) => {
  const rows = await db.groupBalance.groupBy({
    by: ['userId'],
    where: { groupId, currency: 'EUR' },
    _sum: { amount: true },
  });
  return userIds.map((userId) => rows.find((row) => row.userId === userId)?._sum.amount ?? 0);
};

describe('importSplitwiseExport', () => {
  it('leaves the group balances at the Total balance row, adding members', async () => {
    const { userIds, groupId } = await setUp();

    const result = await importSplitwiseExport({
      groupId,
      data: SAMPLE,
      userIds,
      addedBy: userIds[0] ?? 0,
    });

    expect(result).toEqual({ added: 7, alreadyImported: 0 });
    expect(await balancesOf(groupId, userIds)).toEqual(SAMPLE.totals);
    const members = await db.groupUser.findMany({ where: { groupId } });
    expect(members.map((member) => member.userId).sort()).toEqual([...userIds].sort());
  });

  it('keeps each expense as it was, payments as settlements', async () => {
    const { userIds, groupId } = await setUp();
    const [ana, ben, cleo] = userIds;

    await importSplitwiseExport({ groupId, data: SAMPLE, userIds, addedBy: ana ?? 0 });

    const expenses = await db.expense.findMany({
      where: { groupId },
      include: { expenseParticipants: true, expenseNotes: true },
      orderBy: { expenseDate: 'asc' },
    });
    const byName = (name: string) => expenses.find((expense) => expense.name === name);
    expect(byName('Dinner, with wine')).toMatchObject({
      paidBy: ben,
      amount: 12000,
      currency: 'EUR',
      category: 'diningOut',
      splitType: 'EXACT',
      expenseDate: new Date('2024-01-10T12:00:00.000Z'),
    });
    expect(byName('Ben paid Ana')).toMatchObject({ paidBy: ben, splitType: 'SETTLEMENT' });

    const cabin = byName('Cabin');
    expect(cabin?.paidBy).toBe(ana);
    expect(
      cabin?.expenseParticipants
        .map(({ userId, amount, paid }) => ({ userId, amount, paid }))
        .sort((a, b) => a.userId - b.userId),
    ).toEqual([
      { userId: ana, amount: 10000, paid: 20000 },
      { userId: ben, amount: 5000, paid: 10000 },
      { userId: cleo, amount: -15000, paid: 0 },
    ]);
    expect(cabin?.expenseNotes[0]?.note).toMatch(/proportion/);
  });

  it('adds nothing when the same file is imported again', async () => {
    const { userIds, groupId } = await setUp();
    const input = { groupId, data: SAMPLE, userIds, addedBy: userIds[0] ?? 0 };
    await importSplitwiseExport(input);

    expect(await countAlreadyImported(groupId, SAMPLE)).toBe(7);
    expect(await importSplitwiseExport(input)).toEqual({ added: 0, alreadyImported: 7 });
    expect(await db.expense.count({ where: { groupId } })).toBe(7);
    expect(await balancesOf(groupId, userIds)).toEqual(SAMPLE.totals);
  });

  it('refuses a user list that does not match the people, writing nothing', async () => {
    const { userIds, groupId } = await setUp();
    const [ana, ben] = userIds;

    await expect(
      importSplitwiseExport({
        groupId,
        data: SAMPLE,
        userIds: [ana ?? 0, ben ?? 0, ana ?? 0],
        addedBy: ana ?? 0,
      }),
    ).rejects.toThrow(/different user for each of the 3 people/);
    expect(await db.expense.count({ where: { groupId } })).toBe(0);
  });

  it('writes nothing when one row fails, naming its line', async () => {
    const { userIds, groupId } = await setUp();
    // A payment between three people passes no settlement check; the parser would refuse it.
    const badPayment = {
      line: 99,
      date: '2024-02-01',
      description: 'Odd payment',
      category: 'Payment',
      cost: 2000,
      currency: 'EUR',
      nets: [1000, 1000, -2000],
    };
    const data = { ...SAMPLE, rows: [...SAMPLE.rows, badPayment] };

    const failure = importSplitwiseExport({ groupId, data, userIds, addedBy: userIds[0] ?? 0 });

    await expect(failure).rejects.toBeInstanceOf(ImportFileError);
    await expect(failure).rejects.toMatchObject({ line: 99 });
    expect(await db.expense.count({ where: { groupId } })).toBe(0);
    expect(await db.groupUser.count({ where: { groupId } })).toBe(1);
  });

  it('refuses an archived group', async () => {
    const { userIds, groupId } = await setUp();
    await db.group.update({ where: { id: groupId }, data: { archivedAt: new Date() } });

    await expect(
      importSplitwiseExport({ groupId, data: SAMPLE, userIds, addedBy: userIds[0] ?? 0 }),
    ).rejects.toThrow(/archived/);
    expect(await db.expense.count({ where: { groupId } })).toBe(0);
  });
});
