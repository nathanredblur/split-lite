/**
 * The address of the Split Lite server as typed on the sign-in screen, cleaned up: `https://` when
 * no scheme is given, no path, query or trailing slash. Returns null when it can't be an address.
 */
export const normalizeServerUrl = (input: string): string | null => {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }

  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) {
    return null;
  }
  // Keeps a path prefix, for servers behind a reverse proxy under e.g. /splitlite
  const path = url.pathname.replace(/\/+$/, '');
  return `${url.protocol}//${url.host}${path}`;
};

/**
 * On web the app is served by its own Split Lite server, so the API is at the page's origin
 * (spec §1.2). Throws when the page wasn't opened over http(s), e.g. from a file.
 */
export const serverUrlFromOrigin = (origin: string): string => {
  const serverUrl = /^https?:\/\//i.test(origin) ? normalizeServerUrl(origin) : null;
  if (!serverUrl) {
    throw new Error(
      `Split Lite on the web must be opened from its server over http(s), not from "${origin}".`,
    );
  }
  return serverUrl;
};
