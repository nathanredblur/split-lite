import { router } from 'expo-router';
import { useEffect } from 'react';

import { api } from '@/lib/api';
import { syncPush } from '@/lib/push.web';
import { getPushRoute } from '@/lib/pushRoute';
import { parseWorkerMessage } from '@/lib/webPush';

/**
 * Web Push for the signed-in app, the web take on `usePushNotifications.ts`: keeps this browser's
 * subscription registered with the session, opens the screen of a tapped notification and
 * refreshes data when one arrives. `public/sw.js` sends both as messages.
 */
export const usePushNotifications = () => {
  const utils = api.useUtils();

  useEffect(() => {
    syncPush().catch(console.warn);
  }, []);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      return;
    }

    const onMessage = (event: MessageEvent) => {
      const message = parseWorkerMessage(event.data);

      if ('push' === message?.type) {
        void utils.invalidate();
        return;
      }

      const route = message ? getPushRoute(message.url) : null;

      if (route) {
        router.push(route);
      }
    };

    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [utils]);
};
