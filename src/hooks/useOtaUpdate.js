import { useSegments } from 'expo-router';
import * as Updates from 'expo-updates';
import { useEffect, useRef, useState } from 'react';
import { useTheme } from '../theme/useTheme.js';
import { useAppReturn } from './useAppReturn.js';

// Over-the-air updates (EAS Update), applied as soon as they reach the phone
// (owner, 2026-12-07: "user ka App update ho jana chahiye, forcefully karo" —
// people in the villages never update, and kept seeing an old app).
//
// Everything written in JavaScript — screens, scoring rules, translations,
// styles, images — ships without the Play Store: `eas update` publishes it and
// the app takes it by itself. Only a change to the native project still needs
// a store release, and that is what hooks/useInAppUpdate.js is for.
//
// An update is looked for at every launch, by expo-updates itself
// (`checkAutomatically` is ON_LOAD), and when the app comes back after
// UPDATE_AWAY_MS in the background: Android keeps an app alive for days, so a
// phone may go a long time without launching it afresh. Once one is found the
// app is covered ("Updating…") while it downloads — for COVER_LIMIT_MS at
// most, so a slow connection never locks anybody out — and the moment it is on
// the phone the app restarts into it. Before this, a downloaded update waited
// for the next cold start, which on many phones never came.
//
// Never on a screen where somebody is in the middle of something a restart
// would throw away: signing in with a code on its way, the offline scoreboard,
// a form — and, in KhelScore Control, a match being set up or scored (CLAUDE.md,
// product constraint 5). Each app lists the screens where a restart loses
// nothing (PUBLIC_RESTARTABLE, CONTROL_RESTARTABLE); anywhere else a waiting
// update holds until the person is back on one of those. New screens are not
// on the lists, so they are safe until somebody decides otherwise.
//
// `Updates.isEnabled` is false wherever updates are not configured — every
// development build, and the tests — and then nothing is looked for or applied.

export const UPDATE_AWAY_MS = 15 * 60_000;
const COVER_LIMIT_MS = 30_000;

// Routes as the app's file tree names them, without groups (see `routeOf`).
// The public app: reading scores, lists and profiles.
export const PUBLIC_RESTARTABLE = new Set([
  '',
  'matches',
  'tournaments',
  'rankings',
  'more',
  'match/[id]',
  'team/[id]',
  'player/[id]',
  'tournament/[id]',
  'news',
  'news/[slug]',
  'notices',
  'notice/[id]',
  'players',
  'teams',
  'ranked-matches',
  'dashboard/following',
  'dashboard/notifications',
  '+not-found',
]);

// KhelScore Control: its home and a tournament's page. Never the console, the
// match setup, the sign-in or a form.
export const CONTROL_RESTARTABLE = new Set(['', 'tournament/[id]', '+not-found']);

// The route of the screen on top, from expo-router's segments: '' for the home
// tab, 'match/[id]', 'notice/new'.
export const routeOf = (segments) =>
  segments.filter((segment) => !segment.startsWith('(')).join('/');

async function lookForUpdate() {
  if (!Updates.isEnabled) return;
  try {
    const result = await Updates.checkForUpdateAsync();
    if (result.isAvailable) await Updates.fetchUpdateAsync();
  } catch {
    // Offline, or the update server is unreachable: the next launch or return
    // tries again. Not an error anybody needs to see.
  }
}

/** Whether the app is to be covered: an update downloading, or the restart. */
export function useOtaUpdate(restartable) {
  const { colors } = useTheme();
  const { isDownloading, isUpdatePending, availableUpdate } = Updates.useUpdates();
  const safe = restartable.has(routeOf(useSegments()));
  // The download whose time under the cover has run out. `undefined` until one
  // has, since a roll-back to the build's own code has no update id (null).
  const [coverSpentFor, setCoverSpentFor] = useState(undefined);
  const [restartFailed, setRestartFailed] = useState(false);
  const restarted = useRef(false);
  const downloading = availableUpdate?.updateId ?? null;

  useAppReturn(lookForUpdate, UPDATE_AWAY_MS);

  useEffect(() => {
    if (!isDownloading) return undefined;
    const timer = setTimeout(() => setCoverSpentFor(downloading), COVER_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [isDownloading, downloading]);

  const restart = isUpdatePending && safe && !restartFailed;
  useEffect(() => {
    if (!restart || restarted.current) return;
    restarted.current = true;
    Updates.reloadAsync({
      reloadScreenOptions: {
        backgroundColor: colors.bg,
        spinner: { color: colors.brand },
        fade: true,
      },
    }).catch(() => {
      // Only a broken install gets here; the update applies at the next start.
      setRestartFailed(true);
    });
  }, [restart, colors.bg, colors.brand]);

  return restart || (isDownloading && safe && coverSpentFor !== downloading);
}
