/**
 * tRPC setup: the request context (database and signed-in user), and the procedures routers are
 * built from.
 */
import { initTRPC, TRPCError } from '@trpc/server';
import { type CreateHTTPContextOptions } from '@trpc/server/adapters/standalone';
import superjson from 'superjson';
import { z, ZodError } from 'zod';

import { env } from '~/env';
import { clientAddress } from '~/server/clientAddress';
import { db } from '~/server/db';
import { findSession, getBearerToken } from '~/server/sessions';

/** What the app knows about the signed-in user. Never includes the password hash. */
export type SessionUser = {
  id: number;
  username: string;
  name: string | null;
  currency: string;
};

type Session = { user: SessionUser };

export const createInnerTRPCContext = (opts: {
  session: Session | null;
  sessionId?: string;
  ip?: string;
}) => ({
  db,
  session: opts.session,
  sessionId: opts.sessionId,
  ip: opts.ip ?? 'unknown',
});

/**
 * Reads the app's bearer token, if any: requests without one can only sign in. The address is used
 * only to slow down password guessing (see clientAddress).
 */
export const createTRPCContext = async ({ req }: CreateHTTPContextOptions) => {
  const token = getBearerToken(req.headers.authorization);
  const ip = clientAddress(req.headers, req.socket.remoteAddress, env.TRUST_CF_CONNECTING_IP);
  const found = token ? await findSession(token) : null;
  if (!found) {
    return createInnerTRPCContext({ session: null, ip });
  }

  const { id, username, name, currency } = found.user;
  return createInnerTRPCContext({
    session: { user: { id, username, name, currency } },
    sessionId: found.id,
    ip,
  });
};

type Context = Awaited<ReturnType<typeof createTRPCContext>>;

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        zodError: error.cause instanceof ZodError ? error.cause.flatten() : null,
      },
    };
  },
});

export const createTRPCRouter = t.router;
export const createCallerFactory = t.createCallerFactory;

export const publicProcedure = t.procedure;

/** Only for a signed-in user: `ctx.session.user` is always set. */
export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.session) {
    throw new TRPCError({ code: 'UNAUTHORIZED' });
  }
  return next({ ctx: { session: ctx.session } });
});

/** Only for members of the group in `input.groupId`. */
export const groupProcedure = protectedProcedure
  .input(z.object({ groupId: z.number() }))
  .use(async ({ ctx, input: { groupId }, next }) => {
    const groupUser = await ctx.db.groupUser.findFirst({
      where: { groupId, userId: ctx.session.user.id },
    });
    if (!groupUser) {
      throw new TRPCError({ message: 'Not a group member', code: 'FORBIDDEN' });
    }
    return next({ ctx });
  });
