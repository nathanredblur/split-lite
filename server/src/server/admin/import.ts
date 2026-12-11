import { randomBytes } from 'node:crypto';

import { AdminInputError } from '~/server/admin/users';
import { db } from '~/server/db';
import { importSplitwiseExport } from '~/server/import/importSplitwise';
import { type SplitwiseExport, parseSplitwiseExport } from '~/server/import/splitwise';

export const NEW_GROUP = 'new';

/** The groups an import can go to: archived ones are read-only. */
export const listImportGroups = () =>
  db.group.findMany({
    where: { archivedAt: null },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      groupUsers: { select: { user: { select: { username: true } } } },
    },
  });

export const listImportUsers = () =>
  db.user.findMany({
    where: { deletedAt: null },
    orderBy: { username: 'asc' },
    select: { id: true, username: true, name: true },
  });

export type ImportGroup = Awaited<ReturnType<typeof listImportGroups>>[number];
export type ImportUser = Awaited<ReturnType<typeof listImportUsers>>[number];

/** "ein-trufa-armonia-s-houses_2026-12-10_export.csv" → "Ein trufa armonia s houses". */
export const groupNameFromFile = (fileName: string) => {
  const base = fileName
    .replace(/\.csv$/i, '')
    .replace(/_\d{4}-\d{2}-\d{2}_export$/i, '')
    .replaceAll(/[-_]+/g, ' ')
    .trim();
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : 'Splitwise import';
};

/** The user a person column most likely is: same username or name, else none. */
export const guessUser = (person: string, users: ImportUser[]) => {
  const wanted = person.trim().toLowerCase();
  return users.find(
    (user) =>
      user.username.toLowerCase() === wanted || (user.name ?? '').trim().toLowerCase() === wanted,
  )?.id;
};

/** Parses the uploaded text; a bad file throws ImportFileError with the line and the reason. */
export const readExport = (csv: string) => {
  if (!csv.trim()) {
    throw new AdminInputError('Choose the CSV file that Splitwise exported.');
  }
  return parseSplitwiseExport(csv);
};

const readUserIds = async (form: URLSearchParams, data: SplitwiseExport) => {
  const active = new Set((await listImportUsers()).map((user) => user.id));
  const userIds = data.people.map((person, index) => {
    const userId = Number(form.get(`user${index}`));
    if (!active.has(userId)) {
      throw new AdminInputError(`Choose the account that "${person}" is.`);
    }
    return userId;
  });
  if (new Set(userIds).size !== userIds.length) {
    throw new AdminInputError('Each person in the file needs a different account.');
  }
  return userIds;
};

const readGroupId = async (form: URLSearchParams) => {
  const groupId = Number(form.get('group'));
  const group = await db.group.findUnique({
    where: { id: groupId },
    select: { archivedAt: true },
  });
  if (!group || group.archivedAt) {
    throw new AdminInputError('That group does not exist or is archived. Choose another one.');
  }
  return groupId;
};

const createGroup = (name: string, data: SplitwiseExport, ownerId: number) => {
  if (!name.trim()) {
    throw new AdminInputError('Give the new group a name.');
  }
  return db.group.create({
    data: {
      name: name.trim(),
      publicId: randomBytes(16).toString('base64url'),
      userId: ownerId,
      defaultCurrency: data.currency,
    },
  });
};

/**
 * Imports the confirmed form: the file again, the group (an existing one, or a new one created
 * here and removed again if the import fails) and the account of each person column. The first
 * mapped account shows as the author of the expenses, as /admin has no signed-in user.
 */
export const runImport = async (form: URLSearchParams) => {
  const data = readExport(form.get('csv') ?? '');
  const userIds = await readUserIds(form, data);
  const addedBy = userIds[0] ?? 0;
  const isNew = NEW_GROUP === form.get('group');
  const group = isNew
    ? await createGroup(form.get('groupName') ?? '', data, addedBy)
    : { id: await readGroupId(form) };

  try {
    const result = await importSplitwiseExport({ groupId: group.id, data, userIds, addedBy });
    return { ...result, groupId: group.id };
  } catch (error) {
    if (isNew) {
      await db.group.delete({ where: { id: group.id } });
    }
    throw error;
  }
};

/** The query of the page an import redirects to: numbers only, so no free text goes in the URL. */
export const toResultQuery = (result: Awaited<ReturnType<typeof runImport>>) =>
  new URLSearchParams({
    group: `${result.groupId}`,
    added: `${result.added}`,
    already: `${result.alreadyImported}`,
  }).toString();

/** The message for the result page, or undefined when the query is not an import result. */
export const describeImportResult = async (query: URLSearchParams) => {
  const [groupId, added, already] = ['group', 'added', 'already'].map((key) =>
    Number(query.get(key) ?? Number.NaN),
  );
  if (![groupId, added, already].every(Number.isSafeInteger)) {
    return undefined;
  }
  const group = await db.group.findUnique({ where: { id: groupId }, select: { name: true } });
  if (!group) {
    return undefined;
  }
  return `Imported into "${group.name}" (group #${groupId}): ${added} added, ${already} already there.`;
};
