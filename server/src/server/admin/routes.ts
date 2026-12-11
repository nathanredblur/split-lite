import { timingSafeEqual } from 'node:crypto';
import { type IncomingMessage, type ServerResponse } from 'node:http';

import { env } from '~/env';
import {
  describeImportResult,
  listImportGroups,
  listImportUsers,
  readExport,
  runImport,
  toResultQuery,
} from '~/server/admin/import';
import { renderPreviewPage, renderUploadPage } from '~/server/admin/importPage';
import { type AdminMessage, renderAdminPage } from '~/server/admin/page';
import {
  AdminInputError,
  createUser,
  listUsers,
  removeUser,
  resetPassword,
} from '~/server/admin/users';
import { ImportFileError } from '~/server/import/csv';
import { isSameOrigin } from '~/server/sameOrigin';

const MAX_FORM_BYTES = 16 * 1024;
/** A Splitwise export of a few thousand rows is a few hundred KB; it posts as form text. */
const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
const IMPORT_PREVIEW = '/admin/import/preview';
const IMPORT = '/admin/import';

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

const getServerUrl = (req: IncomingMessage) => {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = 'string' === typeof forwardedProto ? forwardedProto.split(',')[0] : 'http';
  return `${proto}://${req.headers.host ?? `localhost:${env.PORT}`}`;
};

const readForm = async (req: IncomingMessage, maxBytes = MAX_FORM_BYTES) => {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > maxBytes) {
      throw new AdminInputError(`The form is larger than ${maxBytes / 1024} KB.`);
    }
  }
  return new URLSearchParams(body);
};

const sendHtml = (res: ServerResponse, status: number, html: string) => {
  res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'x-frame-options': 'DENY',
  });
  res.end(html);
};

const sendPage = async (
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  message?: AdminMessage,
) => {
  const html = renderAdminPage({ users: await listUsers(), serverUrl: getServerUrl(req), message });
  sendHtml(res, status, html);
};

const isInputError = (error: unknown): error is Error =>
  error instanceof AdminInputError || error instanceof ImportFileError;

const renderPreview = async (form: URLSearchParams, message?: AdminMessage) =>
  renderPreviewPage({
    data: readExport(form.get('csv') ?? ''),
    form,
    groups: await listImportGroups(),
    users: await listImportUsers(),
    message,
  });

/** A refused import goes back to its preview, or to the upload form if the file itself is bad. */
const renderImportError = async (path: string, form: URLSearchParams, message: AdminMessage) => {
  if (IMPORT === path) {
    try {
      return await renderPreview(form, message);
    } catch (error) {
      if (!isInputError(error)) {
        throw error;
      }
    }
  }
  return renderUploadPage(message);
};

/** Upload → preview (nothing written) → import, as plain forms carrying the file's text. */
const handleImport = async (req: IncomingMessage, res: ServerResponse, path: string) => {
  let form = new URLSearchParams();
  try {
    form = await readForm(req, MAX_IMPORT_BYTES);
    if (IMPORT_PREVIEW === path) {
      sendHtml(res, 200, await renderPreview(form));
      return;
    }
    // Redirect, so reloading the result page can't post the import (and a new group) again.
    const query = toResultQuery(await runImport(form));
    res.writeHead(303, { location: `${IMPORT}?${query}` }).end();
  } catch (error) {
    if (!isInputError(error)) {
      throw error;
    }
    sendHtml(res, 400, await renderImportError(path, form, { kind: 'error', text: error.message }));
  }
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

  if ('GET' === req.method && IMPORT === url.pathname) {
    const done = await describeImportResult(url.searchParams);
    sendHtml(res, 200, renderUploadPage(done ? { kind: 'ok', text: done } : undefined));
    return true;
  }

  if ('GET' === req.method && '/admin' === url.pathname) {
    const done = DONE_MESSAGES[url.searchParams.get('done') ?? ''];
    await sendPage(req, res, 200, done ? { kind: 'ok', text: done } : undefined);
    return true;
  }

  // The browser sends Basic credentials with any request to this site, also a form posted from
  // another one. A post whose Origin isn't this server is refused.
  if ('POST' !== req.method || !isSameOrigin(req.headers, { requireOrigin: false })) {
    res.writeHead('POST' === req.method ? 403 : 404).end();
    return true;
  }

  if (IMPORT === url.pathname || IMPORT_PREVIEW === url.pathname) {
    await handleImport(req, res, url.pathname);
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
