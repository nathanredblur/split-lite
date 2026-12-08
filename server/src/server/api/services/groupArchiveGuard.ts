import { type TransactionClient } from '~/server/db';
import { TRPCError } from '@trpc/server';

export const ARCHIVED_GROUP_MESSAGE = 'This group is archived. Unarchive it to make changes.';

/**
 * Archived groups are read-only: no expense in them is added, changed or deleted, and their
 * members, default split and repeating expenses stay as they are. Call it in the transaction that
 * makes the change, so an archive can't slip in between the check and the write.
 */
export const assertGroupNotArchived = async (tx: TransactionClient, groupId: number | null) => {
  if (null === groupId) {
    return;
  }
  const group = await tx.group.findUnique({ where: { id: groupId }, select: { archivedAt: true } });
  if (group?.archivedAt) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: ARCHIVED_GROUP_MESSAGE });
  }
};
