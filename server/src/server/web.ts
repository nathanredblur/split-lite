/** Serves the web app (the Expo web export of mobile/) from a folder: see docs/spec/web.md §1.3. */
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';

const MIME_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/** Bundles have a content hash in their name, so they never change. */
const IMMUTABLE_PREFIX = '/_expo/static/';

const buildHint = (webDir: string) =>
  `The web app is not built: ${webDir} has no index.html. Build it with ` +
  '`cd mobile && npx expo export --platform web --output-dir ../server/web`, or set WEB_DIR to ' +
  'the folder that holds it.';

const cacheControl = (urlPath: string) =>
  urlPath.startsWith(IMMUTABLE_PREFIX) ? 'public, max-age=31536000, immutable' : 'no-cache';

/** The decoded path, or null when it can't be a file name (bad escapes, NUL bytes). */
const decodePath = (pathname: string) => {
  try {
    const decoded = decodeURIComponent(pathname);
    return decoded.includes('\0') ? null : decoded;
  } catch {
    return null;
  }
};

/** The real path of a regular file inside `root`, or null. Symlinks out of `root` don't count. */
const findFile = async (root: string, urlPath: string) => {
  const candidate = resolve(root, `.${urlPath}`);
  if (!candidate.startsWith(root + sep)) {
    return null;
  }
  try {
    const real = await realpath(candidate);
    if (!real.startsWith(root + sep) || !(await stat(real)).isFile()) {
      return null;
    }
    return real;
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if ('ENOENT' === code || 'ENOTDIR' === code) {
      return null;
    }
    throw error;
  }
};

const sendFile = async (
  req: IncomingMessage,
  res: ServerResponse,
  file: string,
  urlPath: string,
) => {
  const { size } = await stat(file);
  res.writeHead(200, {
    'content-type': MIME_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': size,
    'cache-control': cacheControl(urlPath),
    'x-content-type-options': 'nosniff',
  });
  if ('HEAD' === req.method) {
    res.end();
    return;
  }
  createReadStream(file)
    .on('error', (error) => res.destroy(error))
    .pipe(res);
};

/**
 * A handler for the web app in `webDir`: its files, and index.html for any other path without a
 * file extension, since those are the app's own routes (a reload on /groups/1 opens that screen).
 */
export const createWebHandler = (webDir: string) => {
  const absoluteDir = resolve(webDir);

  return async (req: IncomingMessage, res: ServerResponse) => {
    if ('GET' !== req.method && 'HEAD' !== req.method) {
      res.writeHead(404).end();
      return;
    }
    const urlPath = decodePath(new URL(req.url ?? '/', 'http://localhost').pathname);
    if (null === urlPath) {
      res.writeHead(400).end('Bad path.');
      return;
    }

    // Resolved per request: the folder may be built or replaced while the server runs.
    const root = await realpath(absoluteDir).catch((error: NodeJS.ErrnoException) => {
      if ('ENOENT' !== error.code) {
        throw error;
      }
      return absoluteDir;
    });
    const file = await findFile(root, urlPath);
    if (file) {
      await sendFile(req, res, file, urlPath);
      return;
    }

    const index = extname(urlPath) ? null : await findFile(root, '/index.html');
    if (index) {
      await sendFile(req, res, index, '/index.html');
      return;
    }
    const indexMissing = !(await findFile(root, '/index.html'));
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(indexMissing ? buildHint(absoluteDir) : 'Not found.');
  };
};
