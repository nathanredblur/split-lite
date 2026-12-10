// web-push ships no types. The app's typecheck follows imports into server/src (via AppRouter) and
// never sees src/types otherwise; an import can't load a `declare module` file.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="../types/web-push.d.ts" />
/** Notifications to the installed web app, through the browsers' Web Push services. */
import { type PushSubscription, type VapidDetails, WebPushError, sendNotification } from 'web-push';

import { env } from '~/env';
import { db } from '~/server/db';
import { type VapidKeys, loadVapidKeys, vapidFilePath } from '~/server/vapid';
import { type NativePushData } from '~/utils/expoPush';

/** Push services answer these when the browser dropped the subscription: it won't come back. */
const GONE_STATUSES = new Set([404, 410]);

/** A day: a notification about an expense isn't worth showing later than that. */
const TTL_SECONDS = 24 * 60 * 60;

let vapidKeys: VapidKeys | undefined;

/** The VAPID keys, read (or made) the first time they're needed. */
export const getVapidKeys = () => {
  vapidKeys ??= loadVapidKeys(vapidFilePath(env.DATABASE_URL));
  return vapidKeys;
};

/** The users' browser subscriptions. They go away with the session that registered them. */
export const getWebPushSubscriptions = async (userIds: number[]): Promise<PushSubscription[]> =>
  (
    await db.webPushSubscription.findMany({
      where: { userId: { in: userIds } },
      select: { endpoint: true, p256dh: true, auth: true },
    })
  ).map(({ endpoint, p256dh, auth }) => ({ endpoint, keys: { p256dh, auth } }));

/**
 * What the service worker gets: the same title, body and in-app path as the native app's
 * notification.
 */
export const buildWebPushPayload = (data: NativePushData) =>
  JSON.stringify({ title: data.title, body: data.message, url: data.url });

/** Sends one notification: true if the push service says the subscription is gone. */
const sendOne = async (
  subscription: PushSubscription,
  payload: string,
  vapidDetails: VapidDetails,
) => {
  try {
    await sendNotification(subscription, payload, { vapidDetails, TTL: TTL_SECONDS });
    return false;
  } catch (error) {
    if (error instanceof WebPushError && GONE_STATUSES.has(error.statusCode)) {
      return true;
    }
    console.error('Web push error', subscription.endpoint, error);
    return false;
  }
};

/** Sends to the web app and forgets subscriptions the push service says are gone. Never throws. */
export const sendWebPushNotifications = async (
  subscriptions: PushSubscription[],
  data: NativePushData,
) => {
  if (0 === subscriptions.length) {
    return;
  }

  try {
    const sentAt = new Date();
    const payload = buildWebPushPayload(data);
    const vapidDetails = { subject: env.VAPID_SUBJECT, ...getVapidKeys() };
    const gone = await Promise.all(
      subscriptions.map((subscription) => sendOne(subscription, payload, vapidDetails)),
    );
    const goneEndpoints = subscriptions
      .filter((_, index) => gone[index])
      .map((subscription) => subscription.endpoint);
    if (0 < goneEndpoints.length) {
      // One registered again since the send is a fresh subscription at the same address.
      await db.webPushSubscription.deleteMany({
        where: { endpoint: { in: goneEndpoints }, updatedAt: { lte: sentAt } },
      });
    }
  } catch (error) {
    console.error('Error sending web push notifications', error);
  }
};
