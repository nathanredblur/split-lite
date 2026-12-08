import { type AddressInfo } from 'node:net';
import { createServer } from 'node:http';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { handleAdminRequest } from '~/server/admin/routes';
import { db } from '~/server/db';

const server = createServer((req, res) => {
  handleAdminRequest(req, res)
    .then((handled) => {
      if (!handled) {
        res.writeHead(404).end();
      }
    })
    .catch(() => res.writeHead(500).end());
});
let baseUrl = '';
const auth = `Basic ${Buffer.from('admin:test-admin-password').toString('base64')}`;

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
});

const post = (path: string, form: Record<string, string>, headers: Record<string, string> = {}) =>
  fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      authorization: auth,
      'content-type': 'application/x-www-form-urlencoded',
      ...headers,
    },
    body: new URLSearchParams(form),
    redirect: 'manual',
  });

describe('admin page', () => {
  it('asks for the admin password', async () => {
    expect((await fetch(`${baseUrl}/admin`)).status).toBe(401);
    const wrong = `Basic ${Buffer.from('admin:wrong').toString('base64')}`;
    expect((await fetch(`${baseUrl}/admin`, { headers: { authorization: wrong } })).status).toBe(
      401,
    );
  });

  it('creates an account and lists it with its name escaped', async () => {
    const response = await post('/admin/users', {
      username: 'yolanda',
      name: '<img src=x onerror=alert(1)>',
      password: 'password1',
    });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/admin?done=created');

    const page = await (
      await fetch(`${baseUrl}/admin?done=created`, { headers: { authorization: auth } })
    ).text();
    expect(page).toContain('Account created.');
    expect(page).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(page).not.toContain('<img src=x');
  });

  it('shows what was wrong with the form', async () => {
    const response = await post('/admin/users', { username: 'zed', password: 'short' });

    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Passwords need at least 8 characters.');
  });

  it('refuses forms posted from another site', async () => {
    const response = await post(
      '/admin/users',
      { username: 'eve-csrf', password: 'password1' },
      { origin: 'https://evil.example' },
    );

    expect(response.status).toBe(403);
    expect(await db.user.count({ where: { username: 'eve-csrf' } })).toBe(0);
  });
});
