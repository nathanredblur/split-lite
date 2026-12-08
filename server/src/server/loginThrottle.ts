/**
 * Slows down password guessing: after MAX_FAILURES wrong passwords for one username from one
 * address, that pair waits WINDOW_MS. Kept in memory, so a restart clears it, which is fine for a
 * server one household or group of friends runs.
 */
const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60_000;

const failures = new Map<string, { count: number; firstAt: number }>();

const keyOf = (username: string, ip: string) => `${username.toLowerCase()}|${ip}`;

/** Seconds until the pair may try again, or 0 if it may try now. */
export const getRetryAfterSeconds = (username: string, ip: string, now = Date.now()) => {
  const entry = failures.get(keyOf(username, ip));
  if (!entry || now - entry.firstAt >= WINDOW_MS) {
    return 0;
  }
  return entry.count >= MAX_FAILURES ? Math.ceil((entry.firstAt + WINDOW_MS - now) / 1000) : 0;
};

export const recordFailure = (username: string, ip: string, now = Date.now()) => {
  const key = keyOf(username, ip);
  const entry = failures.get(key);
  if (!entry || now - entry.firstAt >= WINDOW_MS) {
    failures.set(key, { count: 1, firstAt: now });
    return;
  }
  entry.count += 1;
};

export const clearFailures = (username: string, ip: string) => {
  failures.delete(keyOf(username, ip));
};
