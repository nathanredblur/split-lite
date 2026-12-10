import { createServer } from 'node:http';

import { createHTTPHandler } from '@trpc/server/adapters/standalone';

import { env } from '~/env';
import { handleAdminRequest } from '~/server/admin/routes';
import { appRouter } from '~/server/api/root';
import { startRecurringRunner } from '~/server/api/services/recurringRunner';
import { createTRPCContext } from '~/server/api/trpc';
import { db } from '~/server/db';

const TRPC_PREFIX = '/api/trpc';

const trpcHandler = createHTTPHandler({
  router: appRouter,
  createContext: createTRPCContext,
  onError({ error, path }) {
    if ('INTERNAL_SERVER_ERROR' === error.code) {
      console.error(`tRPC ${path ?? '?'} failed:`, error.cause ?? error);
    }
  },
});

const server = createServer((req, res) => {
  const path = (req.url ?? '/').split('?')[0];

  if (path?.startsWith(`${TRPC_PREFIX}/`)) {
    // The standalone adapter reads the procedure from the whole path.
    req.url = req.url?.slice(TRPC_PREFIX.length);
    trpcHandler(req, res).catch((error: unknown) => {
      console.error('tRPC request failed', error);
      res.writeHead(500).end();
    });
    return;
  }

  if ('/health' === path) {
    res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
    return;
  }

  if ('/' === path) {
    res.writeHead(302, { location: '/admin' }).end();
    return;
  }

  handleAdminRequest(req, res)
    .then((handled) => {
      if (!handled) {
        res.writeHead(404).end();
      }
    })
    .catch((error: unknown) => {
      console.error(`${req.method} ${path} failed`, error);
      if (!res.headersSent) {
        res.writeHead(500).end('Something went wrong. See the server log.');
      }
    });
});

server.listen(env.PORT, () => {
  console.info(`Split Lite server on http://localhost:${env.PORT} (admin page: /admin)`);
  startRecurringRunner();
});

const shutdown = () => {
  server.close();
  db.$disconnect().finally(() => process.exit(0));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
