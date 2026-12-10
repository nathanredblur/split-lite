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
import { isSameOrigin } from '~/server/sameOrigin';
import { readSessionCookie } from '~/server/sessionCookie';
import { findSession, getBearerToken } from '~/server/sessions';

/** What the app knows about the signed-in user. Never includes the password hash. */
export type SessionUser = {
  id: number;
  username: string;
  name: string | null;
  currency: string;
};

type Session = { user: SessionUser };

/** How the request proved its session: the native app's bearer token or the web app's cookie. */
type SessionSource = 'bearer' | 'cookie';

/** The HTTP request and response, which procedures need to set or clear the session cookie. */
type HttpExchange = { host: string | undefined; setCookie: (cookie: string) => void };

export const createInnerTRPCContext = (opts: {
  session: Session | null;
  sessionId?: string;
  sessionSource?: SessionSource;
  ip?: string;
  http?: HttpExchange;
}) => ({
  db,
  session: opts.session,
  sessionId: opts.sessionId,
  sessionSource: opts.sessionSource,
  ip: opts.ip ?? 'unknown',
  http: opts.http,
});

/**
 * Reads the native app's bearer token or, without one, the web app's session cookie: requests with
 * neither can only sign in. A browser sends the cookie also with a request another site makes, so
 * any non-GET one with the cookie must come from this server's own page. The address is used only
 * to slow down password guessing (see clientAddress).
 */
export const createTRPCContext = async ({ req, res }: CreateHTTPContextOptions) => {
  const bearer = getBearerToken(req.headers.authorization);
  const cookie = bearer ? undefined : readSessionCookie(req.headers.cookie);
  if (cookie && 'GET' !== req.method && !isSameOrigin(req.headers, { requireOrigin: true })) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Refused a change sent from another site. Open Split Lite at its own address.',
    });
  }

  const ip = clientAddress(req.headers, req.socket.remoteAddress, env.TRUST_CF_CONNECTING_IP);
  const http: HttpExchange = {
    host: req.headers.host,
    setCookie: (value) => res.appendHeader('set-cookie', value),
  };
  const token = bearer ?? cookie;
  const found = token ? await findSession(token) : null;
  if (!found) {
    return createInnerTRPCContext({ session: null, ip, http });
  }

  const { id, username, name, currency } = found.user;
  return createInnerTRPCContext({
    session: { user: { id, username, name, currency } },
    sessionId: found.id,
    sessionSource: bearer ? 'bearer' : 'cookie',
    ip,
    http,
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
