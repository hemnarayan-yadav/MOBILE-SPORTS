import { useEffect } from 'react';
import { AppState } from 'react-native';
import { usageApi } from '../api/usage.api.js';
import { reportAppVisit } from '../lib/appVisits.js';
import { AUTH_STATUS, useAuthStore } from '../store/authStore.js';

/**
 * Tells the server the app was opened (lib/appVisits.js): once the session is
 * known, each time the app comes to the front, and when somebody signs in or
 * out. Most of those are not news and send nothing.
 */
export function useAppVisits() {
  const status = useAuthStore((s) => s.status);

  useEffect(() => {
    if (status === AUTH_STATUS.UNKNOWN) return undefined;
    const signedIn = status === AUTH_STATUS.AUTHENTICATED;
    // Not worth a word to anybody when it fails: it is tried at the next opening.
    const report = () => reportAppVisit({ signedIn, send: usageApi.appVisit }).catch(() => {});
    report();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') report();
    });
    return () => subscription.remove();
  }, [status]);
}
