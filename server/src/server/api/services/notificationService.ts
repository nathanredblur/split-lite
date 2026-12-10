import { SplitType } from '~/generated/prisma/client';
import { db } from '~/server/db';
import { getDevicePushTokens, sendExpoPushNotifications } from '~/server/expoPush';
import { getWebPushSubscriptions, sendWebPushNotifications } from '~/server/webPush';
import { type NativePushData, getExpensePushUrl } from '~/utils/expoPush';
import { formatPayerNames, isMultiPayer, orderPayers } from '~/utils/multiPayer';
import { toFixedNumber } from '~/utils/numbers';

/** Every notification goes out here, the same to the users' app devices and installed web apps. */
const sendToUsers = async (userIds: number[], pushData: NativePushData) => {
  const [tokens, subscriptions] = await Promise.all([
    getDevicePushTokens(userIds),
    getWebPushSubscriptions(userIds),
  ]);
  await Promise.all([
    sendExpoPushNotifications(tokens, pushData),
    sendWebPushNotifications(subscriptions, pushData),
  ]);
};

/** Who paid an expense, e.g. "Alice" or, when several people paid, "Alice and Bob". */
const getPayersText = (expense: {
  paidByUser: { name: string | null; username: string };
  expenseParticipants: {
    userId: number;
    paid: number | null;
    user: { name: string | null; username: string };
  }[];
}) => {
  const nameOf = (user: { name: string | null; username: string }) =>
    user.name ?? user.username ?? 'Someone';
  if (!isMultiPayer(expense.expenseParticipants)) {
    return nameOf(expense.paidByUser);
  }

  // The primary payer first, then everyone else who paid the most.
  const payers = orderPayers(expense.expenseParticipants);
  return formatPayerNames(payers.map((payer) => nameOf(payer.user)));
};

export async function sendExpensePushNotification(expenseId: string) {
  const expense = await db.expense.findUnique({
    where: {
      id: expenseId,
    },
    select: {
      id: true,
      groupId: true,
      paidBy: true,
      amount: true,
      currency: true,
      addedBy: true,
      name: true,
      deletedBy: true,
      splitType: true,
      deletedByUser: {
        select: {
          name: true,
          username: true,
        },
      },
      expenseParticipants: {
        select: {
          userId: true,
          paid: true,
          user: { select: { name: true, username: true } },
        },
      },
      paidByUser: {
        select: {
          name: true,
          username: true,
        },
      },
      addedByUser: {
        select: {
          name: true,
          username: true,
        },
      },
      updatedByUser: {
        select: {
          name: true,
          username: true,
        },
      },
    },
  });

  if (!expense) {
    return;
  }

  const participants = expense.deletedBy
    ? expense.expenseParticipants.map((p) => p.userId).filter((e) => e !== expense.deletedBy)
    : expense.expenseParticipants.map((p) => p.userId).filter((e) => e !== expense.addedBy);

  const pushData = expense.deletedBy
    ? {
        title: `${expense.deletedByUser?.name ?? expense.deletedByUser?.username}`,
        message: `Deleted ${expense.name}`,
      }
    : expense.updatedByUser
      ? {
          title: `${expense.updatedByUser.name ?? expense.updatedByUser.username}`,
          message: `Updated ${expense.name} ${expense.currency} ${toFixedNumber(expense.amount)}`,
        }
      : expense.splitType === SplitType.SETTLEMENT
        ? {
            title: `${expense.addedByUser.name ?? expense.addedByUser.username}`,
            message: `${expense.paidByUser.name ?? expense.paidByUser.username} settled up ${expense.currency} ${toFixedNumber(expense.amount)}`,
          }
        : {
            title: `${expense.addedByUser.name ?? expense.addedByUser.username}`,
            message: `${getPayersText(expense)} paid  ${expense.currency} ${toFixedNumber(expense.amount)} for ${expense.name}`,
          };

  await sendToUsers(participants, { ...pushData, url: getExpensePushUrl(expense) });
}

/** Tells the other members of a group that its default split was changed or removed. */
export async function sendDefaultSplitPushNotification(
  groupId: number,
  changedBy: number,
  isSet: boolean,
) {
  const group = await db.group.findUnique({
    where: { id: groupId },
    select: {
      name: true,
      groupUsers: { select: { userId: true, user: { select: { name: true, username: true } } } },
    },
  });

  if (!group) {
    return;
  }

  const user = group.groupUsers.find((groupUser) => groupUser.userId === changedBy)?.user;
  await sendToUsers(
    group.groupUsers.map((groupUser) => groupUser.userId).filter((userId) => userId !== changedBy),
    {
      title: group.name,
      message: `${user?.name ?? user?.username ?? 'A member'} ${isSet ? 'changed' : 'removed'} the default split`,
      url: `/groups/${groupId}`,
    },
  );
}

/** Tells the creator of a recurring expense that it was paused or stopped, and why. */
export async function sendRecurringStatusPushNotification(recurringId: number) {
  const rule = await db.recurringExpense.findUnique({
    where: { id: recurringId },
    select: {
      createdById: true,
      groupId: true,
      status: true,
      statusReason: true,
      occurrences: {
        orderBy: { occurrenceDate: 'desc' },
        take: 1,
        select: { id: true, name: true },
      },
    },
  });

  // Without a creator (their account is gone) there's no one to tell.
  if (!rule || 'ACTIVE' === rule.status || null === rule.createdById) {
    return;
  }

  const latest = rule.occurrences[0];
  await sendToUsers([rule.createdById], {
    title: `${latest?.name ?? 'A recurring expense'} ${'PAUSED' === rule.status ? 'paused' : 'stopped'}`,
    message: rule.statusReason ?? '',
    url: latest
      ? `/expenses/${latest.id}`
      : null === rule.groupId
        ? '/activity'
        : `/groups/${rule.groupId}`,
  });
}

/** Tells creators that their recurring expenses went away with their group. */
export async function sendRecurringGroupDeletedPushNotification(
  rules: Array<{ createdById: number; name: string }>,
  groupName: string,
) {
  await Promise.all(
    rules.map((rule) =>
      sendToUsers([rule.createdById], {
        title: `${rule.name} stopped`,
        message: `The group ${groupName} was deleted`,
        url: '/groups',
      }),
    ),
  );
}
