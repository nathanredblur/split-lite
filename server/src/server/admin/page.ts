import { type listUsers } from '~/server/admin/users';

type AdminUser = Awaited<ReturnType<typeof listUsers>>[number];

export const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const formatDate = (date: Date) => date.toISOString().slice(0, 10);

const STYLE = `
  :root { color-scheme: light dark; --accent: #0d9488; --muted: #6b7280; --line: #d1d5db66; }
  * { box-sizing: border-box; }
  body { font: 15px/1.5 system-ui, sans-serif; margin: 0 auto; max-width: 760px; padding: 32px 20px; }
  h1 { margin: 0 0 4px; font-size: 24px; }
  h2 { font-size: 17px; margin: 32px 0 12px; }
  p.hint { color: var(--muted); margin: 0 0 24px; }
  code { font-size: 14px; padding: 2px 6px; border-radius: 6px; background: var(--line); }
  form.create { display: grid; grid-template-columns: repeat(3, 1fr) auto; gap: 8px; }
  input { font: inherit; padding: 8px 10px; border: 1px solid var(--line); border-radius: 8px;
    background: transparent; color: inherit; min-width: 0; }
  button { font: inherit; padding: 8px 14px; border: 0; border-radius: 8px; cursor: pointer;
    background: var(--accent); color: white; }
  button.danger { background: #dc2626; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 10px 6px; border-bottom: 1px solid var(--line);
    vertical-align: middle; }
  th { font-size: 13px; color: var(--muted); font-weight: 500; }
  td form { display: inline-flex; gap: 6px; }
  td input { width: 150px; }
  .removed { color: var(--muted); text-decoration: line-through; }
  .message { padding: 10px 14px; border-radius: 8px; margin: 16px 0; }
  .message.ok { background: #0d948822; } .message.error { background: #dc262622; }
  select, textarea { font: inherit; padding: 8px 10px; border: 1px solid var(--line);
    border-radius: 8px; background: transparent; color: inherit; }
  form.stack { display: grid; gap: 12px; max-width: 480px; }
  form.stack label { display: grid; gap: 4px; }
  dl.summary { display: grid; grid-template-columns: auto 1fr; gap: 4px 16px; }
  dl.summary dt { color: var(--muted); }
  td.amount { text-align: right; font-variant-numeric: tabular-nums; }
  @media (max-width: 640px) { form.create { grid-template-columns: 1fr; } }
`;

export type AdminMessage = { kind: 'ok' | 'error'; text: string };

/** The document every admin page shares: head, styles and the message after an action. */
export const renderShell = ({
  title,
  message,
  body,
}: {
  title: string;
  message?: AdminMessage | undefined;
  body: string;
}) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>${STYLE}</style>
</head>
<body>
  ${message ? `<div class="message ${message.kind}" role="status">${escapeHtml(message.text)}</div>` : ''}
  ${body}
</body>
</html>`;

const renderUserRow = (user: AdminUser) => {
  if (user.deletedAt) {
    return `<tr>
      <td class="removed">${escapeHtml(user.username)}</td>
      <td class="removed">${escapeHtml(user.name ?? '')}</td>
      <td>Removed ${formatDate(user.deletedAt)}</td>
      <td></td>
    </tr>`;
  }
  const name = escapeHtml(user.username);
  return `<tr>
    <td><strong>${name}</strong></td>
    <td>${escapeHtml(user.name ?? '')}</td>
    <td>${formatDate(user.createdAt)} · ${user._count.sessions} device(s)</td>
    <td>
      <form method="post" action="/admin/users/${user.id}/password">
        <input name="password" type="password" placeholder="New password" required
          minlength="8" autocomplete="new-password" aria-label="New password for ${name}">
        <button>Set</button>
      </form>
      <form method="post" action="/admin/users/${user.id}/remove"
        onsubmit="return confirm('Remove ${name}? They are signed out and cannot sign in again. Shared expenses stay.')">
        <button class="danger">Remove</button>
      </form>
    </td>
  </tr>`;
};

/** The whole admin page: how to connect the app, the create form and the user list. */
export const renderAdminPage = ({
  users,
  serverUrl,
  message,
}: {
  users: AdminUser[];
  serverUrl: string;
  message?: AdminMessage | undefined;
}) =>
  renderShell({
    title: 'Split Lite admin',
    message,
    body: `<h1>Split Lite</h1>
  <p class="hint">In the app, sign in with the server URL <code>${escapeHtml(serverUrl)}</code>
    and a username and password from this page.</p>

  <h2>New account</h2>
  <form class="create" method="post" action="/admin/users">
    <input name="username" placeholder="Username" required pattern="[A-Za-z0-9._\\-]{2,32}"
      autocomplete="off" aria-label="Username">
    <input name="name" placeholder="Display name" autocomplete="off" aria-label="Display name">
    <input name="password" type="password" placeholder="Password" required minlength="8"
      autocomplete="new-password" aria-label="Password">
    <button>Create</button>
  </form>

  <h2>Accounts (${users.filter((user) => !user.deletedAt).length})</h2>
  ${
    users.length
      ? `<table>
    <thead><tr><th>Username</th><th>Name</th><th>Created</th><th></th></tr></thead>
    <tbody>${users.map(renderUserRow).join('')}</tbody>
  </table>`
      : '<p class="hint">No accounts yet. Create the first one above.</p>'
  }

  <h2>Import from Splitwise</h2>
  <p class="hint">Bring a group's history and balances from a Splitwise CSV export.
    <a href="/admin/import">Import a CSV</a></p>`,
  });
