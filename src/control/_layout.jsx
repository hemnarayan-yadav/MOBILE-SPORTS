// KhelScore Control — the organisers' app (KHELSCORE_APP=control, app.config.js).
// This directory is its whole route tree: expo-router bundles only the screens
// under it, so none of the public app's screens or start-up work (push, the
// sign-in prompts, store-update checks) is part of this app. Over-the-air
// updates are (owner, 2026-12-07), and never restart it while a match is being
// set up or scored (hooks/useOtaUpdate.js). Everything below the routes — API
// client, socket, i18n, theme, the shared components — is the same src/ the
// public app uses.
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import OtaUpdater from '../components/common/OtaUpdater.jsx';
import NotOrganiser from '../components/control/auth/NotOrganiser.jsx';
import { useAuthBootstrap } from '../hooks/useAuthBootstrap.js';
import { isOrganiser, useControlGate } from '../hooks/useControlGate.js';
import { CONTROL_RESTARTABLE } from '../hooks/useOtaUpdate.js';
import i18n from '../i18n/index.js';
import { startAppLifecycle } from '../lib/appLifecycle.js';
import { liveStorageDriver } from '../lib/liveStorageDriver.js';
import { queryClient } from '../lib/queryClient.js';
import { AUTH_STATUS, useAuthStore } from '../store/authStore.js';
import { useUiStore } from '../store/uiStore.js';
import { FONT_ASSETS } from '../theme/fonts.js';
import { useTheme } from '../theme/useTheme.js';

// Keep the splash screen up until the fonts are loaded and the saved language
// and theme are restored, so the first frame is already the right one.
SplashScreen.preventAutoHideAsync();
startAppLifecycle();
// The scorer's saved queues are read into memory now, while the app starts, so
// a console never opens on a session still waiting for the phone's storage.
liveStorageDriver.ready();

// The session is restored from the keystore in the background, and the app is
// signed in from its first screen (hooks/useControlGate.js).
function SessionBootstrap() {
  useAuthBootstrap();
  useControlGate();
  return null;
}

export default function ControlLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const hasHydrated = useUiStore((s) => s.hasHydrated);
  const language = useUiStore((s) => s.language);
  const { scheme, colors } = useTheme();
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  // Signed in, but not somebody who runs competitions: nothing here is theirs.
  const refused = status === AUTH_STATUS.AUTHENTICATED && !isOrganiser(user);
  // A font that fails to load falls back to the system font rather than
  // leaving the app on its splash screen.
  const ready = (fontsLoaded || Boolean(fontError)) && hasHydrated;

  useEffect(() => {
    if (hasHydrated && language && language !== i18n.language) i18n.changeLanguage(language);
  }, [hasHydrated, language]);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg);
  }, [colors.bg]);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <QueryClientProvider client={queryClient}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <SessionBootstrap />
        {refused ? (
          <NotOrganiser />
        ) : (
          <Stack
            screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
          >
            {/* The console appears at once: no slide to wait through. */}
            <Stack.Screen name="match/[id]/index" options={{ animation: 'none' }} />
          </Stack>
        )}
        <OtaUpdater restartable={CONTROL_RESTARTABLE} />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
