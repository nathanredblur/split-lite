import { TRPCClientError, httpBatchLink } from '@trpc/client';
import { createTRPCReact } from '@trpc/react-query';
import { type inferRouterInputs, type inferRouterOutputs } from '@trpc/server';
import superjson from 'superjson';

import type { AppRouter } from '~/server/api/root';

import { getAuthToken } from '@/store/authStore';

import { getTrpcUrl } from './authApi';

/** Typed tRPC hooks for the server's router, e.g. `api.user.me.useQuery()`. */
export const api = createTRPCReact<AppRouter>();

/** The hooks' client for one server. Made again when signing in to another one. */
export const createTrpcClient = (serverUrl: string) =>
  api.createClient({
    // AppRouter's types point at the server's copy of superjson. Same library, separate typings.
    transformer: superjson as unknown as AppRouter['_def']['_config']['transformer'],
    links: [
      httpBatchLink({
        url: getTrpcUrl(serverUrl),
        headers: () => {
          const token = getAuthToken();
          return token ? { Authorization: `Bearer ${token}` } : {};
        },
      }),
    ],
  });

export const isUnauthorizedError = (error: unknown) =>
  error instanceof TRPCClientError &&
  ('UNAUTHORIZED' === error.data?.code || 401 === error.data?.httpStatus);

/** e.g. `RouterOutputs['user']['getBalances']` */
export type RouterInputs = inferRouterInputs<AppRouter>;
export type RouterOutputs = inferRouterOutputs<AppRouter>;
