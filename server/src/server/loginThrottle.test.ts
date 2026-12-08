import { describe, expect, it } from 'vitest';

import { clearFailures, getRetryAfterSeconds, recordFailure } from '~/server/loginThrottle';

describe('login throttle', () => {
  it('blocks a username and address after 10 failures, for the rest of 15 minutes', () => {
    const start = 1_000_000;
    for (let i = 0; i < 9; i++) {
      recordFailure('carol', '1.1.1.1', start);
    }
    expect(getRetryAfterSeconds('carol', '1.1.1.1', start)).toBe(0);

    recordFailure('carol', '1.1.1.1', start);
    expect(getRetryAfterSeconds('carol', '1.1.1.1', start + 60_000)).toBe(14 * 60);
    // Another address, or the same name in other case from another one, is not blocked
    expect(getRetryAfterSeconds('carol', '2.2.2.2', start)).toBe(0);
    expect(getRetryAfterSeconds('CAROL', '1.1.1.1', start)).toBeGreaterThan(0);

    expect(getRetryAfterSeconds('carol', '1.1.1.1', start + 15 * 60_000)).toBe(0);
  });

  it('forgets failures after a successful sign-in', () => {
    for (let i = 0; i < 10; i++) {
      recordFailure('dave', '1.1.1.1');
    }
    clearFailures('dave', '1.1.1.1');
    expect(getRetryAfterSeconds('dave', '1.1.1.1')).toBe(0);
  });
});
