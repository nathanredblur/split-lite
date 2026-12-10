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
