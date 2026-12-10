/**
 * `authStore.ts` for the web build. The session is an HttpOnly cookie set by the server (spec
 * §1.2): no token here or in storage, only the user's non-secret details in localStorage. The
 * server is always the page's own origin.
 */
import { create } from 'zustand';

import { createApiClient, isUnauthorizedError } from '@/lib/authApi';
import { removePushOnSignOut } from '@/lib/push.web';
import { serverUrlFromOrigin } from '@/lib/serverUrl';
import { type SessionCheck, parseSessionUser, userAfterSessionCheck } from '@/lib/sessionUser';
import { storage } from '@/lib/storage';
import type { AuthState } from '@/store/authStore';
import { useRecentCurrencies } from '@/store/recentCurrencies';
import { clearAddExpenseUser } from '@/store/userState';

const USER_KEY = 'splitlite.sessionUser';

const getOriginServerUrl = () => serverUrlFromOrigin(globalThis.location.origin);

/** Asks the server who the session cookie belongs to. */
const checkSession = async (serverUrl: string): Promise<SessionCheck> => {
  try {
    return { kind: 'valid', user: await createApiClient(serverUrl).user.me.query() };
  } catch (error) {
    if (isUnauthorizedError(error)) {
      return { kind: 'unauthorized' };
    }
    console.warn('Could not check the session with the server; using the saved user.', error);
    return { kind: 'unreachable' };
  }
};

export const useAuthStore = create<AuthState>()((set, get) => ({
  status: 'loading',
  serverUrl: null,
  token: null,
  user: null,

  hydrate: async () => {
    const serverUrl = getOriginServerUrl();
    const saved = parseSessionUser(await storage.getItem(USER_KEY).catch(() => null));
    // Never signed in on this browser: skip the check, which would only log a 401 in the console.
    const user = saved ? userAfterSessionCheck(saved, await checkSession(serverUrl)) : null;

    if (!user) {
      set({ serverUrl });
      await get().clearSession();
      return;
    }

    await storage.setItem(USER_KEY, JSON.stringify(user)).catch(console.warn);
    set({ status: 'signedIn', serverUrl, token: null, user });
  },

  signIn: async ({ serverUrl, user }) => {
    await storage.setItem(USER_KEY, JSON.stringify(user));
    set({ status: 'signedIn', serverUrl, token: null, user });
  },

  signOut: async () => {
    const serverUrl = get().serverUrl ?? getOriginServerUrl();
    // Needs the session, so it goes first; signing out goes on even if it fails.
    await removePushOnSignOut().catch(console.warn);
    // The server expires the cookie; without that call it stays valid until it does.
    await createApiClient(serverUrl).auth.logout.mutate().catch(console.warn);
    await get().clearSession();
  },

  clearSession: async () => {
    // Every sign-out path (sign out, a 401) ends here: forget this user's state.
    clearAddExpenseUser();
    useRecentCurrencies.getState().clear();
    set({ status: 'signedOut', token: null, user: null });
    await storage.removeItem(USER_KEY).catch(console.warn);
  },
}));

/** Always null on web: the session cookie is out of the page's reach. */
export const getAuthToken = (): string | null => null;

/** The page's own server, for non-React code. */
export const getServerUrl = () => useAuthStore.getState().serverUrl;
