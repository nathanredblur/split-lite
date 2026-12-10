import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import {
  type SessionUser,
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from '~/server/api/trpc';
import { clearFailures, getRetryAfterSeconds, recordFailure } from '~/server/loginThrottle';
import { verifyPassword } from '~/server/password';
import { expiredSessionCookie, sessionCookie } from '~/server/sessionCookie';
import { createSession } from '~/server/sessions';

const WRONG_LOGIN_MESSAGE = 'Wrong username or password';

export const authRouter = createTRPCRouter({
  /**
   * Signs in with the username and password the admin set. Returns the session token, or with
   * `session: 'cookie'` (the web app) sets it as an HttpOnly cookie so page scripts never see it.
   */
  login: publicProcedure
    .input(
      z.object({
        username: z.string().trim().min(1).max(64),
        password: z.string().max(256),
        session: z.enum(['token', 'cookie']).default('token'),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const username = input.username.toLowerCase();
      const retryAfter = getRetryAfterSeconds(username, ctx.ip);
      if (retryAfter) {
        throw new TRPCError({
          code: 'TOO_MANY_REQUESTS',
          message: `Too many wrong passwords. Try again in ${Math.ceil(retryAfter / 60)} minutes.`,
        });
      }

      const user = await ctx.db.user.findUnique({
        where: { username },
        omit: { passwordHash: false },
      });
      const isValid =
        !!user && !user.deletedAt && (await verifyPassword(input.password, user.passwordHash));
      if (!user || !isValid) {
        recordFailure(username, ctx.ip);
        throw new TRPCError({ code: 'UNAUTHORIZED', message: WRONG_LOGIN_MESSAGE });
      }

      const { http } = ctx;
      if ('cookie' === input.session && !http) {
        throw new Error('auth.login with session "cookie" needs an HTTP request to answer.');
      }

      clearFailures(username, ctx.ip);
      const { token } = await createSession(user.id);
      const sessionUser: SessionUser = {
        id: user.id,
        username: user.username,
        name: user.name,
        currency: user.currency,
      };
      if (http && 'cookie' === input.session) {
        http.setCookie(sessionCookie(token, http.host));
        return { user: sessionUser };
      }
      return { token, user: sessionUser };
    }),

  /**
   * Ends this app's session, and expires the browser's cookie if that's how it signed in. Its push
   * token goes with it.
   */
  logout: protectedProcedure.mutation(async ({ ctx }) => {
    if (ctx.sessionId) {
      await ctx.db.session.deleteMany({ where: { id: ctx.sessionId } });
    }
    if (ctx.http && 'cookie' === ctx.sessionSource) {
      ctx.http.setCookie(expiredSessionCookie(ctx.http.host));
    }
  }),
});
