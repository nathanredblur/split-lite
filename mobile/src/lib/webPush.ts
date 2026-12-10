/**
 * The browser-independent parts of Web Push (docs/spec/web.md §1.4), kept apart from `push.web.ts`
 * so they can be tested without a browser.
 */
import type { PushState } from './push';

/**
 * iPhones and iPads only get Web Push from an app added to the home screen. iPadOS reports itself
 * as a Mac, but with touch points.
 */
export const needsHomeScreenInstall = ({
  userAgent,
  maxTouchPoints,
  standalone,
}: {
  userAgent: string;
  maxTouchPoints: number;
  standalone: boolean;
}) => {
  const isIos =
    /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && 1 < maxTouchPoints);
  return isIos && !standalone;
};

/** The account switch's state from the browser's permission and this browser's subscription. */
export const webPushState = (
  permission: NotificationPermission,
  subscribed: boolean,
  optedOut: boolean,
): PushState => {
  if ('denied' === permission) {
    return 'denied';
  }

  if ('granted' !== permission) {
    return 'undetermined';
  }

  return subscribed && !optedOut ? 'enabled' : 'disabled';
};

/** The server's base64url VAPID key as the bytes `pushManager.subscribe` takes. */
export const base64UrlToBytes = (base64Url: string) => {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
};

/** Whether a subscription was made with this key; one made with an older key must be replaced. */
export const isSameKey = (subscriptionKey: ArrayBuffer | null, key: Uint8Array) => {
  if (!subscriptionKey || subscriptionKey.byteLength !== key.length) {
    return false;
  }

  const bytes = new Uint8Array(subscriptionKey);
  return bytes.every((byte, index) => byte === key[index]);
};

export type WebPushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

/** What `user.registerWebPushSubscription` takes, from `PushSubscription.toJSON()`. */
export const toSubscriptionInput = (json: PushSubscriptionJSON): WebPushSubscriptionInput => {
  const { endpoint, keys } = json;
  const p256dh = keys?.['p256dh'];
  const auth = keys?.['auth'];

  if (!endpoint || !p256dh || !auth) {
    throw new Error(
      'Web Push: the browser returned a subscription without endpoint or keys. ' +
        'Turn notifications off and on again.',
    );
  }

  return { endpoint, keys: { p256dh, auth } };
};

export type WorkerMessage = { type: 'open'; url: string } | { type: 'push' };

/** A message from `public/sw.js`, or `null` for anything else. */
export const parseWorkerMessage = (data: unknown): WorkerMessage | null => {
  if (!data || 'object' !== typeof data) {
    return null;
  }

  const { type, url } = data as { type?: unknown; url?: unknown };

  if ('push' === type) {
    return { type };
  }

  return 'open' === type && 'string' === typeof url ? { type, url } : null;
};
