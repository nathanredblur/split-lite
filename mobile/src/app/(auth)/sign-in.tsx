import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Platform, StyleSheet, type TextInputInstance, View } from 'react-native';

import { toUsername } from '~/lib/users';

import { Button, Form, Input, Screen, Text } from '@/components/ui';
import { AuthApiError, signIn } from '@/lib/authApi';
import { normalizeServerUrl, serverUrlFromOrigin } from '@/lib/serverUrl';
import { useAuthStore } from '@/store/authStore';
import { colors, spacing } from '@/theme/tokens';

const appIcon = require('../../../assets/icon.png') as number;
const ICON_SIZE = 88;

type FieldErrors = { server?: string; username?: string; password?: string; form?: string };

/** On web the server is the one serving the page, so there's no address to ask for (spec §1.2). */
const getWebServerUrl = () =>
  'web' === Platform.OS ? serverUrlFromOrigin(globalThis.location.origin) : null;

/**
 * Signs in to the Split Lite server at the address given (on web, the page's own), with an account
 * its admin made.
 */
const SignIn = () => {
  const { t } = useTranslation();
  const savedServerUrl = useAuthStore((state) => state.serverUrl);
  const saveSession = useAuthStore((state) => state.signIn);
  const [webServerUrl] = useState(getWebServerUrl);
  const [server, setServer] = useState(savedServerUrl ?? '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const usernameRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  const validate = () => {
    const serverUrl = webServerUrl ?? normalizeServerUrl(server);
    const name = toUsername(username);
    const found: FieldErrors = {
      ...(serverUrl ? {} : { server: t('auth.invalid_server') }),
      ...(name ? {} : { username: t('auth.invalid_username') }),
      ...(password ? {} : { password: t('auth.password_required') }),
    };
    setErrors(found);
    return serverUrl && name && password ? { serverUrl, name } : null;
  };

  const onSubmit = async () => {
    const valid = busy ? null : validate();
    if (!valid) {
      return;
    }

    setBusy(true);
    try {
      // Signing in flips the protected routes, which replaces this screen with the app.
      await saveSession(await signIn(valid.serverUrl, valid.name, password));
    } catch (error) {
      setErrors({
        form: error instanceof AuthApiError ? error.message : t('auth.sign_in_failed'),
      });
      setBusy(false);
    }
  };

  return (
    <Screen keyboard scroll edges={['top', 'bottom']}>
      <View style={styles.container}>
        <View style={styles.brand}>
          <Image source={appIcon} style={styles.icon} accessibilityIgnoresInvertColors />
          <Text variant="largeTitle" align="center" accessibilityRole="header">
            {t('common.app_name')}
          </Text>
          <Text variant="callout" color="secondaryLabel" align="center">
            {t('auth.tagline')}
          </Text>
        </View>

        <Form>
          <View style={styles.form}>
            {webServerUrl ? null : (
              <Input
                label={t('auth.server')}
                value={server}
                onChangeText={setServer}
                placeholder="https://split.example.com"
                keyboardType="url"
                textContentType="URL"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
                editable={!busy}
                error={errors.server}
                hint={t('auth.server_hint')}
                onSubmitEditing={() => usernameRef.current?.focus()}
              />
            )}
            <Input
              ref={usernameRef}
              id="username"
              label={t('auth.username')}
              value={username}
              onChangeText={setUsername}
              textContentType="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              editable={!busy}
              error={errors.username}
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
            <Input
              ref={passwordRef}
              id="password"
              label={t('auth.password')}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              textContentType="password"
              autoComplete="current-password"
              returnKeyType="go"
              editable={!busy}
              error={errors.password}
              onSubmitEditing={() => void onSubmit()}
            />
            {errors.form ? (
              <Text variant="footnote" color="destructive" align="center">
                {errors.form}
              </Text>
            ) : null}
            <Button
              size="large"
              fullWidth
              title={t('auth.sign_in')}
              loading={busy}
              disabled={busy}
              onPress={() => void onSubmit()}
            />
          </View>
        </Form>
      </View>
    </Screen>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: 'space-between',
    alignSelf: 'center',
    width: '100%',
    maxWidth: 400,
    gap: spacing[10],
    paddingTop: spacing[12],
    paddingBottom: spacing[4],
  },
  brand: {
    alignItems: 'center',
    gap: spacing[2],
    paddingTop: spacing[6],
  },
  icon: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    // The app icon's squircle
    borderRadius: ICON_SIZE * 0.2237,
    borderCurve: 'continuous',
    // Keeps the dark icon's edge visible on a black background
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.separator,
    marginBottom: spacing[3],
  },
  form: {
    gap: spacing[3],
  },
});

export default SignIn;
