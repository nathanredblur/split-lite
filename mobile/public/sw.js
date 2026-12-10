/**
 * Split Lite's service worker (docs/spec/web.md §1.4). It only shows Web Push notifications and
 * opens the screen they point to. No offline cache: every request goes to the network, so a deploy
 * shows at once. The server sends it with `no-cache`, so a new version is picked up right away.
 *
 * Payload from the server: JSON `{ "title", "body", "url" }`, where `url` is an app path such as
 * `/expenses/12`.
 */

const APP_NAME = 'Split Lite';
const ICON = '/icons/icon-192.png';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const readPayload = (event) => {
  if (!event.data) {
    return {};
  }

  try {
    return event.data.json();
  } catch (error) {
    console.warn('Split Lite: the push payload is not JSON; showing it as text.', error);
    return { body: event.data.text() };
  }
};

/** Only paths of this app: a payload can't send the user to another site. */
const toAppPath = (url) =>
  'string' === typeof url && url.startsWith('/') && !url.startsWith('//') ? url : '/';

const appWindows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });

self.addEventListener('push', (event) => {
  const { title, body, url } = readPayload(event);

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title || APP_NAME, {
        body: body || '',
        icon: ICON,
        data: { url: toAppPath(url) },
      }),
      // An open app refreshes its data, like the native app does with a notification in front.
      appWindows().then((windows) =>
        windows.forEach((client) => client.postMessage({ type: 'push' })),
      ),
    ]),
  );
});

const openApp = async (url) => {
  const [client] = await appWindows();

  if (!client) {
    await self.clients.openWindow(url);
    return;
  }

  // The app navigates itself, keeping its state, instead of reloading the page.
  await client.focus();
  client.postMessage({ type: 'open', url });
};

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openApp(toAppPath(event.notification.data && event.notification.data.url)));
});
