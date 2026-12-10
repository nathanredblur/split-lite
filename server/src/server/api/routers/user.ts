import { SplitType } from '~/generated/prisma/client';
import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { createTRPCRouter, protectedProcedure } from '~/server/api/trpc';
import { db } from '~/server/db';
import { getVapidKeys } from '~/server/webPush';
import { DEVICE_PLATFORMS, isValidExpoPushToken } from '~/utils/expoPush';
import {
  addFriendship,
  assertCanSavePersonalExpense,
  canViewExpense,
  deleteFriendship,
} from '../services/accessControl';
import { getBalanceBreakdownWithFriend } from '../services/balanceBreakdown';
import { runBalanceTransaction } from '../services/balanceTransaction';
import { withPayers } from '../services/expensePayers';
import { sendRecurringStatusPushNotification } from '../services/notificationService';
import { pauseRulesWith, recurrenceInputSchema } from '../services/recurringService';
import {
  addUserExpense,
  deleteExpense,
  editExpense,
  getCompleteFriendsDetails,
  getCompleteGroupDetails,
} from '../services/splitService';

/** An expense as the app sends it, for a friend or (with `groupId`) a group. */
export const expenseInputSchema = z.object({
  paidBy: z.number(),
  name: z.string(),
  category: z.string(),
  amount: z.number(),
  splitType: z.nativeEnum(SplitType),
  currency: z.string(),
  participants: z.array(z.object({ userId: z.number(), amount: z.number() })),
  /** Who paid how much, when several people paid. Omitted: `paidBy` paid it all. */
  payers: z.array(z.object({ userId: z.number(), amount: z.number() })).optional(),
  expenseDate: z.date().optional(),
  expenseId: z.string().optional(),
  /** How a new expense repeats. For an edit, `null` stops it repeating. */
  recurrence: recurrenceInputSchema.nullable().optional(),
});

/** The service's view of an expense input, by the signed-in user. */
export const toExpenseInput = (
  {
    expenseId: _expenseId,
    recurrence: _recurrence,
    expenseDate,
    ...input
  }: z.infer<typeof expenseInputSchema>,
  currentUserId: number,
) => ({ ...input, currentUserId, expenseDate: expenseDate ?? new Date() });

export const userRouter = createTRPCRouter({
  me: protectedProcedure.query(async ({ ctx }) => {
    return ctx.session.user;
  }),

  getBalances: protectedProcedure.query(async ({ ctx }) => {
    const balancesRaw = await db.balance.findMany({
      where: {
        userId: ctx.session.user.id,
      },
      orderBy: {
        amount: 'desc',
      },
      include: {
        friend: true,
      },
    });

    const balances = balancesRaw
      .reduce(
        (acc, current) => {
          const existing = acc.findIndex((item) => item.friendId === current.friendId);
          if (existing === -1) {
            acc.push(current);
          } else {
            const existingItem = acc[existing];
            if (existingItem) {
              if (Math.abs(existingItem.amount) > Math.abs(current.amount)) {
                acc[existing] = { ...existingItem, hasMore: true };
              } else {
                acc[existing] = { ...current, hasMore: true };
              }
            }
          }
          return acc;
        },
        [] as ((typeof balancesRaw)[number] & { hasMore?: boolean })[],
      )
      .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));

    const cumulatedBalances = await db.balance.groupBy({
      by: ['currency'],
      _sum: {
        amount: true,
      },
      where: {
        userId: ctx.session.user.id,
      },
    });

    const youOwe: Array<{ currency: string; amount: number }> = [];
    const youGet: Array<{ currency: string; amount: number }> = [];

    for (const b of cumulatedBalances) {
      const sumAmount = b._sum.amount;
      if (sumAmount && sumAmount > 0) {
        youGet.push({ currency: b.currency, amount: sumAmount ?? 0 });
      } else if (sumAmount && sumAmount < 0) {
        youOwe.push({ currency: b.currency, amount: sumAmount ?? 0 });
      }
    }

    return { balances, cumulatedBalances, youOwe, youGet };
  }),

  getFriends: protectedProcedure.query(async ({ ctx }) => {
    const [balanceWithFriends, friendships] = await Promise.all([
      db.balance.findMany({
        where: {
          userId: ctx.session.user.id,
        },
        select: {
          friendId: true,
        },
        distinct: ['friendId'],
      }),
      db.friendship.findMany({
        where: {
          userId: ctx.session.user.id,
        },
        select: {
          friendId: true,
        },
      }),
    ]);

    const friendsIds = [...new Set([...balanceWithFriends, ...friendships].map((f) => f.friendId))];

    // Someone who deleted their account can't be added to anything new
    const friends = await db.user.findMany({
      where: {
        id: {
          in: friendsIds,
        },
        deletedAt: null,
      },
    });

    return friends;
  }),

  /** Adds someone with an account on this server as a friend, by their username. */
  addFriend: protectedProcedure
    .input(z.object({ username: z.string().trim().min(1) }))
    .mutation(async ({ input, ctx: { session } }) => {
      const friend = await db.user.findUnique({
        where: { username: input.username.toLowerCase() },
      });
      if (!friend || friend.deletedAt) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `No one is called "${input.username}"` });
      }
      if (friend.id === session.user.id) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: "You can't add yourself" });
      }

      await addFriendship(session.user.id, friend.id);
      return friend;
    }),

  addOrEditExpense: protectedProcedure
    .input(expenseInputSchema)
    .mutation(async ({ input, ctx }) => {
      await assertCanSavePersonalExpense(ctx.session.user.id, input);

      const expense = toExpenseInput(input, ctx.session.user.id);
      return input.expenseId
        ? editExpense(input.expenseId, expense, input.recurrence)
        : addUserExpense(expense, input.recurrence ?? undefined);
    }),

  getExpensesWithFriend: protectedProcedure
    .input(z.object({ friendId: z.number() }))
    .query(async ({ input, ctx }) => {
      const expenses = await db.expense.findMany({
        where: {
          OR: [
            {
              paidBy: ctx.session.user.id,
              expenseParticipants: {
                some: {
                  userId: input.friendId,
                },
              },
            },
            {
              paidBy: input.friendId,
              expenseParticipants: {
                some: {
                  userId: ctx.session.user.id,
                },
              },
            },
          ],
          AND: [
            {
              deletedBy: null,
            },
          ],
        },
        orderBy: {
          expenseDate: 'desc',
        },
        include: {
          expenseParticipants: {
            where: {
              OR: [
                {
                  userId: ctx.session.user.id,
                },
                {
                  userId: input.friendId,
                },
              ],
            },
          },
          group: { select: { name: true } },
        },
      });

      // Only the two people's rows are loaded above; name everyone who paid.
      return withPayers(db, expenses);
    }),

  getBalancesWithFriend: protectedProcedure
    .input(z.object({ friendId: z.number() }))
    .query(async ({ input, ctx }) => {
      const balances = db.balance.findMany({
        where: {
          userId: ctx.session.user.id,
          friendId: input.friendId,
          amount: {
            not: 0,
          },
        },
      });

      return balances;
    }),

  getBalanceBreakdownWithFriend: protectedProcedure
    .input(z.object({ friendId: z.number() }))
    .query(({ input, ctx }) => getBalanceBreakdownWithFriend(ctx.session.user.id, input.friendId)),

  getExpenseDetails: protectedProcedure
    .input(z.object({ expenseId: z.string() }))
    .query(async ({ input, ctx }) => {
      const expense = await db.expense.findUnique({
        where: {
          id: input.expenseId,
        },
        include: {
          expenseParticipants: {
            include: {
              user: true,
            },
          },
          expenseNotes: true,
          addedByUser: true,
          paidByUser: true,
          deletedByUser: true,
          updatedByUser: true,
          group: true,
          recurring: { select: { id: true, frequency: true, status: true } },
        },
      });

      if (!expense || !(await canViewExpense(ctx.session.user.id, expense))) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Expense not found' });
      }

      return expense;
    }),

  updateUserDetail: protectedProcedure
    .input(z.object({ name: z.string().optional(), currency: z.string().optional() }))
    .mutation(async ({ input, ctx }) => {
      const user = await db.user.update({
        where: {
          id: ctx.session.user.id,
        },
        data: {
          ...input,
        },
      });

      return user;
    }),

  getAllExpenses: protectedProcedure.query(async ({ ctx }) => {
    const expenses = await db.expenseParticipant.findMany({
      where: {
        userId: ctx.session.user.id,
      },
      orderBy: {
        expense: {
          createdAt: 'desc',
        },
      },
      include: {
        expense: {
          include: {
            paidByUser: {
              select: {
                name: true,
                username: true,
                id: true,
              },
            },
            deletedByUser: {
              select: {
                name: true,
                username: true,
                id: true,
              },
            },
            group: { select: { name: true } },
          },
        },
      },
    });

    const payers = await withPayers(
      db,
      expenses.map((row) => ({ id: row.expenseId })),
    );
    return expenses.map((row, index) => ({
      ...row,
      expense: { ...row.expense, payers: payers[index]!.payers },
    }));
  }),

  deleteExpense: protectedProcedure
    .input(z.object({ expenseId: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const expenseParticipant = await db.expenseParticipant.findUnique({
        where: {
          expenseId_userId: {
            expenseId: input.expenseId,
            userId: ctx.session.user.id,
          },
        },
      });

      if (!expenseParticipant) {
        throw new TRPCError({
          code: 'UNAUTHORIZED',
          message: 'You are not the participant of the expense',
        });
      }

      await deleteExpense(input.expenseId, ctx.session.user.id);
    }),

  getFriend: protectedProcedure
    .input(z.object({ friendId: z.number() }))
    .query(async ({ input, ctx }) => {
      const friend = await db.user.findUnique({
        where: {
          id: input.friendId,
          OR: [
            {
              userBalances: {
                some: {
                  friendId: ctx.session.user.id,
                },
              },
            },
            {
              friendships: {
                some: {
                  friendId: ctx.session.user.id,
                },
              },
            },
          ],
        },
      });

      return friend;
    }),

  /**
   * Saves the native app's Expo push token, taking it over if another account had it. It's tied to
   * the app session that sent it, so it goes away when that session ends.
   */
  registerPushToken: protectedProcedure
    .input(
      z.object({
        token: z.string().max(255).refine(isValidExpoPushToken, 'Invalid Expo push token'),
        platform: z.enum(DEVICE_PLATFORMS),
        deviceName: z.string().trim().max(100).nullish(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const device = {
        userId: ctx.session.user.id,
        sessionId: ctx.sessionId ?? null,
        platform: input.platform,
        deviceName: input.deviceName ?? null,
      };
      await db.devicePushToken.upsert({
        where: { token: input.token },
        create: { token: input.token, ...device },
        update: device,
      });
    }),

  /** Stops notifications to this device, e.g. before signing out of the app. */
  unregisterPushToken: protectedProcedure
    .input(z.object({ token: z.string().max(255) }))
    .mutation(async ({ input, ctx }) => {
      await db.devicePushToken.deleteMany({
        where: { token: input.token, userId: ctx.session.user.id },
      });
    }),

  /** The key the web app subscribes with (`applicationServerKey`), base64url. */
  webPushPublicKey: protectedProcedure.query(() => getVapidKeys().publicKey),

  /**
   * Saves the web app's push subscription, taking it over if another account had it. Like the
   * native token, it's tied to the session that sent it and goes away when that session ends.
   */
  registerWebPushSubscription: protectedProcedure
    .input(
      z.object({
        endpoint: z.string().url().max(2048).startsWith('https://'),
        keys: z.object({
          p256dh: z.string().min(1).max(255),
          auth: z.string().min(1).max(255),
        }),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const subscription = {
        userId: ctx.session.user.id,
        sessionId: ctx.sessionId ?? null,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
      };
      await db.webPushSubscription.upsert({
        where: { endpoint: input.endpoint },
        create: { endpoint: input.endpoint, ...subscription },
        update: subscription,
      });
    }),

  /** Stops notifications to this browser, e.g. when they're turned off or before signing out. */
  unregisterWebPushSubscription: protectedProcedure
    .input(z.object({ endpoint: z.string().max(2048) }))
    .mutation(async ({ input, ctx }) => {
      await db.webPushSubscription.deleteMany({
        where: { endpoint: input.endpoint, userId: ctx.session.user.id },
      });
    }),

  deleteFriend: protectedProcedure
    .input(z.object({ friendId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const pausedIds = await runBalanceTransaction(async (tx) => {
        // Rules are locked first, like everywhere else; a failing check below undoes this.
        const friend = await tx.user.findUnique({
          where: { id: input.friendId },
          select: { name: true, username: true },
        });
        const pausedIds = await pauseRulesWith(tx, {
          groupId: null,
          userIds: [ctx.session.user.id, input.friendId],
          reason: `${ctx.session.user.name ?? ctx.session.user.username} and ${friend?.name ?? friend?.username ?? 'someone'} aren't friends anymore`,
        });

        const friendBalances = await tx.balance.findMany({
          where: {
            OR: [
              { userId: ctx.session.user.id, friendId: input.friendId },
              { userId: input.friendId, friendId: ctx.session.user.id },
            ],
            amount: {
              not: 0,
            },
          },
        });

        if (friendBalances.length > 0) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'You have outstanding balances with this friend',
          });
        }

        await tx.balance.deleteMany({
          where: {
            OR: [
              { userId: ctx.session.user.id, friendId: input.friendId },
              { userId: input.friendId, friendId: ctx.session.user.id },
            ],
          },
        });

        return pausedIds;
      });

      await deleteFriendship(ctx.session.user.id, input.friendId);
      pausedIds.forEach((id) => {
        sendRecurringStatusPushNotification(id).catch(console.error);
      });
    }),

  downloadData: protectedProcedure.mutation(async ({ ctx }) => {
    const user = ctx.session.user;

    const friends = await getCompleteFriendsDetails(user.id);
    const groups = await getCompleteGroupDetails(user.id);

    return { friends, groups };
  }),
});
