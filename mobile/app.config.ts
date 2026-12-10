import { type ConfigContext, type ExpoConfig } from 'expo/config';

const ICON_BACKGROUND = '#0d9488';

// Push notifications need an EAS project: `eas init` prints its id. Without it the app works, it
// just can't receive notifications.
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Split Lite',
  slug: 'split-lite',
  scheme: 'splitlite',
  version: process.env.APP_VERSION || '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  // Follows the system appearance; colors come from semantic tokens (src/theme/tokens.ts).
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: 'dev.nathanredblur.splitlite',
    supportsTablet: true,
    // Only standard HTTPS, which is exempt from export compliance paperwork.
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
  },
  android: {
    package: 'dev.nathanredblur.splitlite',
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? undefined,
    adaptiveIcon: {
      foregroundImage: './assets/icon.png',
      backgroundColor: ICON_BACKGROUND,
    },
  },
  plugins: [
    'expo-router',
    'expo-status-bar',
    // No biometrics, so no Face ID usage text.
    ['expo-secure-store', { faceIDPermission: false }],
    'expo-localization',
    'expo-font',
    'expo-image',
    [
      'expo-notifications',
      { icon: './assets/notification-icon.png', color: '#0d9488', defaultChannel: 'default' },
    ],
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        imageWidth: 160,
        backgroundColor: '#ffffff',
        dark: { backgroundColor: '#000000' },
      },
    ],
  ],
  extra: {
    ...config.extra,
    ...(EAS_PROJECT_ID ? { eas: { ...config.extra?.eas, projectId: EAS_PROJECT_ID } } : {}),
  },
  // The server serves the web app as a single-page app: one index.html for every route.
  web: { output: 'single', favicon: './assets/icon.png' },
  experiments: {
    typedRoutes: true,
  },
});
