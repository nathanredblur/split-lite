/**
 * `push.ts` for the web build: Web Push through `public/sw.js` (docs/spec/web.md §1.4) instead of
 * Expo push. The session is the page's cookie, so the session token arguments are ignored. The
 * permission is only asked from the account switch: iOS shows the prompt only after a tap.
 */
import { createApiClient } from './authApi';
import type { EnablePushResult, PushState } from './push';
import { serverUrlFromOrigin } from './serverUrl';
import { storage } from './storage';
import {
  base64UrlToBytes,
  isSameKey,
  needsHomeScreenInstall,
  toSubscriptionInput,
  webPushState,
} from './webPush';

const SERVICE_WORKER_URL = '/sw.js';
/** Same key as the native app: set when the user turned notifications off here. */
const OPTED_OUT_KEY = 'splitlite.pushOptedOut';

const createClient = () => createApiClient(serverUrlFromOrigin(globalThis.location.origin));

const isSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in globalThis && 'Notification' in globalThis;

const isStandalone = () =>
  globalThis.matchMedia?.('(display-mode: standalone)').matches ||
  true === (navigator as { standalone?: boolean }).standalone;

const needsInstall = () =>
  needsHomeScreenInstall({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone: isStandalone(),
  });

const readOptedOut = async () => '1' === (await storage.getItem(OPTED_OUT_KEY));

const setOptedOut = (value: boolean) =>
  value ? storage.setItem(OPTED_OUT_KEY, '1') : storage.removeItem(OPTED_OUT_KEY);

const getSubscription = async () => {
  if (!isSupported()) {
    return null;
  }

  const registration = await navigator.serviceWorker.getRegistration();
  return registration ? registration.pushManager.getSubscription() : null;
};

/** Registers `sw.js` at startup, so notifications can arrive while the app is closed. */
export const registerServiceWorker = () => {
  if (!('serviceWorker' in navigator)) {
    return;
  }

  navigator.serviceWorker.register(SERVICE_WORKER_URL).catch((error: unknown) => {
    console.warn(`Could not register ${SERVICE_WORKER_URL}; notifications won't arrive.`, error);
  });
};

export const getPushState = async (): Promise<PushState> => {
  if (needsInstall()) {
    return 'needsInstall';
  }

  if (!isSupported()) {
    return 'unsupported';
  }

  const [subscription, optedOut] = await Promise.all([getSubscription(), readOptedOut()]);
  return webPushState(Notification.permission, null !== subscription, optedOut);
};

/** This browser's subscription for the server's current key, made if there is none. */
const subscribe = async (registration: ServiceWorkerRegistration) => {
  const key = base64UrlToBytes(await createClient().user.webPushPublicKey.query());
  const existing = await registration.pushManager.getSubscription();

  if (existing && isSameKey(existing.options.applicationServerKey, key)) {
    return existing;
  }

  // The server's key changed (its vapid.json was replaced): the old subscription can't be used.
  await existing?.unsubscribe();
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
};

/** Asks for permission, subscribes and registers the subscription. Throws if a call fails. */
export const enablePush = async (_sessionToken: string | null): Promise<EnablePushResult> => {
  if (needsInstall() || !isSupported()) {
    return 'unsupported';
  }

  // Asked before any other await, while the tap still counts as one for the browser.
  const permission =
    'default' === Notification.permission
      ? await Notification.requestPermission()
      : Notification.permission;

  if ('granted' !== permission) {
    return 'denied';
  }

  await navigator.serviceWorker.register(SERVICE_WORKER_URL);
  const subscription = await subscribe(await navigator.serviceWorker.ready);
  await createClient().user.registerWebPushSubscription.mutate(
    toSubscriptionInput(subscription.toJSON()),
  );
  await setOptedOut(false);
  return 'enabled';
};

/** Removes this browser's subscription from the server and the browser. */
const removeSubscription = async () => {
  const subscription = await getSubscription();

  if (!subscription) {
    return;
  }

  await createClient().user.unregisterWebPushSubscription.mutate({
    endpoint: subscription.endpoint,
  });
  await subscription.unsubscribe();
};

export const disablePush = async (_sessionToken: string | null) => {
  await removeSubscription();
  await setOptedOut(true);
};

/**
 * Registers the subscription this browser already has with the current session, e.g. after the
 * previous session expired. Never prompts.
 */
export const syncPush = async () => {
  if (!isSupported() || 'granted' !== Notification.permission || (await readOptedOut())) {
    return;
  }

  const subscription = await getSubscription();

  if (subscription) {
    await createClient().user.registerWebPushSubscription.mutate(
      toSubscriptionInput(subscription.toJSON()),
    );
  }
};

/**
 * Before signing out: the server would drop the subscription with the session anyway, but the
 * browser would keep a dead one. Keeps the opt-out choice, like the native app.
 */
export const removePushOnSignOut = () => removeSubscription();

/** Web asks only from the account switch, never after an expense. */
export const shouldOfferPush = async () => false;

export const markPushOffered = async () => {};
