// The small buzz under the scorer's thumb that says a tap was taken.
//
// Android's own haptic engine (`performHapticFeedback`, through expo-haptics),
// not the vibrator: it is the system's keyboard-tap feel, it follows the
// phone's touch-feedback setting, and it needs no VIBRATE permission. Fire and
// forget — a tap never waits on it, and a build without the native module (an
// older dev client) simply stays silent.
import { requireOptionalNativeModule } from 'expo';
import { AndroidHaptics, performAndroidHapticsAsync } from 'expo-haptics';

// Looked up once: a build without the module would otherwise build and throw
// an error on every tap only to say so.
const available = Boolean(requireOptionalNativeModule('ExpoHaptics'));

function play(type) {
  if (!available) return;
  // Nothing to tell the scorer if the phone cannot buzz: the screen has
  // already answered the tap.
  performAndroidHapticsAsync(type).catch(() => {});
}

export const haptics = Object.freeze({
  /** A chip, the bonus, the clock: the tap was taken. */
  tap: () => play(AndroidHaptics.Keyboard_Tap),
  /** A raid recorded, an undo done. */
  confirm: () => play(AndroidHaptics.Confirm),
  /** The engine refused the tap. */
  reject: () => play(AndroidHaptics.Reject),
});
