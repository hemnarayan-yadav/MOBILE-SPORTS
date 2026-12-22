import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import MaintenanceGate from '../components/common/MaintenanceGate.jsx';
import NoticeHost from '../components/common/NoticeHost.jsx';
import OtaUpdater from '../components/common/OtaUpdater.jsx';
import UpdateGate from '../components/common/UpdateGate.jsx';
import { useAccountPrompts } from '../hooks/useAccountPrompts.js';
import { useAppVisits } from '../hooks/useAppVisits.js';
import { useAuthBootstrap } from '../hooks/useAuthBootstrap.js';
import { useBoardUsage } from '../hooks/useBoardUsage.js';
import { useInAppUpdate } from '../hooks/useInAppUpdate.js';
import { useLoginGate } from '../hooks/useLoginGate.js';
import { useNotificationSocket } from '../hooks/useNotificationSocket.js';
import { PUBLIC_RESTARTABLE } from '../hooks/useOtaUpdate.js';
import { usePendingSignIn } from '../hooks/usePendingSignIn.js';
import { useNotificationTaps, usePushRegistration } from '../hooks/usePush.js';
import i18n from '../i18n/index.js';
import { startAppLifecycle } from '../lib/appLifecycle.js';
import { startAnalytics } from '../lib/analytics.js';
import { initMonitoring } from '../lib/monitoring.js';
import { queryClient } from '../lib/queryClient.js';
import { useUiStore } from '../store/uiStore.js';
import { FONT_ASSETS } from '../theme/fonts.js';
import { useTheme } from '../theme/useTheme.js';

// A screen opened directly (a deep link to a match, say) still has the tabs
// beneath it, so Back leads into the app rather than out of it.
export const unstable_settings = { initialRouteName: '(tabs)' };

// Keep the splash screen up until the fonts are loaded and the saved language
// and theme are restored, so the first frame is already the right one.
SplashScreen.preventAutoHideAsync();
startAppLifecycle();
// Crash reporting, if this build was given a DSN; a no-op otherwise.
initMonitoring();
// Five events and nothing else, and nothing at all without a key
// (lib/analytics.js).
startAnalytics();

// The session is restored from the keystore in the background: the login gate
// waits for that before sending a signed-out visitor from a page that needs an
// account to /auth/login, so a restored session never flashes the login
// screen on its way through. The app's visits are counted once it is known
// whether somebody is signed in. Push
// hangs off the session: this device is registered while somebody is signed
// in, a tapped notification opens what it is about, and one that arrives while
// the app is open is shown as a notice. Permission is asked for on the home
// screen (components/home/PushAsk.jsx), not here.
function SessionBootstrap() {
  useAuthBootstrap();
  useLoginGate();
  usePendingSignIn();
  useInAppUpdate();
  useAccountPrompts();
  usePushRegistration();
  useNotificationTaps();
  useNotificationSocket();
  useBoardUsage();
  useAppVisits();
  return null;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const hasHydrated = useUiStore((s) => s.hasHydrated);
  const language = useUiStore((s) => s.language);
  const { scheme, colors } = useTheme();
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
    // Everything that measures the screen hangs off this provider: the bottom
    // tab bar, which has to sit above Android's gesture bar under edge-to-edge
    // rather than behind it, and the `SafeAreaView` every screen is wrapped in.
    // Without it the insets are missing and the tab bar is laid out underneath
    // the system navigation. `initialWindowMetrics` gives the first frame the
    // real insets, so nothing jumps while the app starts.
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <QueryClientProvider client={queryClient}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <SessionBootstrap />
        {/* The update floor comes first: an app too old to be trusted is sent
            to the store whether or not maintenance is on. */}
        <UpdateGate>
          <MaintenanceGate>
            <Stack
              screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
            />
          </MaintenanceGate>
        </UpdateGate>
        <NoticeHost />
        {/* Over everything, notices included, while an update downloads and
            the app restarts into it. */}
        <OtaUpdater restartable={PUBLIC_RESTARTABLE} />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
