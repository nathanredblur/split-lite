import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { toUsername } from '~/lib/users';

import {
  Avatar,
  EmptyState,
  Icon,
  ListRow,
  Section,
  Skeleton,
  Text,
  icons,
  rowInset,
} from '@/components/ui';
import { type RouterOutputs, api } from '@/lib/api';
import { haptics } from '@/lib/haptics';
import { useAddExpenseStore } from '@/store/addExpenseStore';
import { colors, layout, spacing } from '@/theme/tokens';

import { useInviteFriend } from './useInviteFriend';

type GroupWithMembers = RouterOutputs['group']['getAllGroups'][number]['group'];

const AVATAR_SIZE = 36;

const LoadingRows = () => (
  <Section separatorInset={rowInset(AVATAR_SIZE)}>
    {[0, 1, 2].map((key) => (
      <View key={key} style={styles.loadingRow}>
        <Skeleton width={AVATAR_SIZE} height={AVATAR_SIZE} radius={AVATAR_SIZE / 2} />
        <Skeleton width="55%" height={16} />
      </View>
    ))}
  </Section>
);

/**
 * Friends and groups to split with, filtered by what was typed, like the suggestions under Mail's
 * "To:" field. Port of the web's SelectUserOrGroup.
 */
export const SelectUserOrGroup: React.FC = () => {
  const { t } = useTranslation();
  const nameOrUsername = useAddExpenseStore((s) => s.nameOrUsername);
  const participants = useAddExpenseStore((s) => s.participants);
  const group = useAddExpenseStore((s) => s.group);
  const { addOrUpdateParticipant, removeParticipant, setNameOrUsername, selectGroup } =
    useAddExpenseStore((s) => s.actions);
  const invite = useInviteFriend();

  const friendsQuery = api.user.getFriends.useQuery();
  const groupsQuery = api.group.getAllGroups.useQuery();

  const typed = nameOrUsername.trim();
  const username = toUsername(typed);
  const search = nameOrUsername.toLowerCase();

  const friends = useMemo(
    () =>
      friendsQuery.data?.filter((friend) =>
        (friend.name ?? friend.username)?.toLowerCase().includes(search),
      ),
    [friendsQuery.data, search],
  );
  const groups = useMemo(
    () => groupsQuery.data?.filter((entry) => entry.group.name.toLowerCase().includes(search)),
    [groupsQuery.data, search],
  );

  if (group) {
    return (
      <Text color="destructive" align="center" style={styles.notice}>
        {t('expense.one_group_only')}
      </Text>
    );
  }

  const onGroupSelect = (selected: GroupWithMembers) => {
    selectGroup(
      selected,
      selected.groupUsers.map((groupUser) => groupUser.user),
    );
    setNameOrUsername('');
  };

  // A group can't be combined with other people.
  const showGroups = 1 === participants.length && !!groups?.length;
  const isLoading = friendsQuery.isLoading || groupsQuery.isLoading;

  const onAdd = () => {
    if (!username) {
      return;
    }
    setNameOrUsername(username);
    invite(username);
  };

  const addFooter = username
    ? t('expense.add_username', { username })
    : t('expense.add_friend_hint');

  return (
    <View>
      {'' === typed ? null : (
        <Section footer={addFooter} separatorInset={rowInset(22)}>
          <ListRow
            left={<Icon name={icons.personAdd} color={username ? colors.tint : undefined} />}
            title={t('expense.add_friend')}
            action
            disabled={!username}
            onPress={onAdd}
            accessibilityLabel={t('expense.add_friend')}
          />
        </Section>
      )}

      {isLoading ? <LoadingRows /> : null}

      {friends?.length ? (
        <Section
          header={t('expense.friends')}
          footer={'' === typed ? t('expense.add_friend_hint') : undefined}
          separatorInset={rowInset(AVATAR_SIZE)}
        >
          {friends.map((friend) => {
            const isSelected = participants.some((participant) => participant.id === friend.id);
            return (
              <ListRow
                key={friend.id}
                left={<Avatar name={friend.name} username={friend.username} size={AVATAR_SIZE} />}
                title={friend.name ?? friend.username ?? ''}
                accessory={isSelected ? 'checkmark' : undefined}
                onPress={() => {
                  haptics.selection();
                  if (isSelected) {
                    removeParticipant(friend.id);
                  } else {
                    addOrUpdateParticipant(friend);
                  }
                  setNameOrUsername('');
                }}
              />
            );
          })}
        </Section>
      ) : null}

      {showGroups ? (
        <Section header={t('expense.groups')} separatorInset={rowInset(AVATAR_SIZE)}>
          {groups.map((entry) => (
            <ListRow
              key={entry.groupId}
              left={<Avatar group name={entry.group.name} size={AVATAR_SIZE} />}
              title={entry.group.name}
              subtitle={t('expense.member_count', { count: entry.group.groupUsers.length })}
              onPress={() => onGroupSelect(entry.group)}
            />
          ))}
        </Section>
      ) : null}

      {!isLoading && !username && !friends?.length && !groups?.length ? (
        <EmptyState
          icon={icons.groups}
          title={t('expense.no_matches')}
          description={t('expense.no_matches_description')}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  notice: {
    marginHorizontal: layout.sectionMargin,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    minHeight: layout.rowMinHeight + spacing[2],
    paddingHorizontal: layout.rowPadding,
  },
});
