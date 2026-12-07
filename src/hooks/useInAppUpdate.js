import { useEffect } from 'react';
import { Platform } from 'react-native';
import { loadPlayUpdates } from '../lib/playUpdates.js';
import { useAppReturn } from './useAppReturn.js';
import { UPDATE_AWAY_MS } from './useOtaUpdate.js';

// Google Play's own update flow, for the releases OTA cannot carry (a new
// native module, a permission, an SDK bump — see hooks/useOtaUpdate.js for
// everything else, which never reaches this hook at all).
//
// Always IMMEDIATE (owner, 2026-12-07: "forcefully karo"): Play takes over the
// screen, downloads and installs, and the app comes back on the new build.
// FLEXIBLE — a small dialog and a download in the background — was the gentle
// way, and too easy to wave off. Play still lets somebody back out of the
// IMMEDIATE screen; they are asked again at the next launch and whenever the
// app returns after UPDATE_AWAY_MS, and the hard stop for an old build is the
// floor in Settings ("Oldest version still allowed"), shown by UpdateGate.jsx.
//
// Google has no silent store update to offer: an install always needs the
// person to accept it once. That is why most releases go out as OTA updates,
// and this path is kept for the ones that cannot.
//
// None of it reaches a build that did not come from Play (a sideloaded APK, a
// development client): `checkNeedsUpdate` throws there and nothing is shown.
async function offerStoreUpdate() {
  if (Platform.OS !== 'android') return;
  try {
    const { default: SpInAppUpdates, IAUUpdateKind } = await loadPlayUpdates();
    const updates = new SpInAppUpdates(false);
    const result = await updates.checkNeedsUpdate();
    if (result.shouldUpdate) await updates.startUpdate({ updateType: IAUUpdateKind.IMMEDIATE });
  } catch {
    // Play Store unreachable, sideloaded build, or dev build — silent.
  }
}

export function useInAppUpdate() {
  useEffect(() => {
    offerStoreUpdate();
  }, []);
  useAppReturn(offerStoreUpdate, UPDATE_AWAY_MS);
}
