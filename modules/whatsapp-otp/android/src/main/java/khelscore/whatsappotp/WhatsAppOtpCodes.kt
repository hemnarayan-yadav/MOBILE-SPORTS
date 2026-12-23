package khelscore.whatsappotp

import android.content.Context
import android.content.Intent
import com.whatsapp.otp.android.sdk.WhatsAppOtpIncomingIntentHandler

// A code WhatsApp sent this app, from either door (the zero-tap receiver or the
// one-tap activity). It is taken only when it answers a handshake this phone
// made in the last ten minutes — anything else that reaches the exported
// components is ignored — and is then kept for the sign-in screen, which is
// told it is here.
internal object WhatsAppOtpCodes {
  private val incoming = WhatsAppOtpIncomingIntentHandler()

  fun receive(context: Context, intent: Intent?): Boolean {
    if (intent == null) return false
    val handshakeId = incoming.getHandshakeIdFromWhatsAppIntent(intent) ?: return false
    if (!WhatsAppOtpStore.isLiveHandshake(context, handshakeId)) return false
    val code =
      try {
        incoming.getOtpCodeFromWhatsAppIntent(intent, handshakeId)
      } catch (_: Exception) {
        null
      } ?: return false
    if (!WhatsAppOtpStore.putCode(context, code)) return false
    WhatsAppOtpModule.codeArrived()
    return true
  }
}
