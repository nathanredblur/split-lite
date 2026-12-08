import React from 'react';
import { StyleSheet, View } from 'react-native';

import { colors } from '@/theme/tokens';

import { GeneratedAvatar } from './GeneratedAvatar';

export interface AvatarProps {
  name?: string | null;
  /** Seeds the generated avatar when there is no name. */
  username?: string | null;
  size?: number;
  /** A group: groups are drawn with a different pattern. */
  group?: boolean;
}

/** User or group avatar: a generated picture, seeded with the name (or the username). */
export const Avatar: React.FC<AvatarProps> = ({ name, username, size = 40, group = false }) => {
  const label = name?.trim() || username?.trim() || '';
  const shape = { width: size, height: size, borderRadius: size / 2 };

  return (
    <View style={[styles.base, shape]} accessibilityLabel={label}>
      <GeneratedAvatar
        seed={group ? (name ?? undefined) : (name ?? username ?? '')}
        variant={group ? 'bauhaus' : 'beam'}
        size={size}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
    backgroundColor: colors.fill,
  },
});
