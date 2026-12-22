// A sign-in code that was on its way when the app closed.
//
// The 2026-12-22 production report: people read the code in WhatsApp, came
// back, and found the code box gone — Android had closed the app while they
// were away — so they asked again, and again. The number and the code it was
// sent for are kept on this phone until the box settles (signed in, or closed
// on purpose), so a relaunch within a few minutes opens the same box for the
// code they already have. Nothing else is kept, and none of it outlives the
// code itself.
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'khelscore.pendingSignIn';
// How long a closed app still comes back to its code box. A code itself lives
// ten minutes on the server.
export const PENDING_SIGN_IN_MS = 10 * 60_000;

function parse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Keeps the number and the code it was sent for. Never throws. */
export async function rememberSignIn(phone, challenge, now = Date.now()) {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify({ phone, challenge, savedAt: now }));
  } catch {
    // Without storage the box simply is not restored; signing in still works.
  }
}

/** Drops what rememberSignIn kept. Never throws. */
export async function forgetSignIn() {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    // Nothing to do: a stale entry is refused by pendingSignIn anyway.
  }
}

/**
 * The sign-in still waiting for its code — `{ phone, challenge }` — or null
 * when there is none, it is too old, or its code has expired.
 */
export async function pendingSignIn(now = Date.now()) {
  let saved;
  try {
    saved = parse(await AsyncStorage.getItem(KEY));
  } catch {
    return null;
  }
  if (!saved) return null;
  const expiresAt = Date.parse(saved.challenge?.expiresAt);
  const live =
    typeof saved.phone === 'string' &&
    typeof saved.challenge?.challengeId === 'string' &&
    now - saved.savedAt < PENDING_SIGN_IN_MS &&
    (Number.isNaN(expiresAt) || expiresAt > now);
  if (!live) {
    await forgetSignIn();
    return null;
  }
  return { phone: saved.phone, challenge: saved.challenge };
}
