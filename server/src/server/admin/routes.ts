import { timingSafeEqual } from 'node:crypto';
import { type IncomingMessage, type ServerResponse } from 'node:http';

import { env } from '~/env';
import { renderAdminPage } from '~/server/admin/page';
import {
  AdminInputError,
  createUser,
  listUsers,
  removeUser,
  resetPassword,
} from '~/server/admin/users';

const MAX_FORM_BYTES = 16 * 1024;

/** Messages after a change, by the code in the redirect, so no free text goes through the URL. */
const DONE_MESSAGES: Record<string, string> = {
  created: 'Account created.',
  password: 'Password changed. That person was signed out of every device.',
  removed: 'Account removed.',
};

const isAdmin = (req: IncomingMessage) => {
  const match = /^Basic\s+(\S+)$/i.exec(req.headers.authorization ?? '');
  if (!match?.[1]) {
    return false;
  }
  const decoded = Buffer.from(match[1], 'base64').toString();
  const password = Buffer.from(decoded.slice(decoded.indexOf(':') + 1));
  const expected = Buffer.from(env.ADMIN_PASSWORD);
  return password.length === expected.length && timingSafeEqual(password, expected);
};

/**
 * The browser sends Basic credentials with any request to this site, also a form posted from
 * another one. A post whose Origin isn't this server is refused.
 */
const isSameOrigin = (req: IncomingMessage) => {
  const { origin, host } = req.headers;
  return !origin || (!!host && new URL(origin).host === host);
};

const getServerUrl = (req: IncomingMessage) => {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = 'string' === typeof forwardedProto ? forwardedProto.split(',')[0] : 'http';
  return `${proto}://${req.headers.host ?? `localhost:${env.PORT}`}`;
};

const readForm = async (req: IncomingMessage) => {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > MAX_FORM_BYTES) {
      throw new AdminInputError('The form is too large.');
    }
  }
  return new URLSearchParams(body);
};

const sendPage = async (
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  message?: { kind: 'ok' | 'error'; text: string },
) => {
  const html = renderAdminPage({ users: await listUsers(), serverUrl: getServerUrl(req), message });
  res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'x-frame-options': 'DENY',
  });
  res.end(html);
};

const runAction = async (path: string, form: URLSearchParams) => {
  if ('/admin/users' === path) {
    await createUser({
      username: form.get('username') ?? '',
      name: form.get('name') ?? '',
      password: form.get('password') ?? '',
    });
    return 'created';
  }

  const match = /^\/admin\/users\/(\d+)\/(password|remove)$/.exec(path);
  if (!match) {
    return undefined;
  }
  const userId = Number(match[1]);
  if ('password' === match[2]) {
    await resetPassword(userId, form.get('password') ?? '');
    return 'password';
  }
  await removeUser(userId);
  return 'removed';
};

/** Serves /admin and its forms. Returns false for any other path. */
export const handleAdminRequest = async (req: IncomingMessage, res: ServerResponse) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if ('/admin' !== url.pathname && !url.pathname.startsWith('/admin/')) {
    return false;
  }

  if (!isAdmin(req)) {
    res.writeHead(401, { 'www-authenticate': 'Basic realm="Split Lite admin", charset="UTF-8"' });
    res.end('Sign in with any username and the ADMIN_PASSWORD from the server settings.');
    return true;
  }

  if ('GET' === req.method && '/admin' === url.pathname) {
    const done = DONE_MESSAGES[url.searchParams.get('done') ?? ''];
    await sendPage(req, res, 200, done ? { kind: 'ok', text: done } : undefined);
    return true;
  }

  if ('POST' !== req.method || !isSameOrigin(req)) {
    res.writeHead('POST' === req.method ? 403 : 404).end();
    return true;
  }

  try {
    const done = await runAction(url.pathname, await readForm(req));
    if (!done) {
      res.writeHead(404).end();
      return true;
    }
    res.writeHead(303, { location: `/admin?done=${done}` }).end();
  } catch (error) {
    if (!(error instanceof AdminInputError)) {
      throw error;
    }
    await sendPage(req, res, 400, { kind: 'error', text: error.message });
  }
  return true;
};
