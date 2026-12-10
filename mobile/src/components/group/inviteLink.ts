/**
 * The group's invite link. In the app it opens the join screen through the `splitlite://` scheme;
 * on web (`webOrigin`, the page's origin) it's the same screen's address on this server, so it
 * also works for someone without the app or still signed out.
 */
export const buildInviteLink = (publicId: string, webOrigin: string | null) =>
  `${webOrigin ?? 'splitlite:/'}/join-group?groupId=${encodeURIComponent(publicId)}`;
