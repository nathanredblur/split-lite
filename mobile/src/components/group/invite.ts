import { type TFunction } from 'i18next';
import { Platform, Share } from 'react-native';

import { toast } from '@/components/ui';

import { buildInviteLink } from './inviteLink';

/** The group's invite link: the app's join screen, or this server's on web. */
export const getInviteLink = (publicId: string) =>
  buildInviteLink(publicId, 'web' === Platform.OS ? window.location.origin : null);

const copyOnWeb = async (url: string, t: TFunction) => {
  try {
    if (!navigator.clipboard) {
      throw new Error('The clipboard needs a secure (https) page.');
    }
    await navigator.clipboard.writeText(url);
    toast.success(t('groups.link_copied'));
  } catch (error) {
    console.warn('Copying the invite link failed:', error);
    toast.error(t('groups.link_copy_failed'));
  }
};

/** The browser's share sheet when there is one, else the link is copied with a notice. */
const shareOnWeb = async (data: { title: string; text: string; url: string }, t: TFunction) => {
  if (navigator.share) {
    try {
      await navigator.share(data);
      return;
    } catch (error) {
      // Dismissed by the user: nothing to do. Not allowed here: copy instead.
      if (error instanceof Error && 'AbortError' === error.name) {
        return;
      }
    }
  }
  await copyOnWeb(data.url, t);
};

/** Opens the share sheet with the group's invite link (copies it on browsers without one). */
export const shareInviteLink = async (group: { name: string; publicId: string }, t: TFunction) => {
  const url = getInviteLink(group.publicId);
  const title = t('groups.invite_title', { name: group.name });
  const message = t('groups.invite_message');

  if ('web' === Platform.OS) {
    await shareOnWeb({ title, text: message, url }, t);
    return;
  }

  try {
    // iOS shares `url` as a link next to the message; Android only shares `message`.
    await Share.share(
      'ios' === Platform.OS ? { title, message, url } : { title, message: `${message}\n${url}` },
      { dialogTitle: title, subject: title },
    );
  } catch (error) {
    console.warn(error);
  }
};
