import type { SessionUser } from '~/server/api/trpc';

/** The user saved at sign-in, or null when missing or unreadable. */
export const parseSessionUser = (raw: string | null): SessionUser | null => {
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as SessionUser;
  } catch {
    return null;
  }
};

/** What asking the server for the web session's user (`user.me`) gave on app start. */
export type SessionCheck =
  { kind: 'valid'; user: SessionUser } | { kind: 'unauthorized' } | { kind: 'unreachable' };

/**
 * The signed-in user after checking the web session's cookie, or null to show sign-in. A server
 * that doesn't answer keeps the saved user, so a flaky connection doesn't sign anyone out.
 */
export const userAfterSessionCheck = (
  saved: SessionUser | null,
  check: SessionCheck,
): SessionUser | null => {
  switch (check.kind) {
    case 'valid':
      return check.user;
    case 'unauthorized':
      return null;
    case 'unreachable':
      return saved;
  }
};
