import { Tabs } from 'expo-router';
import React from 'react';
import { type ColorValue } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName, icons } from '@/components/ui';
import { colors } from '@/theme/tokens';

const TAB_BAR_HEIGHT = 54;

const tabBarIcon = (icon: IconName, selected: IconName = icon) => {
  const TabBarIcon = ({ focused, color }: { focused: boolean; color: ColorValue }) => (
    <Icon name={focused ? selected : icon} color={color} size={24} />
  );

  return TabBarIcon;
};

/**
 * Web has no system tab bar: `NativeTabs` draws a top strip there that covers the large titles.
 * This is a bottom bar like the iOS one, above the home indicator (React Navigation pads it with
 * the safe area). Each tab keeps its own stack, which draws the header.
 */
const TabsLayout = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.tint,
        tabBarInactiveTintColor: colors.secondaryLabel,
        tabBarLabelStyle: { fontSize: 10, lineHeight: 14 },
        tabBarStyle: {
          // The default 49 px squeezes the label to 10 px and clips "y". A custom height replaces
          // the safe area React Navigation would add, so it's added here.
          height: TAB_BAR_HEIGHT + insets.bottom,
          backgroundColor: colors.secondaryBackground,
          borderTopColor: colors.separator,
        },
      }}
    >
      <Tabs.Screen
        name="(balances)"
        options={{
          title: t('tabs.balances'),
          tabBarIcon: tabBarIcon(icons.balances, icons.balancesSelected),
        }}
      />
      <Tabs.Screen
        name="(groups)"
        options={{
          title: t('tabs.groups'),
          tabBarIcon: tabBarIcon(icons.groups, icons.groupsSelected),
        }}
      />
      <Tabs.Screen
        name="(activity)"
        options={{ title: t('tabs.activity'), tabBarIcon: tabBarIcon(icons.activity) }}
      />
      <Tabs.Screen
        name="(account)"
        options={{
          title: t('tabs.account'),
          tabBarIcon: tabBarIcon(icons.account, icons.accountSelected),
        }}
      />
    </Tabs>
  );
};

export default TabsLayout;
