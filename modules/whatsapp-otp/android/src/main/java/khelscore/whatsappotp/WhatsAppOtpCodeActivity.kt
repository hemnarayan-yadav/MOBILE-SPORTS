package khelscore.whatsappotp

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * One-tap: the person tapped "Autofill" in WhatsApp. The code is kept and the
 * app brought back to the sign-in screen, which fills it in; this screen is
 * never seen.
 */
class WhatsAppOtpCodeActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    WhatsAppOtpCodes.receive(this, intent)
    packageManager.getLaunchIntentForPackage(packageName)?.let { launch ->
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
      startActivity(launch)
    }
    finish()
  }
}
