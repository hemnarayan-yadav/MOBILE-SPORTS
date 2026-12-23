// Adapted from frontend/src/hooks/usePhoneVerification.js — the code flow only
// (plan decision D9). When the API uses a provider's widget flow (MSG91), phone
// verification is reported unavailable, exactly as on the website without its
// widget keys; a native widget adapter can be added later behind this hook.
import { useCallback } from 'react';
import { startWhatsAppHandshake } from '../../modules/whatsapp-otp/index.js';
import { otpApi } from '../api/otp.api.js';
import { forgetSignIn, rememberSignIn } from '../lib/pendingSignIn.js';
import { OTP_CHANNELS, OTP_FLOWS } from '../utils/constants.js';
import { formatPhone } from '../utils/countries.js';
import { useCodeDialog } from './useCodeDialog.js';
import { useOtpConfig } from './useOtpConfig.js';

// Every code on WhatsApp starts with telling WhatsApp it is coming, so that
// WhatsApp can hand it straight to the app (modules/whatsapp-otp; false where
// it cannot — then the code is typed as before). The sheet's Resend asks for a
// new code even when the last one reached the phone; "Send OTP" itself may hand
// that one back instead.
function sendPhoneCode(phone, { resend = false, whatsapp = false } = {}) {
  const autofill = whatsapp && startWhatsAppHandshake();
  return otpApi.send(phone, { resend, autofill });
}

// Provider-neutral phone verification for screens. `verify(phone)` sends a code
// to an E.164 number, opens the code sheet and resolves with the proof
// (`otpToken`) the API checks, or with null when the result no longer matters.
// It rejects with `{ code }` when the code cannot be sent. Screens render
// `dialog`.
//
// `remember` (the sign-in screen) keeps the code on its way through a closed
// app: `verify(phone, challenge)` then opens the box for a code already sent
// (lib/pendingSignIn.js).
export function usePhoneVerification({ remember = false } = {}) {
  const { config, isLoading } = useOtpConfig();
  const isAvailable = Boolean(config?.available) && config.flow === OTP_FLOWS.CODE;

  const whatsapp = config?.channel === OTP_CHANNELS.WHATSAPP;
  const sendCode = useCallback((phone) => sendPhoneCode(phone, { whatsapp }), [whatsapp]);
  const resendCode = useCallback(
    (phone) => sendPhoneCode(phone, { resend: true, whatsapp }),
    [whatsapp],
  );

  const { ask, dialog } = useCodeDialog({
    sendCode,
    resendCode,
    verifyCode: otpApi.verify,
    onChallenge: remember ? rememberSignIn : undefined,
    onSettle: remember ? forgetSignIn : undefined,
    format: formatPhone,
    channel: config?.channel,
  });

  return {
    isAvailable,
    isChecking: isLoading,
    channel: config?.channel ?? null,
    verify: ask,
    dialog,
  };
}
