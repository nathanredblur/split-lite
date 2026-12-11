/**
 * Reads the CSV that Splitwise exports for a group and rebuilds its expenses and payments.
 *
 * The file is `Date,Description,Category,Cost,Currency,<person>,<person>,…`. Each person column
 * is that person's net on the row (positive: they are owed), so a row adds up to zero. Rows of
 * category `Payment` are settlements. The last row, `Total balance`, has everyone's final balance
 * and is not an expense: it is checked against the sum of the rows instead.
 */
import { createHash } from 'node:crypto';

import { MAX_AMOUNT_CENTS } from '~/utils/numbers';

import { ImportFileError, parseCsv } from './csv';
import { toAppCategory } from './splitwiseCategories';

const FIXED_HEADERS = ['Date', 'Description', 'Category', 'Cost', 'Currency'];
const PEOPLE_START = FIXED_HEADERS.length;
const TOTAL_BALANCE = 'Total balance';
const PAYMENT = 'Payment';

/** A row of the export, amounts in cents. `nets` follows the order of `people`. */
export type SplitwiseRow = {
  line: number;
  date: string;
  description: string;
  category: string;
  cost: number;
  currency: string;
  nets: number[];
};

export type SplitwiseExport = {
  /** The person columns, in file order. */
  people: string[];
  currency: string;
  rows: SplitwiseRow[];
  /** Everyone's final balance from the `Total balance` row, in cents, in the order of `people`. */
  totals: number[];
};

/** "1234.5" → 123450 cents. Splitwise writes amounts with a dot and up to two decimals. */
const parseCents = (value: string, line: number, column: string) => {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) {
    throw new ImportFileError(line, `${column} "${value}" is not an amount like 1234.56`);
  }
  const [, sign = '', whole = '0', fraction = ''] = match;
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (MAX_AMOUNT_CENTS < cents) {
    throw new ImportFileError(line, `${column} ${value} is larger than the app can store`);
  }
  return '-' === sign ? -cents : cents;
};

const parseDate = (value: string, line: number) => {
  const date = new Date(`${value}T12:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(date.getTime())) {
    throw new ImportFileError(line, `date "${value}" is not a date like 2024-01-31`);
  }
  return value;
};

const parseHeader = (fields: string[]) => {
  const fixed = fields.slice(0, PEOPLE_START);
  const people = fields.slice(PEOPLE_START).map((name) => name.trim());
  if (fixed.join(',') !== FIXED_HEADERS.join(',')) {
    throw new ImportFileError(
      1,
      `the header must start with ${FIXED_HEADERS.join(',')}, but it is ${fixed.join(',')}. ` +
        'Upload the CSV that Splitwise exports for a group.',
    );
  }
  if (2 > people.length) {
    throw new ImportFileError(1, 'the header has no columns for at least two people');
  }
  if (people.some((name) => '' === name) || new Set(people).size !== people.length) {
    throw new ImportFileError(1, 'every person column needs a different, non-empty name');
  }
  return people;
};

const parseNets = (fields: string[], line: number, people: string[]) =>
  fields
    .slice(PEOPLE_START)
    .map((value, index) => parseCents(value, line, `${people[index]}'s amount`));

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Checks a row's money: it adds up, and the cost covers what the payers are owed. */
const assertRowAmounts = (row: SplitwiseRow) => {
  const { line, cost, nets } = row;
  if (0 !== sum(nets)) {
    throw new ImportFileError(line, `the people's amounts add up to ${sum(nets) / 100}, not 0`);
  }
  if (0 >= cost) {
    throw new ImportFileError(line, `the cost must be more than 0 (refunds aren't supported)`);
  }
  const owed = sum(nets.filter((net) => 0 < net));
  if (PAYMENT === row.category) {
    if (2 !== nets.filter((net) => 0 !== net).length || owed !== cost) {
      throw new ImportFileError(line, 'a payment must move the whole cost from one person to one');
    }
  } else if (cost < owed) {
    throw new ImportFileError(line, 'the amounts owed to the payers add up to more than the cost');
  }
};

const parseRow = (
  { line, fields }: { line: number; fields: string[] },
  people: string[],
): SplitwiseRow => {
  if (fields.length !== PEOPLE_START + people.length) {
    throw new ImportFileError(
      line,
      `the row has ${fields.length} columns, but the header has ${PEOPLE_START + people.length}`,
    );
  }
  const [date = '', description = '', category = '', cost = '', currency = ''] = fields;
  if ('' === description.trim()) {
    throw new ImportFileError(line, 'the description is empty');
  }
  if ('' === currency.trim()) {
    throw new ImportFileError(line, 'the currency is empty');
  }
  const row = {
    line,
    date: parseDate(date.trim(), line),
    description,
    category: category.trim(),
    cost: parseCents(cost, line, 'cost'),
    currency: currency.trim(),
    nets: parseNets(fields, line, people),
  };
  assertRowAmounts(row);
  return row;
};

const parseTotals = (
  record: { line: number; fields: string[] } | undefined,
  people: string[],
  rows: SplitwiseRow[],
) => {
  if (!record || TOTAL_BALANCE !== record.fields[1]?.trim()) {
    throw new ImportFileError(
      record?.line ?? 1,
      `the last row must be "${TOTAL_BALANCE}": the file looks cut short`,
    );
  }
  if (record.fields.length !== PEOPLE_START + people.length) {
    throw new ImportFileError(
      record.line,
      'the total balance row has a different number of columns',
    );
  }
  const totals = parseNets(record.fields, record.line, people);
  people.forEach((person, index) => {
    const fromRows = sum(rows.map((row) => row.nets[index] ?? 0));
    if (fromRows !== totals[index]) {
      throw new ImportFileError(
        record.line,
        `${person}'s total balance is ${(totals[index] ?? 0) / 100}, ` +
          `but the rows add up to ${fromRows / 100}`,
      );
    }
  });
  return totals;
};

/** Parses and checks a whole export. Throws `ImportFileError` with the line and the reason. */
export const parseSplitwiseExport = (text: string): SplitwiseExport => {
  const [header, ...records] = parseCsv(text);
  if (!header) {
    throw new ImportFileError(1, 'the file is empty');
  }
  const people = parseHeader(header.fields);
  const totalRecord = records.pop();
  const rows = records.map((record) => parseRow(record, people));

  const [first] = rows;
  const currency = first?.currency ?? totalRecord?.fields[4]?.trim() ?? '';
  const other = rows.find((row) => row.currency !== currency);
  if (other) {
    throw new ImportFileError(
      other.line,
      `the currency is ${other.currency}, but earlier rows are in ${currency}. ` +
        'Files with several currencies are not supported.',
    );
  }

  return { people, currency, rows, totals: parseTotals(totalRecord, people, rows) };
};

/** One person's part of an imported expense, in cents. `paid` is 0 for who paid nothing. */
export type ImportedShare = { person: number; net: number; paid: number };

/** An expense or payment rebuilt from a row, amounts in cents, people by column index. */
export type ImportedExpense = {
  line: number;
  isPayment: boolean;
  /** Noon UTC, so the calendar day is the same a few time zones away. */
  date: Date;
  name: string;
  category: string;
  amount: number;
  currency: string;
  /** Everyone with a non-zero net: payers have a positive one. */
  shares: ImportedShare[];
  /** Explains a rebuilt split that Splitwise doesn't show, else null. */
  note: string | null;
  /** Identifies the row, so the same file imported twice adds nothing. */
  importKey: string;
};

/**
 * Splits the cost between the payers in proportion to what each is owed, in whole cents, the
 * leftover cents to the largest remainders. BigInt: cost × net can pass 2^53.
 */
const splitPaid = (cost: number, owed: number[]) => {
  const total = BigInt(sum(owed));
  const exact = owed.map((net) => BigInt(cost) * BigInt(net));
  const paid = exact.map((value) => Number(value / total));
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value % total }))
    .sort((a, b) =>
      a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
    );
  for (let left = cost - sum(paid), next = 0; 0 < left; left -= 1, next += 1) {
    const { index } = byRemainder[next] ?? { index: 0 };
    paid[index] = (paid[index] ?? 0) + 1;
  }
  return paid;
};

const formatCents = (cents: number) => (cents / 100).toFixed(2);

const toShares = (row: SplitwiseRow, people: string[]) => {
  const shares = row.nets
    .map((net, person) => ({ person, net, paid: 0 }))
    .filter((share) => 0 !== share.net);
  const payers = shares.filter((share) => 0 < share.net);
  const paid = splitPaid(
    row.cost,
    payers.map((payer) => payer.net),
  );
  payers.forEach((payer, index) => {
    payer.paid = paid[index] ?? 0;
  });
  const note =
    1 < payers.length
      ? 'Imported from Splitwise, which only gives what each person is owed: the cost is split ' +
        'between the payers in proportion to that (' +
        payers.map((payer) => `${people[payer.person]} ${formatCents(payer.paid)}`).join(', ') +
        ').'
      : null;
  return { shares, note };
};

const hashRow = (row: SplitwiseRow, occurrence: number) =>
  createHash('sha256')
    .update(JSON.stringify([row.date, row.description, row.cost, row.nets, occurrence]))
    .digest('hex');

/**
 * Rebuilds the expenses and payments of an export. Rows where nobody is owed anything (someone
 * paid only for themselves) change no balance and are left out: see `summarizeExport`.
 */
export const toImportedExpenses = ({ people, rows }: SplitwiseExport): ImportedExpense[] => {
  // Two identical rows are two expenses: the count of earlier copies tells them apart.
  const seen = new Map<string, number>();
  return rows
    .filter((row) => row.nets.some((net) => 0 !== net))
    .map((row) => {
      const identity = JSON.stringify([row.date, row.description, row.cost, row.nets]);
      const occurrence = seen.get(identity) ?? 0;
      seen.set(identity, occurrence + 1);
      const isPayment = PAYMENT === row.category;
      const { shares, note } = toShares(row, people);
      return {
        line: row.line,
        isPayment,
        date: new Date(`${row.date}T12:00:00.000Z`),
        name: row.description.trim(),
        category: isPayment ? 'general' : toAppCategory(row.category),
        amount: row.cost,
        currency: row.currency,
        shares,
        note,
        importKey: hashRow(row, occurrence),
      };
    });
};

export type ExportSummary = {
  expenses: number;
  payments: number;
  /** Lines of rows that change no balance and are not imported. */
  skippedLines: number[];
  firstDate: string | null;
  lastDate: string | null;
  currency: string;
  /** Everyone's balance once imported, in cents: the `Total balance` row. */
  finalBalances: { person: string; amount: number }[];
};

/** What an import would add, to show before anything is written. */
export const summarizeExport = (data: SplitwiseExport): ExportSummary => {
  const imported = toImportedExpenses(data);
  const dates = data.rows.map((row) => row.date).sort();
  const payments = imported.filter((expense) => expense.isPayment).length;
  const importedLines = new Set(imported.map((expense) => expense.line));
  return {
    expenses: imported.length - payments,
    payments,
    skippedLines: data.rows.map((row) => row.line).filter((line) => !importedLines.has(line)),
    firstDate: dates[0] ?? null,
    lastDate: dates.at(-1) ?? null,
    currency: data.currency,
    finalBalances: data.people.map((person, index) => ({
      person,
      amount: data.totals[index] ?? 0,
    })),
  };
};
