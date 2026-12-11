import {
  type ImportGroup,
  type ImportUser,
  NEW_GROUP,
  groupNameFromFile,
  guessUser,
} from '~/server/admin/import';
import { type AdminMessage, escapeHtml, renderShell } from '~/server/admin/page';
import { type SplitwiseExport, summarizeExport } from '~/server/import/splitwise';

const BACK = '<p class="hint"><a href="/admin">← Back to accounts</a></p>';

const formatCents = (cents: number) =>
  (cents / 100).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Reads the chosen file into the form, so it posts as a normal form with no upload parsing. */
const UPLOAD_SCRIPT = `
document.getElementById('upload').addEventListener('submit', async (event) => {
  const form = event.currentTarget;
  const file = document.getElementById('file').files[0];
  if (!file || form.elements.csv.value) return;
  event.preventDefault();
  form.elements.csv.value = await file.text();
  form.elements.fileName.value = file.name;
  form.submit();
});`;

export const renderUploadPage = (message?: AdminMessage) =>
  renderShell({
    title: 'Import from Splitwise',
    message,
    body: `${BACK}
  <h1>Import from Splitwise</h1>
  <p class="hint">In Splitwise, open the group and export it as a spreadsheet (CSV). Upload that
    file here: you see what it holds before anything is imported.</p>
  <form id="upload" class="stack" method="post" action="/admin/import/preview">
    <label>CSV file <input id="file" type="file" accept=".csv,text/csv" required></label>
    <input type="hidden" name="csv">
    <input type="hidden" name="fileName">
    <button>Preview</button>
  </form>
  <script>${UPLOAD_SCRIPT}</script>`,
  });

const option = (value: string | number, label: string, selected: boolean) =>
  `<option value="${value}"${selected ? ' selected' : ''}>${escapeHtml(label)}</option>`;

const renderGroupPicker = (groups: ImportGroup[], form: URLSearchParams) => {
  const chosen = form.get('group') ?? NEW_GROUP;
  const groupOptions = groups.map((group) => {
    const members = group.groupUsers.map(({ user }) => user.username).join(', ');
    return option(group.id, `${group.name} #${group.id} (${members})`, String(group.id) === chosen);
  });
  return `<label>Group
      <select name="group">
        ${option(NEW_GROUP, 'New group', NEW_GROUP === chosen)}
        ${groupOptions.join('')}
      </select>
    </label>
    <label>Name of the new group
      <input name="groupName" value="${escapeHtml(form.get('groupName') ?? groupNameFromFile(form.get('fileName') ?? ''))}">
    </label>`;
};

const renderPersonPicker = (
  person: string,
  index: number,
  users: ImportUser[],
  form: URLSearchParams,
) => {
  const chosen = form.get(`user${index}`) ?? String(guessUser(person, users) ?? '');
  const userOptions = users.map((user) =>
    option(user.id, `${user.username} (${user.name ?? user.username})`, String(user.id) === chosen),
  );
  return `<label>“${escapeHtml(person)}” is
      <select name="user${index}" required>
        ${option('', 'Choose an account', '' === chosen)}
        ${userOptions.join('')}
      </select>
    </label>`;
};

const renderSummary = (data: SplitwiseExport) => {
  const summary = summarizeExport(data);
  const balances = summary.finalBalances
    .map(
      ({ person, amount }) =>
        `<tr><td>${escapeHtml(person)}</td><td class="amount">${formatCents(amount)} ${escapeHtml(summary.currency)}</td></tr>`,
    )
    .join('');
  const skipped = summary.skippedLines.length
    ? `<dt>Skipped</dt><dd>${summary.skippedLines.length} rows that move no money
        (lines ${summary.skippedLines.join(', ')})</dd>`
    : '';
  return `<dl class="summary">
      <dt>Expenses</dt><dd>${summary.expenses}</dd>
      <dt>Payments</dt><dd>${summary.payments}</dd>
      ${skipped}
      <dt>Dates</dt><dd>${summary.firstDate ?? '–'} to ${summary.lastDate ?? '–'}</dd>
      <dt>Currency</dt><dd>${escapeHtml(summary.currency)}</dd>
    </dl>
    <h2>Balances after the import</h2>
    <p class="hint">From the file's Total balance row. Positive: the others owe them.</p>
    <table><tbody>${balances}</tbody></table>`;
};

/**
 * What the file holds and the form to confirm it: target group and the account of each person.
 * The file travels again in a hidden field, so nothing is stored until the import is confirmed.
 */
export const renderPreviewPage = ({
  data,
  form,
  groups,
  users,
  message,
}: {
  data: SplitwiseExport;
  form: URLSearchParams;
  groups: ImportGroup[];
  users: ImportUser[];
  message?: AdminMessage | undefined;
}) =>
  renderShell({
    title: 'Import from Splitwise',
    message,
    body: `${BACK}
  <h1>Import ${escapeHtml(form.get('fileName') || 'Splitwise export')}</h1>
  ${renderSummary(data)}
  <h2>Where it goes</h2>
  <form class="stack" method="post" action="/admin/import"
    onsubmit="this.querySelector('button').disabled = true">
    <textarea name="csv" hidden>${escapeHtml(form.get('csv') ?? '')}</textarea>
    <input type="hidden" name="fileName" value="${escapeHtml(form.get('fileName') ?? '')}">
    ${renderGroupPicker(groups, form)}
    ${data.people.map((person, index) => renderPersonPicker(person, index, users, form)).join('')}
    <p class="hint">Rows already imported into the group are skipped, so importing the same file
      again adds nothing.</p>
    <button>Import</button>
  </form>`,
  });
