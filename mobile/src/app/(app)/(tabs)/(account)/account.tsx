import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { NotificationsSection } from '@/components/account/NotificationsSection';
import { shareDataExport } from '@/components/account/downloadData';
import {
  Avatar,
  CurrencySheet,
  ListRow,
  SETTINGS_ICON_SIZE,
  Section,
  SettingsIcon,
  Skeleton,
  Spinner,
  Text,
  icons,
  rowInset,
  toast,
} from '@/components/ui';
import { LANGUAGES, useLanguageSetting } from '@/i18n';
import { api } from '@/lib/api';
import { confirmAction } from '@/lib/dialogs';
import { useAddExpenseStore } from '@/store/addExpenseStore';
import { useAuthStore } from '@/store/authStore';
import { useRecentCurrencies } from '@/store/recentCurrencies';
import { isSameSession } from '@/store/userState';
import { colors, spacing } from '@/theme/tokens';

const PROFILE_AVATAR_SIZE = 60;

const iconInset = rowInset(SETTINGS_ICON_SIZE);

/** Port of the web's src/pages/account.tsx, laid out like the Settings app. */
const Account = () => {
  const { t, i18n } = useTranslation();
  const languageSetting = useLanguageSetting((state) => state.setting);
  const signOut = useAuthStore((state) => state.signOut);
  const sessionUser = useAuthStore((state) => state.user);
  const serverUrl = useAuthStore((state) => state.serverUrl);
  const meQuery = api.user.me.useQuery();
  const downloadData = api.user.downloadData.useMutation();
  const utils = api.useUtils();
  const updateProfile = api.user.updateUserDetail.useMutation();
  const setPreferredCurrency = useAddExpenseStore((s) => s.actions.setPreferredCurrency);
  const recentCurrencies = useRecentCurrencies((s) => s.recent);
  const rememberCurrency = useRecentCurrencies((s) => s.remember);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const savingCurrency = useRef(false);
  const [signingOut, setSigningOut] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const user = meQuery.data ?? sessionUser;
  const version = Constants.expoConfig?.version;

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    meQuery.refetch().finally(() => setRefreshing(false));
  }, [meQuery]);

  const confirmSignOut = () =>
    confirmAction({
      title: t('account.sign_out'),
      message: t('account.sign_out_confirm'),
      confirmLabel: t('account.sign_out'),
      cancelLabel: t('common.cancel'),
      destructive: true,
      onConfirm: () => {
        setSigningOut(true);
        signOut().catch(console.warn);
      },
    });

  const changeCurrency = async (currency: string) => {
    if (savingCurrency.current || currency === user?.currency) {
      return;
    }

    savingCurrency.current = true;
    // The token is null on web (cookie session); the user object is replaced on every sign-in.
    const session = useAuthStore.getState().user;

    try {
      await updateProfile.mutateAsync({ currency });

      // Signed out or switched accounts while saving: don't touch the next session's state.
      if (!isSameSession(session, useAuthStore.getState().user)) {
        return;
      }

      setPreferredCurrency(currency);
      rememberCurrency(currency);
      await utils.user.me.invalidate();
    } catch (error) {
      console.warn(error);

      if (isSameSession(session, useAuthStore.getState().user)) {
        toast.error(t('account.currency_failed'));
      }
    } finally {
      savingCurrency.current = false;
    }
  };

  const exportData = async () => {
    try {
      const data = await downloadData.mutateAsync();

      if (!(await shareDataExport(data, t('account.download_data')))) {
        toast.error(t('account.download_unavailable'));
      }
    } catch (error) {
      console.warn(error);
      toast.error(t('account.download_failed'));
    }
  };

  const profile = user ? (
    <ListRow
      left={<Avatar name={user.name} username={user.username} size={PROFILE_AVATAR_SIZE} />}
      title={
        <Text variant="title3" weight="regular" numberOfLines={1}>
          {user.name ?? user.username}
        </Text>
      }
      subtitle={user.name && user.username ? user.username : undefined}
      accessory="chevron"
      accessibilityLabel={t('account.edit_details')}
      onPress={() => router.push('/edit-profile')}
    />
  ) : (
    <View style={styles.profileLoading}>
      <Skeleton width={PROFILE_AVATAR_SIZE} height={PROFILE_AVATAR_SIZE} radius={30} />
      <View style={styles.profileLoadingText}>
        <Skeleton width={160} height={20} />
        <Skeleton width={200} height={14} />
      </View>
    </View>
  );

  return (
    // The scroll view is the screen's first view, so the large title collapses with it.
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <Section>{profile}</Section>

      {/* Web gets its own notifications with Web Push. */}
      {'web' === Platform.OS ? null : <NotificationsSection />}

      <Section
        header={t('account.preferences')}
        footer={user ? t('account.currency_hint') : undefined}
        separatorInset={iconInset}
      >
        <ListRow
          left={<SettingsIcon name={icons.language} color="blue" />}
          title={t('account.language')}
          detail={
            'system' === languageSetting
              ? t('account.language_system')
              : LANGUAGES.find((language) => language.code === i18n.language)?.name
          }
          accessory="chevron"
          onPress={() => router.push('/language')}
        />
        {user ? (
          <ListRow
            left={<SettingsIcon name={icons.currency} color="green" />}
            title={t('account.currency')}
            detail={user.currency}
            right={updateProfile.isLoading ? <Spinner /> : undefined}
            accessory={updateProfile.isLoading ? undefined : 'chevron'}
            disabled={updateProfile.isLoading}
            onPress={() => {
              if (!currencyOpen && !updateProfile.isLoading) {
                setCurrencyOpen(true);
              }
            }}
          />
        ) : null}
      </Section>

      <Section header={t('account.server')} separatorInset={iconInset}>
        <ListRow
          left={<SettingsIcon name={icons.server} color="indigo" />}
          title={t('account.server_address')}
          subtitle={serverUrl ?? undefined}
        />
      </Section>

      <Section header={t('account.data')} separatorInset={iconInset}>
        <ListRow
          left={<SettingsIcon name={icons.download} color="teal" />}
          title={t('account.download_data')}
          right={downloadData.isLoading ? <Spinner /> : undefined}
          accessory={downloadData.isLoading ? undefined : 'chevron'}
          disabled={downloadData.isLoading}
          onPress={() => void exportData()}
        />
      </Section>

      {version ? (
        <Section header={t('account.about')}>
          <ListRow title={t('account.version_label')} detail={version} />
        </Section>
      ) : null}

      <Section>
        <ListRow
          title={
            <Text color="destructive" align="center">
              {t('account.sign_out')}
            </Text>
          }
          right={signingOut ? <Spinner /> : undefined}
          disabled={signingOut}
          onPress={confirmSignOut}
          accessibilityLabel={t('account.sign_out')}
        />
      </Section>

      <CurrencySheet
        visible={currencyOpen}
        value={user?.currency ?? ''}
        recent={recentCurrencies}
        onChange={(currency) => void changeCurrency(currency)}
        onClose={() => setCurrencyOpen(false)}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.groupedBackground,
  },
  content: {
    paddingTop: spacing[2],
    paddingBottom: spacing[8],
  },
  profileLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    padding: spacing[4],
  },
  profileLoadingText: {
    flex: 1,
    gap: spacing[2],
  },
});

export default Account;
