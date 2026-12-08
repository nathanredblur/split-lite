import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { toast } from '@/components/ui';
import { api } from '@/lib/api';
import { inviteParticipant } from '@/store/addExpenseStore';

/**
 * Adds a friend by their username on this server: they join the form as a placeholder until the
 * server returns their account.
 */
export const useInviteFriend = () => {
  const { t } = useTranslation();
  const utils = api.useUtils();
  const { mutateAsync } = api.user.addFriend.useMutation({
    onSuccess: () => utils.user.getFriends.invalidate(),
  });

  return useCallback(
    (username: string) => {
      inviteParticipant(username, (value) => mutateAsync({ username: value })).catch(
        (error: unknown) => {
          toast.error(error instanceof Error ? error.message : t('expense.invite_failed'));
        },
      );
    },
    [mutateAsync, t],
  );
};
