import { Stack } from 'expo-router';
import React from 'react';

import { stackScreenOptions } from '@/theme/navigation';

const AuthLayout = () => (
  <Stack screenOptions={{ ...stackScreenOptions, headerShown: false }}>
    <Stack.Screen name="sign-in" />
  </Stack>
);

export default AuthLayout;
