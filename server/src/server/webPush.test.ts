import { WebPushError, sendNotification } from 'web-push';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sendRecurringGroupDeletedPushNotification } from '~/server/api/services/notificationService';
import { db } from '~/server/db';
import { expo } from '~/server/expoPush';
import { callerFor, createFriends, createTestUser, signedInCaller } from '~/server/testing';

// The push services are the network boundary: nothing leaves the machine.
vi.mock('web-push', async (importOriginal) => ({
  ...(await importOriginal<typeof import('web-push')>()),
  sendNotification: vi.fn(),
}));

const sendWebPush = vi.mocked(sendNotification);

let subscriptionCount = 0;
const newSubscription = () => {
  subscriptionCount += 1;
  return {
    endpoint: `https://push.example.com/send/${Date.now()}-${subscriptionCount}`,
    keys: { p256dh: 'BPublicKeyOfTheBrowser', auth: 'authSecret' },
  };
};

const goneError = (statusCode: number, endpoint: string) =>
  new WebPushError('Received unexpected response code', statusCode, {}, '', endpoint);

const sendExpoPush = vi.spyOn(expo, 'sendPushNotificationsAsync');

beforeEach(() => {
  sendWebPush.mockReset().mockResolvedValue({ statusCode: 201, body: '', headers: {} });
  sendExpoPush
    .mockReset()
    .mockImplementation(async (messages) => messages.map(() => ({ status: 'ok', id: 'receipt' })));
});

const webPushesTo = (endpoint: string) =>
  sendWebPush.mock.calls.filter(([subscription]) => subscription.endpoint === endpoint);

describe('web push subscriptions', () => {
  it('gives the same public key every time', async () => {
    const caller = callerFor(await createTestUser('ivy'));

    const key = await caller.user.webPushPublicKey();

    expect(key).toMatch(/^[\w-]{87}$/);
    expect(await caller.user.webPushPublicKey()).toBe(key);
  });

  it('registers and removes a subscription, both idempotent', async () => {
    const user = await createTestUser('jack');
    const caller = callerFor(user);
    const subscription = newSubscription();

    await caller.user.registerWebPushSubscription(subscription);
    await caller.user.registerWebPushSubscription(subscription);
    expect(
      await db.webPushSubscription.findMany({ where: { endpoint: subscription.endpoint } }),
    ).toMatchObject([{ userId: user.id, p256dh: 'BPublicKeyOfTheBrowser', auth: 'authSecret' }]);

    await caller.user.unregisterWebPushSubscription({ endpoint: subscription.endpoint });
    await caller.user.unregisterWebPushSubscription({ endpoint: subscription.endpoint });
    expect(await db.webPushSubscription.count({ where: { endpoint: subscription.endpoint } })).toBe(
      0,
    );
  });

  it('refuses endpoints that are not https URLs', async () => {
    const caller = callerFor(await createTestUser('kate'));

    await expect(
      caller.user.registerWebPushSubscription({
        ...newSubscription(),
        endpoint: 'http://push.example.com/x',
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('goes away when the session that registered it signs out', async () => {
    const user = await createTestUser('liam');
    const caller = await signedInCaller(user);
    const subscription = newSubscription();
    await caller.user.registerWebPushSubscription(subscription);

    await caller.auth.logout();

    expect(await db.webPushSubscription.count({ where: { endpoint: subscription.endpoint } })).toBe(
      0,
    );
  });
});

describe('sending notifications', () => {
  it('sends a new expense to the app and the web app of the other person, with the same text', async () => {
    const { alice, bob } = await createFriends();
    const subscription = newSubscription();
    const expoToken = `ExponentPushToken[${subscription.endpoint.slice(-12)}]`;
    await callerFor(bob).user.registerWebPushSubscription(subscription);
    await callerFor(bob).user.registerPushToken({ token: expoToken, platform: 'ios' });

    const expense = await callerFor(alice).user.addOrEditExpense({
      paidBy: alice.id,
      name: 'Pizza',
      category: 'food',
      amount: 30,
      splitType: 'EQUAL',
      currency: 'USD',
      participants: [
        { userId: alice.id, amount: 15 },
        { userId: bob.id, amount: -15 },
      ],
    });

    await vi.waitFor(() => expect(webPushesTo(subscription.endpoint)).toHaveLength(1));
    await vi.waitFor(() => expect(sendExpoPush).toHaveBeenCalled());
    const [sentTo, payload, options] = webPushesTo(subscription.endpoint)[0] ?? [];
    expect(sentTo).toEqual(subscription);
    expect(options?.vapidDetails?.publicKey).toBe(await callerFor(bob).user.webPushPublicKey());
    const native = sendExpoPush.mock.calls.flatMap(([messages]) => messages);
    expect(native).toMatchObject([
      { to: expoToken, title: alice.name, data: { url: `/expenses/${expense.id}` } },
    ]);
    expect(JSON.parse(String(payload))).toEqual({
      title: native[0]?.title,
      body: native[0]?.body,
      url: `/expenses/${expense.id}`,
    });
  });

  it.each([404, 410])(
    'forgets a subscription the push service answers %i for',
    async (statusCode) => {
      const user = await createTestUser('mia');
      const subscription = newSubscription();
      await callerFor(user).user.registerWebPushSubscription(subscription);
      sendWebPush.mockRejectedValue(goneError(statusCode, subscription.endpoint));

      await sendRecurringGroupDeletedPushNotification(
        [{ createdById: user.id, name: 'Rent' }],
        'Flat',
      );

      expect(webPushesTo(subscription.endpoint)).toHaveLength(1);
      expect(
        await db.webPushSubscription.count({ where: { endpoint: subscription.endpoint } }),
      ).toBe(0);
    },
  );

  it('keeps the subscription after other failures, and still sends to the rest', async () => {
    const user = await createTestUser('noah');
    const failing = newSubscription();
    const working = newSubscription();
    await callerFor(user).user.registerWebPushSubscription(failing);
    await callerFor(user).user.registerWebPushSubscription(working);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    sendWebPush.mockImplementation(async (subscription) => {
      if (subscription.endpoint === failing.endpoint) {
        throw goneError(500, failing.endpoint);
      }
      return { statusCode: 201, body: '', headers: {} };
    });

    await sendRecurringGroupDeletedPushNotification(
      [{ createdById: user.id, name: 'Rent' }],
      'Flat',
    );

    expect(webPushesTo(working.endpoint)).toHaveLength(1);
    expect(await db.webPushSubscription.count({ where: { userId: user.id } })).toBe(2);
    expect(consoleError).toHaveBeenCalledWith(
      'Web push error',
      failing.endpoint,
      expect.anything(),
    );
    consoleError.mockRestore();
  });
});
