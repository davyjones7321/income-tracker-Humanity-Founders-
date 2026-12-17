import { DefaultTheme, Stack, ThemeProvider, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AmbientBackdrop } from '@/components/ui';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { colors } from '@/theme/tokens';

const AUTH_PATHS = new Set(['/splash', '/login', '/signup']);
const APP_PATHS = new Set(['/home', '/money', '/nemo', '/goals', '/settings', '/notifications']);

/**
 * The route tree intentionally keeps `(onboarding)/index` as "/" (the product's entry
 * screen after sign-in) and gives the tab dashboard the `/home` path. React Navigation
 * cannot host two `/` routes, and onboarding must win the initial load.
 */
function RootNavigator() {
  const { status, user } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (status === 'loading') return;

    const inAuth = AUTH_PATHS.has(pathname);
    const inOnboarding = pathname === '/';
    const inApp = APP_PATHS.has(pathname);

    if (status === 'signedOut') {
      if (!inAuth) router.replace('/splash');
      return;
    }

    if (user?.onboardingCompleted) {
      if (!inApp) router.replace('/home');
      return;
    }

    if (!inOnboarding) router.replace('/');
  }, [status, user?.onboardingCompleted, pathname, router]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.paper, overflow: 'hidden' }}>
      <AmbientBackdrop />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: 'transparent' },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(onboarding)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="settings"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="notifications"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
      </Stack>
      <StatusBar style="dark" />
    </View>
  );
}

const TRANSPARENT_THEME = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: 'transparent',
    card: 'transparent',
  },
};

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider value={TRANSPARENT_THEME}>
        <AuthProvider>
          <RootNavigator />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
