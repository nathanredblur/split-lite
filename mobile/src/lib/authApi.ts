/**
 * Signing in and out, and API clients for code outside React. Everything goes through the
 * server's tRPC API at `<server URL>/api/trpc`.
 */
import { TRPCClientError, createTRPCProxyClient, httpLink } from '@trpc/client';
import { Platform } from 'react-native';
import superjson from 'superjson';

import type { AppRouter } from '~/server/api/root';
import type { SessionUser } from '~/server/api/trpc';

export type { SessionUser };

const REQUEST_TIMEOUT_MS = 20_000;

/**
 * On web the session is an HttpOnly cookie of the page's own origin (spec §1.2): requests send it,
 * and never an `Authorization` header. Native apps send a bearer token instead.
 */
export const withWebCredentials = (init?: RequestInit): RequestInit | undefined =>
  'web' === Platform.OS ? { ...init, credentials: 'same-origin' } : init;

/** A request that never answers would leave the sign-in screen spinning. */
const fetchWithTimeout: typeof fetch = (input, init) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  return fetch(input, { ...withWebCredentials(init), signal: controller.signal }).finally(() =>
    clearTimeout(timeout),
  );
};

export const getTrpcUrl = (serverUrl: string) => `${serverUrl}/api/trpc`;

/** A client with an explicit server and token, for calls made outside React. */
export const createApiClient = (serverUrl: string, sessionToken?: string) =>
  createTRPCProxyClient<AppRouter>({
    // AppRouter's types point at the server's copy of superjson. Same library, separate typings.
    transformer: superjson as unknown as AppRouter['_def']['_config']['transformer'],
    links: [
      httpLink({
        url: getTrpcUrl(serverUrl),
        fetch: fetchWithTimeout,
        headers: () => (sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
      }),
    ],
  });

export const isUnauthorizedError = (error: unknown) =>
  error instanceof TRPCClientError &&
  ('UNAUTHORIZED' === error.data?.code || 401 === error.data?.httpStatus);

export class AuthApiError extends Error {}

/** The server's message, or a hint to check the address when it didn't answer like Split Lite. */
const toAuthError = (error: unknown, serverUrl: string) => {
  if (error instanceof TRPCClientError && error.data?.httpStatus) {
    return new AuthApiError(error.message);
  }
  return new AuthApiError(
    `Could not reach a Split Lite server at ${serverUrl}. Check the address and your connection.`,
  );
};

/** `token` is null on web, where the session is a cookie the page can't read. */
export type SignInResult = { serverUrl: string; token: string | null; user: SessionUser };

export const signIn = async (
  serverUrl: string,
  username: string,
  password: string,
): Promise<SignInResult> => {
  const isWeb = 'web' === Platform.OS;
  const result = await createApiClient(serverUrl)
    .auth.login.mutate({ username, password, ...(isWeb ? { session: 'cookie' as const } : {}) })
    .catch((error: unknown) => {
      throw toAuthError(error, serverUrl);
    });
  if (isWeb) {
    return { serverUrl, token: null, user: result.user };
  }
  if (!result.token) {
    throw new AuthApiError(`The server at ${serverUrl} did not return a session token.`);
  }
  return { serverUrl, ...result };
};

/** Ends the session on the server, after unregistering this device's push token. */
export const signOutSession = async (
  serverUrl: string,
  sessionToken: string,
  pushToken: string | null,
) => {
  const client = createApiClient(serverUrl, sessionToken);
  if (pushToken) {
    await client.user.unregisterPushToken.mutate({ token: pushToken }).catch(console.warn);
  }
  await client.auth.logout.mutate();
};
