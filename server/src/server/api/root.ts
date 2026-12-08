import { authRouter } from '~/server/api/routers/auth';
import { groupRouter } from '~/server/api/routers/group';
import { recurringRouter } from '~/server/api/routers/recurring';
import { userRouter } from '~/server/api/routers/user';
import { createTRPCRouter } from '~/server/api/trpc';

export const appRouter = createTRPCRouter({
  auth: authRouter,
  group: groupRouter,
  recurring: recurringRouter,
  user: userRouter,
});

export type AppRouter = typeof appRouter;
