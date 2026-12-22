// Adapted from frontend/src/api/otp.api.js: `send` also says when WhatsApp can
// hand the code straight to the app (`autofill`, modules/whatsapp-otp).
import { apiClient, unwrap } from './client.js';

// Phone verification. `config` says whether OTP is available and which flow the
// app must use; `send` and `verify` drive the code flow (a code the user types
// back), which ends in the `otpToken` the auth and account endpoints accept.
// `send` may hand back a code the phone already received (`alreadySent`);
// `resend` — the code box's Resend — always asks for a new one. `autofill`: the
// app has told WhatsApp a code is coming, so the server sends it in the form
// WhatsApp hands over (zero-tap).
export const otpApi = {
  config: () => apiClient.get('/otp/config').then(unwrap),
  send: (phone, { resend = false, autofill = false } = {}) =>
    apiClient
      .post('/otp/send', { phone, ...(resend && { resend }), ...(autofill && { autofill }) })
      .then(unwrap),
  verify: ({ challengeId, code }) =>
    apiClient.post('/otp/verify', { challengeId, code }).then(unwrap),
};
