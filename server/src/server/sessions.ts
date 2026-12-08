import { createHash, randomBytes } from 'node:crypto';

import { db } from '~/server/db';

const hashToken = (token: string) => createHash('sha256').update(token).digest('base64url');

/** Starts an app session and returns its token, which is only ever shown this once. */
export const createSession = async (userId: number) => {
  const token = randomBytes(32).toString('base64url');
  const session = await db.session.create({ data: { userId, tokenHash: hashToken(token) } });
  return { token, sessionId: session.id };
};

/** The session and its user for a bearer token, or null if unknown or the user was removed. */
export const findSession = async (token: string) => {
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session || session.user.deletedAt) {
    return null;
  }
  return session;
};

export const getBearerToken = (authorization: string | undefined) =>
  /^Bearer\s+(\S+)$/i.exec(authorization ?? '')?.[1];
