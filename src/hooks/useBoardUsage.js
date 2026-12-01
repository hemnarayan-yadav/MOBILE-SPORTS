// Adapted from frontend/src/hooks/useBoardUsage.js: the notes are in
// AsyncStorage, and coming back to the app is what stands in for coming online.
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { usageApi } from '../api/usage.api.js';
import { updateNotes } from '../lib/boardUsageNotes.js';
import { useAuthStore } from '../store/authStore.js';
import { closeAbandoned, sendable, toPayload, withoutSent } from '../utils/boardUsage.js';

const CLIENT = 'mobile';

async function sendBoardUsage(userId) {
  const notes = await updateNotes((current) => closeAbandoned(current, Date.now()));
  const sessions = sendable(notes, userId);
  if (sessions.length === 0) return;
  await usageApi.boardSessions({ client: CLIENT, sessions: toPayload(sessions) });
  await updateNotes((current) => withoutSent(current, sessions.map(({ id }) => id)));
}

export function useBoardUsage() {
  const userId = useAuthStore((state) => (state.accessToken ? (state.user?.id ?? null) : null));

  useEffect(() => {
    if (!userId) return undefined;
    // Not worth a word to anybody when it fails: the notes stay for next time.
    const send = () => sendBoardUsage(userId).catch(() => {});
    send();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') send();
    });
    return () => subscription.remove();
  }, [userId]);
}
