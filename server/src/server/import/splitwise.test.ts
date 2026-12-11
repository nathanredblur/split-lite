import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { ImportFileError } from './csv';
import { parseSplitwiseExport, summarizeExport, toImportedExpenses } from './splitwise';

const SAMPLE = readFileSync(new URL('./fixtures/splitwise-sample.csv', import.meta.url), 'utf8');
const HEADER = 'Date,Description,Category,Cost,Currency,Ana,Ben';

/** A two-person export with these rows and a `Total balance` row that matches them. */
const exportOf = (rows: string[], totals = '0.00,0.00') =>
  [HEADER, '', ...rows, '', `2024-03-01,Total balance, , ,EUR,${totals}`].join('\n');

const errorOf = (text: string) => {
  try {
    parseSplitwiseExport(text);
  } catch (error) {
    if (error instanceof ImportFileError) {
      return { line: error.line, reason: error.reason };
    }
    throw error;
  }
  throw new Error('The file was accepted');
};

describe('parseSplitwiseExport', () => {
  it('reads people, rows and the total balance, with quoted commas and blank lines', () => {
    const data = parseSplitwiseExport(SAMPLE);

    expect(data.people).toEqual(['Ana', 'Ben', 'Cleo']);
    expect(data.currency).toBe('EUR');
    expect(data.rows).toHaveLength(8);
    expect(data.rows[1]).toMatchObject({
      line: 4,
      description: 'Dinner, with wine',
      category: 'Dining out',
      cost: 12000,
      nets: [-4000, 8000, -4000],
    });
    expect(data.totals).toEqual([6500, 12500, -19000]);
  });

  it('summarizes what would be imported', () => {
    expect(summarizeExport(parseSplitwiseExport(SAMPLE))).toEqual({
      expenses: 6,
      payments: 1,
      skippedLines: [9],
      firstDate: '2024-01-05',
      lastDate: '2024-01-30',
      currency: 'EUR',
      finalBalances: [
        { person: 'Ana', amount: 6500 },
        { person: 'Ben', amount: 12500 },
        { person: 'Cleo', amount: -19000 },
      ],
    });
  });

  it('accepts a byte order mark and Windows line ends', () => {
    const text = `\uFEFF${exportOf(['2024-01-01,Tea,General,4.00,EUR,2.00,-2.00'], '2.00,-2.00')}`;

    expect(parseSplitwiseExport(text.replaceAll('\n', '\r\n')).rows).toHaveLength(1);
  });

  it.each([
    ['a different header', 'Fecha,Description,Category,Cost,Currency,Ana,Ben', 1, /header/],
    ['one person', 'Date,Description,Category,Cost,Currency,Ana', 1, /two people/],
  ])('refuses %s', (_, header, line, reason) => {
    expect(errorOf(exportOf([]).replace(HEADER, header))).toMatchObject({
      line,
      reason: expect.stringMatching(reason),
    });
  });

  it.each([
    [
      'a row that does not add up to 0',
      '2024-01-01,Tea,General,4.00,EUR,2.00,-1.00',
      /add up to 1/,
    ],
    ['an empty currency', '2024-01-01,Tea,General,4.00,,2.00,-2.00', /currency is empty/],
    ['a bad amount', '2024-01-01,Tea,General,4.0.0,EUR,2.00,-2.00', /cost "4.0.0"/],
    ['a bad date', '2024-13-01,Tea,General,4.00,EUR,2.00,-2.00', /date "2024-13-01"/],
    ['a missing column', '2024-01-01,Tea,General,4.00,EUR,2.00', /has 6 columns/],
    ['a zero cost', '2024-01-01,Tea,General,0.00,EUR,0.00,0.00', /more than 0/],
    ['more owed than the cost', '2024-01-01,Tea,General,4.00,EUR,5.00,-5.00', /more than the cost/],
    ['a partial payment', '2024-01-01,Pay,Payment,4.00,EUR,2.00,-2.00', /whole cost/],
  ])('refuses %s, naming its line', (_, row, reason) => {
    expect(errorOf(exportOf(['2024-01-01,Ok,General,2.00,EUR,1.00,-1.00', row]))).toMatchObject({
      line: 4,
      reason: expect.stringMatching(reason),
    });
  });

  it('refuses a second currency', () => {
    const text = exportOf([
      '2024-01-01,Tea,General,4.00,EUR,2.00,-2.00',
      '2024-01-02,Tea,General,4.00,USD,-2.00,2.00',
    ]);

    expect(errorOf(text)).toMatchObject({ line: 4, reason: expect.stringMatching(/several/) });
  });

  it('refuses a file without its Total balance row', () => {
    const text = [HEADER, '', '2024-01-01,Tea,General,4.00,EUR,2.00,-2.00'].join('\n');

    expect(errorOf(text)).toMatchObject({ line: 3, reason: expect.stringMatching(/Total/) });
  });

  it('refuses a Total balance that the rows do not add up to', () => {
    const text = exportOf(['2024-01-01,Tea,General,4.00,EUR,2.00,-2.00'], '3.00,-3.00');

    expect(errorOf(text)).toMatchObject({ line: 5, reason: expect.stringMatching(/Ana/) });
  });

  it('refuses an unclosed quote', () => {
    expect(errorOf(exportOf(['2024-01-01,"Tea,General,4.00,EUR,2.00,-2.00']))).toMatchObject({
      line: 3,
      reason: expect.stringMatching(/never closed/),
    });
  });
});

describe('toImportedExpenses', () => {
  const imported = toImportedExpenses(parseSplitwiseExport(SAMPLE));
  const byName = (name: string) => imported.filter((expense) => expense.name === name);

  it('keeps one payer, everyone with a net, and the date, at noon UTC', () => {
    expect(byName('Taxi')[0]).toMatchObject({
      isPayment: false,
      date: new Date('2024-01-12T12:00:00.000Z'),
      category: 'taxi',
      amount: 3000,
      currency: 'EUR',
      shares: [
        { person: 0, net: -1500, paid: 0 },
        { person: 2, net: 1500, paid: 3000 },
      ],
      note: null,
    });
  });

  it('splits the cost between several payers in proportion to what they are owed', () => {
    const [cabin] = byName('Cabin');

    expect(cabin?.shares).toEqual([
      { person: 0, net: 10000, paid: 20000 },
      { person: 1, net: 5000, paid: 10000 },
      { person: 2, net: -15000, paid: 0 },
    ]);
    expect(cabin?.note).toMatch(/Ana 200\.00, Ben 100\.00/);
  });

  it('gives the leftover cents of a proportional split to the largest remainders', () => {
    const text = [
      'Date,Description,Category,Cost,Currency,Ana,Ben,Cleo',
      '2024-01-01,Coins,General,0.10,EUR,0.01,0.02,-0.03',
      '2024-03-01,Total balance, , ,EUR,0.01,0.02,-0.03',
    ].join('\n');

    const [coins] = toImportedExpenses(parseSplitwiseExport(text));

    expect(coins?.shares.map((share) => share.paid)).toEqual([3, 7, 0]);
  });

  it('maps categories, unknown ones and payments to general', () => {
    expect(byName('Dinner, with wine')[0]?.category).toBe('diningOut');
    expect(byName('Cabin')[0]?.category).toBe('travel');
    expect(byName('Mystery')[0]?.category).toBe('general');
    expect(byName('Ben paid Ana')[0]).toMatchObject({ isPayment: true, category: 'general' });
  });

  it('leaves out rows that move no money', () => {
    expect(byName('Own lunch')).toEqual([]);
  });

  it('gives identical rows different keys, and the same keys on every read', () => {
    const keys = imported.map((expense) => expense.importKey);
    const again = toImportedExpenses(parseSplitwiseExport(SAMPLE)).map((e) => e.importKey);

    expect(new Set(keys).size).toBe(keys.length);
    expect(again).toEqual(keys);
  });
});
