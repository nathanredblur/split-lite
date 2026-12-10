import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createWebHandler } from '~/server/web';

let tempDir = '';
let port = 0;
let missingPort = 0;
const servers: ReturnType<typeof createServer>[] = [];

const listen = async (webDir: string) => {
  const handle = createWebHandler(webDir);
  const server = createServer((req, res) => {
    handle(req, res).catch(() => res.writeHead(500).end());
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  return (server.address() as AddressInfo).port;
};

beforeAll(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'split-lite-web-'));
  const webDir = join(tempDir, 'web');
  await mkdir(join(webDir, '_expo/static/js/web'), { recursive: true });
  await writeFile(join(webDir, 'index.html'), '<!doctype html><title>Split Lite</title>');
  await writeFile(join(webDir, '_expo/static/js/web/entry-abc123.js'), 'console.log(1);');
  await writeFile(join(webDir, 'manifest.webmanifest'), '{}');
  await writeFile(join(tempDir, 'secret.txt'), 'top secret');
  await symlink(join(tempDir, 'secret.txt'), join(webDir, 'leak.txt'));
  port = await listen(webDir);
  missingPort = await listen(join(tempDir, 'not-built'));
});
afterAll(async () => {
  for (const server of servers) {
    server.close();
  }
  await rm(tempDir, { recursive: true, force: true });
});

/** A request with the path sent as is: fetch would resolve `..` before sending it. */
const get = (path: string, method = 'GET', toPort = port) =>
  new Promise<{ status: number; headers: Record<string, unknown>; body: string }>(
    (resolve, reject) => {
      const req = request({ port: toPort, path, method }, (res) => {
        let body = '';
        res.on('data', (chunk: Buffer) => (body += chunk.toString()));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      });
      req.on('error', reject);
      req.end();
    },
  );

describe('web app', () => {
  it('serves index.html at / without caching it', async () => {
    const response = await get('/');

    expect(response.status).toBe(200);
    expect(response.body).toContain('<title>Split Lite</title>');
    expect(response.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(response.headers['cache-control']).toBe('no-cache');
  });

  it('caches hashed bundles for a year', async () => {
    const response = await get('/_expo/static/js/web/entry-abc123.js');

    expect(response.status).toBe(200);
    expect(response.body).toBe('console.log(1);');
    expect(response.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect(response.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('sends the manifest with its MIME type and no-cache', async () => {
    const response = await get('/manifest.webmanifest');

    expect(response.headers['content-type']).toBe('application/manifest+json');
    expect(response.headers['cache-control']).toBe('no-cache');
  });

  it("answers the app's own routes with index.html", async () => {
    const response = await get('/groups/1?tab=balances');

    expect(response.status).toBe(200);
    expect(response.body).toContain('<title>Split Lite</title>');
  });

  it('gives 404 for a missing file, not index.html', async () => {
    const response = await get('/_expo/static/js/web/gone.js');

    expect(response.status).toBe(404);
    expect(response.body).not.toContain('<title>');
  });

  it('answers HEAD without a body and refuses other methods', async () => {
    const head = await get('/', 'HEAD');
    expect(head.status).toBe(200);
    expect(head.body).toBe('');

    expect((await get('/', 'POST')).status).toBe(404);
  });

  it('never serves files outside the folder', async () => {
    for (const path of [
      '/../secret.txt',
      '/..%2Fsecret.txt',
      '/%2e%2e/secret.txt',
      '/_expo/..%2F..%2Fsecret.txt',
      `/${join(tempDir, 'secret.txt')}`,
      '/leak.txt',
    ]) {
      const response = await get(path);
      expect(response.body, path).not.toContain('top secret');
      expect(response.status, path).toBe(404);
    }
  });

  it('refuses malformed paths', async () => {
    expect((await get('/%E0%A4%A')).status).toBe(400);
    expect((await get('/index.html%00.js')).status).toBe(400);
  });

  it('says how to build the app when the folder is missing', async () => {
    const response = await get('/', 'GET', missingPort);

    expect(response.status).toBe(404);
    expect(response.body).toContain('npx expo export --platform web');
  });
});
