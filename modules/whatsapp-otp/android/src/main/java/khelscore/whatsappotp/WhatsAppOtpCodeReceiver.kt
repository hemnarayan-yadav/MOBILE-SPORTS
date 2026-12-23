package khelscore.whatsappotp

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Zero-tap: WhatsApp hands the code over without the person doing anything. */
class WhatsAppOtpCodeReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    WhatsAppOtpCodes.receive(context, intent)
  }
}
