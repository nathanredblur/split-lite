import { type IncomingHttpHeaders } from 'node:http';

/**
 * The visitor's address, used only to slow down password guessing. Behind Cloudflare (a tunnel)
 * every request comes from the tunnel, so with `trustCloudflare` the address Cloudflare reports
 * in CF-Connecting-IP is used instead. Only turn that on when the server is reachable through
 * Cloudflare alone: anyone else can send the header and pick their own address.
 */
export const clientAddress = (
  headers: IncomingHttpHeaders,
  remoteAddress: string | undefined,
  trustCloudflare: boolean,
) => {
  const fromCloudflare = headers['cf-connecting-ip'];
  if (trustCloudflare && 'string' === typeof fromCloudflare && fromCloudflare.trim()) {
    return fromCloudflare.trim();
  }
  return remoteAddress;
};
