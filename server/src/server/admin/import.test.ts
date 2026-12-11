import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { type AddressInfo } from 'node:net';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { groupNameFromFile } from '~/server/admin/import';
import { handleAdminRequest } from '~/server/admin/routes';
import { db } from '~/server/db';
import { createTestUser } from '~/server/testing';

const SAMPLE = readFileSync(
  new URL('../import/fixtures/splitwise-sample.csv', import.meta.url),
  'utf8',
);
const FILE_NAME = 'cabin-trip_2024-02-01_export.csv';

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

const post = async (path: string, form: Record<string, string>) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { authorization: auth, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
  });
  return { status: response.status, html: await response.text() };
};

const setUp = async () => {
  const users = await Promise.all(['ana', 'ben', 'cleo'].map((name) => createTestUser(name)));
  const mapping = Object.fromEntries(users.map((user, index) => [`user${index}`, `${user.id}`]));
  return { userIds: users.map((user) => user.id), mapping };
};

/** Each user's balance in the group, in cents. */
const balancesOf = async (groupId: number, userIds: number[]) => {
  const rows = await db.groupBalance.groupBy({
    by: ['userId'],
    where: { groupId, currency: 'EUR' },
    _sum: { amount: true },
  });
  return userIds.map((userId) => rows.find((row) => row.userId === userId)?._sum.amount ?? 0);
};

describe('Splitwise import in /admin', () => {
  it('previews the file without writing anything', async () => {
    const groupsBefore = await db.group.count();
    const expensesBefore = await db.expense.count();

    const { status, html } = await post('/admin/import/preview', {
      csv: SAMPLE,
      fileName: FILE_NAME,
    });

    expect(status).toBe(200);
    expect(html).toMatch(/<dt>Expenses<\/dt><dd>6<\/dd>/);
    expect(html).toMatch(/<dt>Payments<\/dt><dd>1<\/dd>/);
    expect(html).toContain('2024-01-05 to 2024-01-30');
    expect(html).toContain('-190.00 EUR');
    expect(html).toContain('value="Cabin trip"');
    expect(html).toContain('<select name="user2" required>');
    expect(await db.group.count()).toBe(groupsBefore);
    expect(await db.expense.count()).toBe(expensesBefore);
  });

  it('refuses a malformed file naming the line and the reason', async () => {
    const broken = SAMPLE.replace('60.00,-30.00,-30.00', '60.00,-30.00,-20.00');

    const { status, html } = await post('/admin/import/preview', { csv: broken });

    expect(status).toBe(400);
    expect(html).toMatch(/Line 3: [^<]*0/);
  });

  it('imports into a new group with the Total balance, and a second time adds nothing', async () => {
    const { userIds, mapping } = await setUp();
    const form = { csv: SAMPLE, fileName: FILE_NAME, group: 'new', groupName: 'Cabin', ...mapping };

    const first = await post('/admin/import', form);
    expect(first.status).toBe(200);
    expect(first.html).toMatch(
      /Imported into &quot;Cabin&quot; \(group #\d+\): 7 added, 0 already/,
    );

    const group = await db.group.findFirstOrThrow({
      where: { name: 'Cabin', groupUsers: { some: { userId: userIds[0] } } },
    });
    expect(group.defaultCurrency).toBe('EUR');
    expect(await balancesOf(group.id, userIds)).toEqual([6500, 12500, -19000]);

    const again = await post('/admin/import', { ...form, group: `${group.id}` });
    expect(again.html).toContain(': 0 added, 7 already there.');
    expect(await balancesOf(group.id, userIds)).toEqual([6500, 12500, -19000]);
  });

  it('redirects after importing, so reloading the result imports nothing again', async () => {
    const { mapping } = await setUp();
    const form = { csv: SAMPLE, group: 'new', groupName: 'Reload', ...mapping };

    const response = await fetch(`${baseUrl}/admin/import`, {
      method: 'POST',
      headers: { authorization: auth, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form),
      redirect: 'manual',
    });
    expect(response.status).toBe(303);
    const location = response.headers.get('location') ?? '';
    expect(location).toMatch(/^\/admin\/import\?group=\d+&added=7&already=0$/);

    const groups = await db.group.count();
    const expenses = await db.expense.count();
    for (const _ of [1, 2]) {
      const reload = await fetch(`${baseUrl}${location}`, { headers: { authorization: auth } });
      expect(await reload.text()).toContain('7 added, 0 already there.');
    }
    expect(await db.group.count()).toBe(groups);
    expect(await db.expense.count()).toBe(expenses);
  });

  it('tells apart groups of the same name by their id', async () => {
    const { userIds } = await setUp();
    const owner = userIds[0] ?? 0;
    const twins = await Promise.all(
      [1, 2].map((n) =>
        db.group.create({ data: { name: 'Twin', publicId: `twin-${owner}-${n}`, userId: owner } }),
      ),
    );

    const { html } = await post('/admin/import/preview', { csv: SAMPLE });

    for (const twin of twins) {
      expect(html).toContain(`>Twin #${twin.id} (`);
    }
  });

  it('keeps the preview and creates no group when the mapping is wrong', async () => {
    const { userIds } = await setUp();
    const groupsBefore = await db.group.count();
    const sameUser = { user0: `${userIds[0]}`, user1: `${userIds[0]}`, user2: `${userIds[2]}` };

    const { status, html } = await post('/admin/import', {
      csv: SAMPLE,
      group: 'new',
      groupName: 'Twice',
      ...sameUser,
    });

    expect(status).toBe(400);
    expect(html).toContain('Each person in the file needs a different account.');
    expect(html).toContain('<dt>Expenses</dt>');
    expect(await db.group.count()).toBe(groupsBefore);
  });

  it('sends a file that turned bad back to the upload form, writing nothing', async () => {
    const { mapping } = await setUp();
    const groupsBefore = await db.group.count();
    const mixed = SAMPLE.replace('90.00,EUR', '90.00,USD');

    const { status, html } = await post('/admin/import', {
      csv: mixed,
      group: 'new',
      groupName: 'Mixed',
      ...mapping,
    });

    expect(status).toBe(400);
    expect(html).toMatch(/Line 4: [^<]*USD/);
    expect(html).toContain('id="upload"');
    expect(await db.group.count()).toBe(groupsBefore);
  });
});

describe('groupNameFromFile', () => {
  it('drops the export date and the extension', () => {
    expect(groupNameFromFile('ein-trufa-armonia-s-houses_2026-12-10_export.csv')).toBe(
      'Ein trufa armonia s houses',
    );
    expect(groupNameFromFile('')).toBe('Splitwise import');
  });
});
