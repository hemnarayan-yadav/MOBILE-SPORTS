package khelscore.whatsappotp

import android.content.Context
import com.whatsapp.otp.android.sdk.WhatsAppOtpHandler
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// WhatsApp sign-in codes for the app (modules/whatsapp-otp/index.js):
//   isAvailable()    — WhatsApp (or WhatsApp Business) is here and can hand
//                      codes over
//   startHandshake() — tells WhatsApp a code is about to be sent; call it just
//                      before asking the server for one. false when WhatsApp
//                      cannot take it.
//   takeCode()       — the code WhatsApp handed over, once, or null
//   "onCode"         — a code has just arrived; read it with takeCode()
class WhatsAppOtpModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  private val handler by lazy { WhatsAppOtpHandler() }

  override fun definition() = ModuleDefinition {
    Name("WhatsAppOtp")
    Events(CODE_EVENT)

    OnCreate { active = this@WhatsAppOtpModule }
    OnDestroy { if (active === this@WhatsAppOtpModule) active = null }

    Function("isAvailable") { supported() }

    Function("startHandshake") {
      if (supported()) {
        val id = handler.sendOtpIntentToWhatsApp(context)
        WhatsAppOtpStore.addHandshake(context, id.toString())
        true
      } else {
        false
      }
    }

    Function("takeCode") { WhatsAppOtpStore.takeCode(context) }
  }

  private fun supported(): Boolean =
    runCatching { handler.isWhatsAppOtpHandshakeSupported(context) }.getOrDefault(false)

  companion object {
    private const val CODE_EVENT = "onCode"

    @Volatile private var active: WhatsAppOtpModule? = null

    internal fun codeArrived() {
      active?.sendEvent(CODE_EVENT, emptyMap<String, Any?>())
    }
  }
}
