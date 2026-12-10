import { createServer } from 'node:http';

import { env } from '~/env';
import { handleAdminRequest } from '~/server/admin/routes';
import { TRPC_PREFIX, handleTrpcRequest } from '~/server/api/http';
import { startRecurringRunner } from '~/server/api/services/recurringRunner';
import { db } from '~/server/db';
import { createWebHandler } from '~/server/web';

const handleWebRequest = createWebHandler(env.WEB_DIR);

const server = createServer((req, res) => {
  const path = (req.url ?? '/').split('?')[0];

  if (path?.startsWith(`${TRPC_PREFIX}/`)) {
    handleTrpcRequest(req, res);
    return;
  }

  if ('/health' === path) {
    res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
    return;
  }

  handleAdminRequest(req, res)
    .then((handled) => (handled ? undefined : handleWebRequest(req, res)))
    .catch((error: unknown) => {
      console.error(`${req.method} ${path} failed`, error);
      if (!res.headersSent) {
        res.writeHead(500).end('Something went wrong. See the server log.');
      }
    });
});

server.listen(env.PORT, () => {
  console.info(`Split Lite server on http://localhost:${env.PORT} (admin page: /admin)`);
  console.info(`Web app from ${env.WEB_DIR}`);
  startRecurringRunner();
});

const shutdown = () => {
  server.close();
  db.$disconnect().finally(() => process.exit(0));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
