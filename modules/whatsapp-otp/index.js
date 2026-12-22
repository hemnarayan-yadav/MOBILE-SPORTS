// WhatsApp zero-tap / one-tap sign-in codes (android/…/WhatsAppOtpModule.kt).
//
// Null-safe on purpose: the module exists only in the Android build of the
// public app. iOS, KhelScore Control (which leaves it out — app.config.js) and
// tests see `available: false`, and sign-in carries on with a typed code.
import { requireOptionalNativeModule } from 'expo';

const native = requireOptionalNativeModule('WhatsAppOtp');

function attempt(run, fallback) {
  try {
    return run();
  } catch {
    return fallback;
  }
}

/**
 * Tells WhatsApp a sign-in code is about to be sent, just before it is asked
 * for. True when WhatsApp can hand that code straight to this app.
 */
export function startWhatsAppHandshake() {
  return native ? attempt(() => native.startHandshake() === true, false) : false;
}

/** The code WhatsApp handed over, once; null when there is none. */
export function takeWhatsAppCode() {
  return native ? attempt(() => native.takeCode() ?? null, null) : null;
}

/** Calls `listener` whenever a code arrives; returns the unsubscribe. */
export function onWhatsAppCode(listener) {
  if (!native) return () => {};
  const subscription = native.addListener('onCode', listener);
  return () => subscription.remove();
}
