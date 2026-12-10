import { type IncomingHttpHeaders } from 'node:http';

/**
 * Whether a request's Origin header names this server. Browsers send Origin with every POST, so
 * `requireOrigin` refuses a request without one; /admin accepts that for clients that omit it.
 */
export const isSameOrigin = (
  headers: IncomingHttpHeaders,
  { requireOrigin }: { requireOrigin: boolean },
) => {
  const { origin, host } = headers;
  if (!origin) {
    return !requireOrigin;
  }
  if (!host || !URL.canParse(origin)) {
    return false;
  }
  return new URL(origin).host === host;
};
