import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  base64UrlToBytes,
  isSameKey,
  needsHomeScreenInstall,
  parseWorkerMessage,
  toSubscriptionInput,
  webPushState,
} from './webPush';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 ' +
  '(KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const MAC_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 ' +
  '(KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/131.0.0.0 Mobile Safari/537.36';

describe('needsHomeScreenInstall', () => {
  it('asks to install on an iPhone in the browser, not in the home screen app', () => {
    const iphone = { userAgent: IPHONE_SAFARI, maxTouchPoints: 5 };
    assert.equal(needsHomeScreenInstall({ ...iphone, standalone: false }), true);
    assert.equal(needsHomeScreenInstall({ ...iphone, standalone: true }), false);
  });

  it('treats an iPad, which reports itself as a Mac with touch, like an iPhone', () => {
    assert.equal(
      needsHomeScreenInstall({ userAgent: MAC_SAFARI, maxTouchPoints: 5, standalone: false }),
      true,
    );
  });

  it('never asks on a Mac or Android, where the browser itself gets push', () => {
    assert.equal(
      needsHomeScreenInstall({ userAgent: MAC_SAFARI, maxTouchPoints: 0, standalone: false }),
      false,
    );
    assert.equal(
      needsHomeScreenInstall({ userAgent: ANDROID_CHROME, maxTouchPoints: 5, standalone: false }),
      false,
    );
  });
});

describe('webPushState', () => {
  it('follows the permission until it is granted', () => {
    assert.equal(webPushState('denied', true, false), 'denied');
    assert.equal(webPushState('default', false, false), 'undetermined');
  });

  it('is on only with a subscription the user did not turn off', () => {
    assert.equal(webPushState('granted', true, false), 'enabled');
    assert.equal(webPushState('granted', false, false), 'disabled');
    assert.equal(webPushState('granted', true, true), 'disabled');
  });
});

describe('base64UrlToBytes and isSameKey', () => {
  it('decodes base64url without padding, with - and _', () => {
    assert.deepEqual([...base64UrlToBytes('-_8')], [0xfb, 0xff]);
    assert.deepEqual([...base64UrlToBytes('AQID')], [1, 2, 3]);
    assert.deepEqual([...base64UrlToBytes('AQIDBA')], [1, 2, 3, 4]);
  });

  it('matches only the same bytes', () => {
    const key = Uint8Array.from([1, 2, 3]);
    assert.equal(isSameKey(Uint8Array.from([1, 2, 3]).buffer, key), true);
    assert.equal(isSameKey(Uint8Array.from([1, 2, 4]).buffer, key), false);
    assert.equal(isSameKey(Uint8Array.from([1, 2]).buffer, key), false);
    assert.equal(isSameKey(null, key), false);
  });
});

describe('toSubscriptionInput', () => {
  it('keeps the endpoint and keys the server needs', () => {
    const json = {
      endpoint: 'https://push.example.com/abc',
      expirationTime: null,
      keys: { p256dh: 'p-key', auth: 'a-key' },
    };
    assert.deepEqual(toSubscriptionInput(json), {
      endpoint: 'https://push.example.com/abc',
      keys: { p256dh: 'p-key', auth: 'a-key' },
    });
  });

  it('fails with a way out when the browser left something out', () => {
    assert.throws(() => toSubscriptionInput({ endpoint: 'https://push.example.com/abc' }), {
      message: /Turn notifications off and on again/,
    });
    assert.throws(() => toSubscriptionInput({ keys: { p256dh: 'p', auth: 'a' } }));
  });
});

describe('parseWorkerMessage', () => {
  it('reads what sw.js sends', () => {
    assert.deepEqual(parseWorkerMessage({ type: 'push' }), { type: 'push' });
    assert.deepEqual(parseWorkerMessage({ type: 'open', url: '/expenses/3' }), {
      type: 'open',
      url: '/expenses/3',
    });
  });

  it('ignores any other message', () => {
    assert.equal(parseWorkerMessage(null), null);
    assert.equal(parseWorkerMessage('open'), null);
    assert.equal(parseWorkerMessage({ type: 'open' }), null);
    assert.equal(parseWorkerMessage({ type: 'other', url: '/' }), null);
  });
});
