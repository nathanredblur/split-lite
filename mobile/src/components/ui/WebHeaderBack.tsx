import { router } from 'expo-router';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { type ColorValue, Pressable, StyleSheet } from 'react-native';

import { Icon, icons } from './Icon';

interface WebHeaderBackProps {
  canGoBack?: boolean;
  tintColor?: ColorValue;
}

/**
 * The web header's back button. React Navigation's is 30 px and names itself after the previous
 * screen, which is a route group like "(tabs)" for screens over the tabs.
 */
export const WebHeaderBack: React.FC<WebHeaderBackProps> = ({ canGoBack, tintColor }) => {
  const { t } = useTranslation();

  if (!canGoBack) {
    return null;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('common.back')}
      onPress={() => router.back()}
      style={styles.button}
    >
      <Icon name={icons.chevronLeft} size={24} color={tintColor} />
    </Pressable>
  );
};

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
