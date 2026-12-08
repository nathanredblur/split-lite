import { type TransactionClient, db } from '~/server/db';

/**
 * Runs a change to expenses and balances in one transaction. SQLite (and the Prisma adapter, which
 * holds a mutex around each transaction) runs one write transaction at a time, so there are no
 * serialization conflicts to retry and no rows to lock.
 */
export const runBalanceTransaction = <T>(
  operation: (tx: TransactionClient) => Promise<T>,
): Promise<T> => db.$transaction(operation, { maxWait: 10_000, timeout: 20_000 });
