import { type User as DbUser } from '~/generated/prisma/client';

/** A user as the API sends it: everything but the password hash (see server/db.ts). */
export type User = Omit<DbUser, 'passwordHash'>;

/** Usernames, as the admin page creates them: lower case letters, digits, dot, dash, underscore. */
export const USERNAME_PATTERN = /^[a-z0-9._-]{2,32}$/;

/** The username someone typed, in the stored form, or null if it can't be one. */
export const toUsername = (input: string) => {
  const username = input.trim().toLowerCase();
  return USERNAME_PATTERN.test(username) ? username : null;
};
