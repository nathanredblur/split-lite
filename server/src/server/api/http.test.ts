import { createServer } from 'node:http';
import { type AddressInfo } from 'node:net';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { TRPC_PREFIX, handleTrpcRequest } from '~/server/api/http';
import { findSession } from '~/server/sessions';
import { TEST_PASSWORD, createTestUser } from '~/server/testing';

const server = createServer(handleTrpcRequest);
let baseUrl = '';
let host = '';

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  host = `localhost:${(server.address() as AddressInfo).port}`;
  baseUrl = `http://${host}${TRPC_PREFIX}`;
});
afterAll(() => {
  server.close();
});

const mutate = (procedure: string, input: unknown, headers: Record<string, string> = {}) =>
  fetch(`${baseUrl}/${procedure}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ json: input }),
  });

const query = (procedure: string, headers: Record<string, string>) =>
  fetch(`${baseUrl}/${procedure}`, { headers });

const signInWithCookie = async () => {
  const user = await createTestUser('wendy');
  const response = await mutate(
    'auth.login',
    { username: user.username, password: TEST_PASSWORD, session: 'cookie' },
    { origin: `http://${host}` },
  );
  expect(response.status).toBe(200);
  const setCookie = response.headers.get('set-cookie') ?? '';
  const token = /^split_lite_session=([^;]+)/.exec(setCookie)?.[1] ?? '';
  return { user, response, setCookie, token, cookie: `split_lite_session=${token}` };
};

describe('web session cookie', () => {
  it('signs in with an HttpOnly cookie and keeps the token out of the body', async () => {
    const { user, response, setCookie, token } = await signInWithCookie();

    const body = await response.text();
    expect(body).toContain(user.username);
    expect(body).not.toContain(token);
    expect(body).not.toContain('"token"');
    const attributes = setCookie.split('; ').slice(1);
    expect(attributes).toEqual(
      expect.arrayContaining(['HttpOnly', 'SameSite=Strict', 'Path=/', 'Max-Age=34560000']),
    );
    // Plain-http localhost: a browser would drop a Secure cookie
    expect(attributes).not.toContain('Secure');
    expect((await findSession(token))?.user.id).toBe(user.id);
  });

  it('identifies the user in a query', async () => {
    const { user, cookie } = await signInWithCookie();

    const response = await query('user.me', { cookie });

    expect(response.status).toBe(200);
    expect(await response.text()).toContain(user.username);
  });

  it('signs out: ends the session and expires the cookie', async () => {
    const { token, cookie } = await signInWithCookie();

    const response = await mutate('auth.logout', undefined, { cookie, origin: `http://${host}` });

    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toMatch(/^split_lite_session=; .*Max-Age=0/);
    expect(await findSession(token)).toBeNull();
    expect((await query('user.me', { cookie })).status).toBe(401);
  });

  it('refuses a change with the cookie from another site or without Origin', async () => {
    const { token, cookie } = await signInWithCookie();

    const attempts: Record<string, string>[] = [
      { cookie, origin: 'https://evil.example' },
      { cookie },
    ];
    for (const headers of attempts) {
      expect((await mutate('auth.logout', undefined, headers)).status).toBe(403);
    }
    expect(await findSession(token)).not.toBeNull();
  });
});

describe('native bearer token', () => {
  it('still gets the token in the body and needs no Origin', async () => {
    const user = await createTestUser('xavier');
    const login = await mutate('auth.login', { username: user.username, password: TEST_PASSWORD });
    expect(login.headers.get('set-cookie')).toBeNull();
    const body = (await login.json()) as { result: { data: { json: { token: string } } } };
    const { token } = body.result.data.json;

    const authorization = `Bearer ${token}`;
    expect((await query('user.me', { authorization })).status).toBe(200);
    const logout = await mutate('auth.logout', undefined, { authorization });

    expect(logout.status).toBe(200);
    expect(logout.headers.get('set-cookie')).toBeNull();
    expect(await findSession(token)).toBeNull();
  });
});
