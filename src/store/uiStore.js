// Adapted from frontend/src/store/uiStore.js: the same preferences and storage
// key, persisted in AsyncStorage instead of localStorage.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

// Explicit only (launch-readiness item #3): the toggle picks Light or Dark;
// "System" was dropped. Rehydration below migrates a saved 'system' choice to
// whatever the phone is showing right then, so nobody's preference vanishes.
export const THEMES = Object.freeze(['light', 'dark']);
export const UI_STORAGE_KEY = 'lk-ui';

function currentSystemScheme() {
  return Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
}

// Client-only UI preferences. Theme and language survive restarts. Restoring
// them is asynchronous, so the root layout keeps the splash screen up until
// `hasHydrated` is true and the first frame already uses the saved choice. A
// saved 'system' from an older build is migrated once on rehydrate.
export const useUiStore = create(
  persist(
    (set) => ({
      theme: currentSystemScheme(),
      language: null,
      // Whether this installation is done with the card that asks to allow
      // notifications (components/home/PushAsk.jsx): it was answered, said
      // "Not now" to twice, or the phone needed no asking. False on an app
      // updated from a build that asked at the first follow, so everybody is
      // asked once.
      pushAsked: false,
      // When that card was first put off with "Not now", so it asks once more
      // a week later (hooks/usePush.js `usePushAsk`).
      pushAskLaterAt: null,
      // When the home screen's "notifications are off" was last closed.
      pushReminderHiddenAt: null,
      hasHydrated: false,
      setTheme: (theme) => {
        if (THEMES.includes(theme)) set({ theme });
      },
      setLanguage: (language) => set({ language }),
      setPushAsked: () => set({ pushAsked: true }),
      putPushAskOff: (at) => set({ pushAskLaterAt: at }),
      hidePushReminder: (at) => set({ pushReminderHiddenAt: at }),
      // The app version somebody said “later” to. Kept so the same update is
      // not offered on every screen, and forgotten the moment a newer one is
      // published (utils/appVersion.js decides).
      updateSkipped: null,
      skipUpdate: (version) => set({ updateSkipped: version }),
    }),
    {
      name: UI_STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      // Version 1 (2026-12-13) asks every installation about notifications once
      // more. Up to 1.9.1 the app read Android 13's "never asked" as a refusal,
      // so it marked most phones asked without ever asking them
      // (lib/push/expoPush.js `permissionStatus`). The card's own rules still
      // decide: a phone that allows them or has refused for good sees nothing.
      version: 1,
      migrate: (persisted, version) =>
        version < 1 ? { ...persisted, pushAsked: false, pushAskLaterAt: null } : persisted,
      partialize: ({
        theme,
        language,
        pushAsked,
        pushAskLaterAt,
        pushReminderHiddenAt,
        updateSkipped,
      }) => ({
        theme,
        language,
        pushAsked,
        pushAskLaterAt,
        pushReminderHiddenAt,
        updateSkipped,
      }),
      onRehydrateStorage: () => (state) => {
        // A previous build persisted 'system'; keep the user's actual current
        // preference by pinning it to the resolved scheme at first restore.
        if (state && !THEMES.includes(state.theme)) {
          useUiStore.setState({ theme: currentSystemScheme() });
        }
        useUiStore.setState({ hasHydrated: true });
      },
    },
  ),
);
