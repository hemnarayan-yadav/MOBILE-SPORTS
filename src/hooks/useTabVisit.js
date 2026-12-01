import { useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

const focusedKey = (navigation) => {
  const state = navigation.getState();
  return state?.routes?.[state.index]?.key;
};

/**
 * A number that goes up each time this bottom tab is left for another one. Give
 * it to the screen as its `key`, and the screen starts over — no filter, no
 * search, the first tab — the next time it is opened.
 *
 * Tab screens stay mounted, so without it they come back exactly as they were
 * left. Opening a match or a team on top of the tab is not leaving it: Back
 * returns to the same list with the same filters.
 */
export function useTabVisit() {
  const navigation = useNavigation();
  const [visit, setVisit] = useState(0);
  const own = useRef(null);

  useEffect(() => {
    // A tab screen first mounts when it is opened, so the focused route is it.
    own.current = focusedKey(navigation);
    return navigation.addListener('blur', () => {
      // The tabs still point here when something was opened over them.
      if (focusedKey(navigation) !== own.current) setVisit((current) => current + 1);
    });
  }, [navigation]);

  return visit;
}
