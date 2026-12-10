import { create } from 'zustand';

import { type SessionUser, type SignInResult, signOutSession } from '@/lib/authApi';
import { forgetRegisteredPushToken, getRegisteredPushToken } from '@/lib/push';
import { parseSessionUser } from '@/lib/sessionUser';
import { storage } from '@/lib/storage';
import { useRecentCurrencies } from '@/store/recentCurrencies';
import { clearAddExpenseUser } from '@/store/userState';

const TOKEN_KEY = 'splitlite.sessionToken';
const USER_KEY = 'splitlite.sessionUser';
/** Kept after signing out, so the sign-in screen starts with the last server. */
const SERVER_URL_KEY = 'splitlite.serverUrl';

type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

/** Shared with `authStore.web.ts`, where `token` is always null: the session is a cookie. */
export interface AuthState {
  status: AuthStatus;
  /** The server signed in to, or the last one used. */
  serverUrl: string | null;
  token: string | null;
  /** The user returned at sign-in. Use `api.user.me` for fresh data. */
  user: SessionUser | null;
  /** Reads the saved session on app start. */
  hydrate: () => Promise<void>;
  signIn: (result: SignInResult) => Promise<void>;
  /** Ends the session on the server, then forgets it locally. */
  signOut: () => Promise<void>;
  /** Forgets the session without calling the server, e.g. after a 401. */
  clearSession: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  status: 'loading',
  serverUrl: null,
  token: null,
  user: null,

  hydrate: async () => {
    const [token, rawUser, serverUrl] = await Promise.all([
      storage.getItem(TOKEN_KEY),
      storage.getItem(USER_KEY),
      storage.getItem(SERVER_URL_KEY),
    ]).catch(() => [null, null, null]);

    if (!token || !serverUrl) {
      set({ status: 'signedOut', serverUrl, token: null, user: null });
      return;
    }

    set({ status: 'signedIn', serverUrl, token, user: parseSessionUser(rawUser) });
  },

  signIn: async ({ serverUrl, token, user }) => {
    if (!token) {
      throw new Error('Signing in on iOS or Android needs a session token; the server sent none.');
    }
    await storage.setItem(SERVER_URL_KEY, serverUrl);
    await storage.setItem(TOKEN_KEY, token);
    await storage.setItem(USER_KEY, JSON.stringify(user));
    set({ status: 'signedIn', serverUrl, token, user });
  },

  signOut: async () => {
    const { serverUrl, token, clearSession } = get();

    if (serverUrl && token) {
      const pushToken = await getRegisteredPushToken().catch(() => null);
      await signOutSession(serverUrl, token, pushToken).catch(console.warn);
      await forgetRegisteredPushToken().catch(console.warn);
    }

    await clearSession();
  },

  clearSession: async () => {
    // Every sign-out path (sign out, a 401) ends here: forget this user's state.
    clearAddExpenseUser();
    useRecentCurrencies.getState().clear();
    set({ status: 'signedOut', token: null, user: null });
    await Promise.all([storage.removeItem(TOKEN_KEY), storage.removeItem(USER_KEY)]).catch(
      console.warn,
    );
  },
}));

/** The current token, for non-React code. */
export const getAuthToken = () => useAuthStore.getState().token;

/** The server signed in to, for non-React code. */
export const getServerUrl = () => useAuthStore.getState().serverUrl;
