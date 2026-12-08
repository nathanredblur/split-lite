import { Prisma, RecurringStatus } from '~/generated/prisma/client';
import { TRPCError } from '@trpc/server';

import { db } from '~/server/db';
import { toFixedNumber } from '~/utils/numbers';
import {
  formatLocalDate,
  fromDbDate,
  getDueAt,
  getDueDates,
  getOccurrenceAfter,
  getOccurrenceExpenseDate,
  toDbDate,
} from '~/utils/recurrence';
import { runBalanceTransaction } from './balanceTransaction';
import {
  sendExpensePushNotification,
  sendRecurringStatusPushNotification,
} from './notificationService';
import { checkRule, getRuleUserIds } from './recurringService';
import { insertExpense } from './splitService';

/** At most this many occurrences are added per tick, so a backlog never hogs the app. */
export const MAX_OCCURRENCES_PER_TICK = 100;

type RuleOutcome =
  | { kind: 'created'; expenseId: string }
  | { kind: 'paused' }
  /** No longer due (e.g. paused or done meanwhile): left for later. */
  | { kind: 'busy' }
  | { kind: 'failed' };

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && 'P2002' === error.code;

/** Adds the next occurrence of one rule, if it is still due. */
const processRule = async (ruleId: number, now: Date): Promise<RuleOutcome> => {
  try {
    const outcome = await runBalanceTransaction(async (tx): Promise<RuleOutcome> => {
      const rule = await tx.recurringExpense.findUnique({ where: { id: ruleId } });
      if (!rule || RecurringStatus.ACTIVE !== rule.status || rule.nextOccurrenceAt > now) {
        return { kind: 'busy' };
      }
      const { due, skipped } = getDueDates(
        rule.frequency,
        fromDbDate(rule.startDate),
        fromDbDate(rule.nextOccurrenceDate),
        rule.timezone,
        now,
      );
      const [date] = due;
      if (!date) {
        return { kind: 'busy' };
      }
      if (skipped) {
        console.warn(
          `Recurring expense ${ruleId}: skipped ${skipped} missed occurrences from ${formatLocalDate(fromDbDate(rule.nextOccurrenceDate))}, catching up from ${formatLocalDate(date)}`,
        );
      }

      const check = await checkRule(tx, rule);
      if (check.problem) {
        await tx.recurringExpense.update({
          where: { id: ruleId },
          data: { status: check.problem.status, statusReason: check.problem.reason },
        });
        return { kind: 'paused' };
      }

      const { template, createdById } = check;
      const expense = await insertExpense(
        tx,
        rule.groupId,
        {
          paidBy: template.paidBy,
          name: template.name,
          category: template.category,
          amount: toFixedNumber(template.amount),
          splitType: template.splitType,
          currency: template.currency,
          participants: template.expenseParticipants.map((participant) => ({
            userId: participant.userId,
            amount: toFixedNumber(participant.amount),
          })),
          currentUserId: createdById,
          expenseDate: getOccurrenceExpenseDate(date, rule.timezone),
        },
        { recurringId: ruleId, occurrenceDate: toDbDate(date) },
      );

      // The new occurrence is what the next one copies, with the same people.
      const next = getOccurrenceAfter(rule.frequency, fromDbDate(rule.startDate), date);
      await tx.recurringExpense.update({
        where: { id: ruleId },
        data: {
          nextOccurrenceDate: toDbDate(next),
          nextOccurrenceAt: getDueAt(next, rule.timezone),
          templateExpenseId: expense.id,
          templateUserIds: getRuleUserIds(rule),
        },
      });

      return { kind: 'created', expenseId: expense.id };
    });

    if ('created' === outcome.kind) {
      sendExpensePushNotification(outcome.expenseId).catch(console.error);
    } else if ('paused' === outcome.kind) {
      sendRecurringStatusPushNotification(ruleId).catch(console.error);
    }
    return outcome;
  } catch (error) {
    // It was added meanwhile: the next tick finds the pointer moved on.
    if (isUniqueViolation(error)) {
      return { kind: 'busy' };
    }

    // The copy itself is invalid (e.g. a balance would get too large): this won't pass later
    // either, so pause it and tell its creator rather than retrying forever.
    if (error instanceof TRPCError && 'BAD_REQUEST' === error.code) {
      const { count } = await db.recurringExpense.updateMany({
        where: { id: ruleId, status: RecurringStatus.ACTIVE },
        data: {
          status: RecurringStatus.PAUSED,
          statusReason: `It couldn't be added: ${error.message}`,
        },
      });
      if (count) {
        sendRecurringStatusPushNotification(ruleId).catch(console.error);
      }
      return { kind: 'paused' };
    }

    console.error(`Recurring expense ${ruleId}: failed to add an occurrence`, error);
    return { kind: 'failed' };
  }
};

export type TickResult = {
  created: number;
  paused: number;
  deferred: number;
  failed: number;
};

/** Adds every due occurrence, up to `limit`. An occurrence can only exist once per date. */
export async function runRecurringTick({
  now = new Date(),
  limit = MAX_OCCURRENCES_PER_TICK,
}: { now?: Date; limit?: number } = {}): Promise<TickResult> {
  const result = { created: 0, paused: 0, deferred: 0, failed: 0 };

  // Rules left for the next tick, so a busy or failing one isn't tried again and again.
  const leftForLater: number[] = [];
  let attempts = 0;
  while (attempts < limit) {
    const due = await db.recurringExpense.findMany({
      where: {
        status: RecurringStatus.ACTIVE,
        nextOccurrenceAt: { lte: now },
        id: { notIn: leftForLater },
      },
      orderBy: [{ nextOccurrenceAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
      take: limit - attempts,
    });
    if (!due.length) {
      break;
    }

    for (const { id } of due) {
      attempts += 1;
      const outcome = await processRule(id, now);
      if ('created' === outcome.kind) {
        result.created += 1;
      } else if ('paused' === outcome.kind) {
        result.paused += 1;
      } else {
        result[outcome.kind === 'busy' ? 'deferred' : 'failed'] += 1;
        leftForLater.push(id);
      }
    }
  }

  return result;
}

/**
 * Runs a tick shortly after startup and then every `intervalMs`. The timer only triggers ticks;
 * what is due and done lives in the database.
 */
export function startRecurringRunner(intervalMs = 5 * 60 * 1000) {
  let isRunning = false;

  const tick = async () => {
    if (isRunning) {
      return;
    }
    isRunning = true;
    try {
      const result = await runRecurringTick();
      if (result.created || result.paused || result.failed) {
        console.info('Recurring expenses:', result);
      }
    } catch (error) {
      console.error('Recurring expenses: tick failed', error);
    } finally {
      isRunning = false;
    }
  };

  const schedule = (delay: number) => {
    setTimeout(() => {
      tick()
        .catch(console.error)
        .finally(() => schedule(intervalMs));
    }, delay).unref();
  };

  console.info(`Recurring expenses: runner started, every ${Math.round(intervalMs / 1000)}s`);
  schedule(Math.min(30_000, intervalMs));
}
