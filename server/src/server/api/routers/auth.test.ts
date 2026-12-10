import { describe, expect, it } from 'vitest';

import { removeUser } from '~/server/admin/users';
import { db } from '~/server/db';
import { findSession } from '~/server/sessions';
import { TEST_PASSWORD, anonymousCaller, createTestUser } from '~/server/testing';

const loginForToken = async (username: string) => {
  const result = await anonymousCaller().auth.login({ username, password: TEST_PASSWORD });
  if (!result.token) {
    throw new Error('auth.login without session: "cookie" should return the token');
  }
  return result;
};

describe('auth.login', () => {
  it('returns a token that identifies the user', async () => {
    const user = await createTestUser('erin');

    const { token, user: signedIn } = await loginForToken(user.username.toUpperCase());

    expect(signedIn).toEqual({
      id: user.id,
      username: user.username,
      name: user.name,
      currency: 'USD',
    });

    const session = await findSession(token);
    expect(session?.user.id).toBe(user.id);
    // Only a hash of the token is stored
    expect(await db.session.count({ where: { tokenHash: token } })).toBe(0);
  });

  it('gives the same answer for a wrong password and an unknown user', async () => {
    const user = await createTestUser('frank');
    const caller = anonymousCaller('10.0.0.1');

    await expect(
      caller.auth.login({ username: user.username, password: 'nope' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED', message: 'Wrong username or password' });
    await expect(
      caller.auth.login({ username: 'nobody-here', password: 'nope' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED', message: 'Wrong username or password' });
  });

  it('blocks guessing after 10 wrong passwords, even with the right one', async () => {
    const user = await createTestUser('grace');
    const caller = anonymousCaller('10.0.0.2');
    for (let i = 0; i < 10; i++) {
      await expect(caller.auth.login({ username: user.username, password: 'x' })).rejects.toThrow();
    }

    await expect(
      caller.auth.login({ username: user.username, password: TEST_PASSWORD }),
    ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });

  it('refuses removed accounts and ends their sessions', async () => {
    const user = await createTestUser('heidi');
    const { token } = await loginForToken(user.username);

    await removeUser(user.id);

    expect(await findSession(token)).toBeNull();
    await expect(
      anonymousCaller().auth.login({ username: user.username, password: TEST_PASSWORD }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});

describe('protected procedures', () => {
  it('need a session', async () => {
    await expect(anonymousCaller().user.me()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});
