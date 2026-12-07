import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { isForeground } from '../lib/appLifecycle.js';

// Calls `onReturn` when the app comes back to the foreground after at least
// `awayMs` in the background. A quick trip out — to pick a photo, read a code
// in the SMS app, share a link — does not count: the screen the person left is
// still what they are working on.
export function useAppReturn(onReturn, awayMs) {
  const callback = useRef(onReturn);
  useEffect(() => {
    callback.current = onReturn;
  });

  useEffect(() => {
    let leftAt = null;
    const subscription = AppState.addEventListener('change', (state) => {
      if (!isForeground(state)) {
        if (leftAt === null) leftAt = Date.now();
        return;
      }
      const away = leftAt === null ? 0 : Date.now() - leftAt;
      leftAt = null;
      if (away >= awayMs) callback.current();
    });
    return () => subscription.remove();
  }, [awayMs]);
}
