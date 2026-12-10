/** The web app's session: the same token the native app sends as a bearer, in an HttpOnly cookie. */

export const SESSION_COOKIE = 'split_lite_session';

/** Sessions don't expire on the server; 400 days is the longest a browser keeps a cookie. */
const MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Local development runs on plain http, where a browser drops a `Secure` cookie. */
const isLocalHost = (host: string | undefined) =>
  LOCAL_HOSTNAMES.has((host ?? '').replace(/:\d+$/, '').toLowerCase());

const serialize = (value: string, maxAge: number, host: string | undefined) =>
  [
    `${SESSION_COOKIE}=${value}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${maxAge}`,
    ...(isLocalHost(host) ? [] : ['Secure']),
  ].join('; ');

/** The Set-Cookie value that signs the browser in. `host` is the request's Host header. */
export const sessionCookie = (token: string, host: string | undefined) =>
  serialize(token, MAX_AGE_SECONDS, host);

/** The Set-Cookie value that makes the browser forget its session. */
export const expiredSessionCookie = (host: string | undefined) => serialize('', 0, host);

/** The session token in a Cookie header, if there is one. */
export const readSessionCookie = (cookieHeader: string | undefined) => {
  for (const pair of (cookieHeader ?? '').split(';')) {
    const [name, value] = pair.split('=', 2).map((part) => part.trim());
    if (SESSION_COOKIE === name && value) {
      return value;
    }
  }
  return undefined;
};
