import { type IncomingMessage, type ServerResponse } from 'node:http';

import { createHTTPHandler } from '@trpc/server/adapters/standalone';

import { appRouter } from '~/server/api/root';
import { createTRPCContext } from '~/server/api/trpc';

export const TRPC_PREFIX = '/api/trpc';

const trpcHandler = createHTTPHandler({
  router: appRouter,
  createContext: createTRPCContext,
  onError({ error, path }) {
    if ('INTERNAL_SERVER_ERROR' === error.code) {
      console.error(`tRPC ${path ?? '?'} failed:`, error.cause ?? error);
    }
  },
});

/** Answers a request under TRPC_PREFIX with the API. */
export const handleTrpcRequest = (req: IncomingMessage, res: ServerResponse) => {
  // The standalone adapter reads the procedure from the whole path.
  req.url = req.url?.slice(TRPC_PREFIX.length);
  trpcHandler(req, res).catch((error: unknown) => {
    console.error('tRPC request failed', error);
    if (!res.headersSent) {
      res.writeHead(500).end();
    }
  });
};
