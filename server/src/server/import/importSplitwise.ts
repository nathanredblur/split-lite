import { SplitType } from '~/generated/prisma/client';
import { type ExpenseInput, insertExpense } from '~/server/api/services/splitService';
import { assertGroupNotArchived } from '~/server/api/services/groupArchiveGuard';
import { db } from '~/server/db';
import { getPrimaryPayer } from '~/utils/multiPayer';
import { toFixedNumber } from '~/utils/numbers';

import { ImportFileError } from './csv';
import { type ImportedExpense, type SplitwiseExport, toImportedExpenses } from './splitwise';

export type SplitwiseImport = {
  groupId: number;
  data: SplitwiseExport;
  /** The user each person column becomes, in the order of `data.people`. */
  userIds: number[];
  /** Who the expenses show as added by. */
  addedBy: number;
};

/** The expense as the app saves it: amounts in major units, people as users. */
const toExpenseInput = (
  expense: ImportedExpense,
  userIds: number[],
  addedBy: number,
): ExpenseInput => {
  const userOf = (person: number) => {
    const userId = userIds[person];
    if (undefined === userId) {
      throw new Error(`Line ${expense.line}: column ${person + 1} has no user to import it as`);
    }
    return userId;
  };
  const payers = expense.shares
    .filter((share) => 0 < share.paid)
    .map((share) => ({ userId: userOf(share.person), paid: share.paid }));
  const paidBy = getPrimaryPayer(payers);
  if (undefined === paidBy) {
    throw new Error(`Line ${expense.line}: nobody paid this expense`);
  }
  return {
    paidBy,
    name: expense.name,
    category: expense.category,
    amount: toFixedNumber(expense.amount),
    splitType: expense.isPayment ? SplitType.SETTLEMENT : SplitType.EXACT,
    currency: expense.currency,
    participants: expense.shares.map((share) => ({
      userId: userOf(share.person),
      amount: toFixedNumber(share.net),
    })),
    currentUserId: addedBy,
    expenseDate: expense.date,
    payers:
      1 < payers.length
        ? payers.map((payer) => ({ userId: payer.userId, amount: toFixedNumber(payer.paid) }))
        : undefined,
  };
};

const assertUsers = ({ data, userIds }: SplitwiseImport) => {
  if (userIds.length !== data.people.length || new Set(userIds).size !== userIds.length) {
    throw new Error(
      `Choose a different user for each of the ${data.people.length} people in the file ` +
        `(${data.people.join(', ')}); got ${userIds.length} users.`,
    );
  }
};

/** How many of the file's expenses the group already has from an earlier import. */
export const countAlreadyImported = async (groupId: number, data: SplitwiseExport) =>
  db.expense.count({
    where: {
      groupId,
      importKey: { in: toImportedExpenses(data).map((expense) => expense.importKey) },
    },
  });

/**
 * Adds the export's expenses and payments to a group, all or nothing, and makes every mapped user
 * a member. Rows imported before (same importKey in the group) are skipped, so importing the same
 * file again changes nothing. No notifications are sent.
 */
export const importSplitwiseExport = async (input: SplitwiseImport) => {
  assertUsers(input);
  const { groupId, data, userIds, addedBy } = input;
  const expenses = toImportedExpenses(data);

  return db.$transaction(
    async (tx) => {
      await assertGroupNotArchived(tx, groupId);
      for (const userId of userIds) {
        const key = { groupId, userId };
        await tx.groupUser.upsert({ where: { groupId_userId: key }, create: key, update: {} });
      }

      const existing = await tx.expense.findMany({
        where: { groupId, importKey: { not: null } },
        select: { importKey: true },
      });
      const imported = new Set(existing.map((expense) => expense.importKey));
      const toAdd = expenses.filter((expense) => !imported.has(expense.importKey));

      for (const expense of toAdd) {
        const { id } = await insertExpense(
          tx,
          groupId,
          toExpenseInput(expense, userIds, addedBy),
        ).catch((error: unknown) => {
          // The app's own checks don't know the line: say which row they refused.
          const reason = error instanceof Error ? error.message : String(error);
          throw new ImportFileError(expense.line, reason, { cause: error });
        });
        await tx.expense.update({ where: { id }, data: { importKey: expense.importKey } });
        if (expense.note) {
          await tx.expenseNote.create({
            data: { expenseId: id, note: expense.note, createdById: addedBy },
          });
        }
      }
      return { added: toAdd.length, alreadyImported: expenses.length - toAdd.length };
    },
    // A Splitwise history can be thousands of rows; it is still one write, so a long timeout.
    { maxWait: 10_000, timeout: 300_000 },
  );
};
