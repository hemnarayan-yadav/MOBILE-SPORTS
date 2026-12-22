package khelscore.whatsappotp

import android.content.Context

// What this phone keeps between asking WhatsApp for a code and the code
// arriving: the handshake ids WhatsApp will answer with, and the code itself
// once it is here. Kept on disk because Android may close the app while the
// person is in WhatsApp — the code is then picked up when the app opens again.
// Nothing outlives a sign-in code's ten minutes.
internal object WhatsAppOtpStore {
  private const val PREFS = "khelscore.whatsappOtp"
  private const val KEY_HANDSHAKES = "handshakes"
  private const val KEY_CODE = "code"
  private const val KEY_CODE_AT = "codeAt"
  const val LIFETIME_MS = 10 * 60_000L
  // A few at most: each "Send OTP" or "Send a new code" makes one.
  private const val MAX_HANDSHAKES = 5
  private val CODE_PATTERN = Regex("^\\d{4,8}$")

  private fun prefs(context: Context) =
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  // Stored as "id@time" entries separated by commas, newest last.
  private fun handshakes(context: Context, now: Long): List<Pair<String, Long>> =
    (prefs(context).getString(KEY_HANDSHAKES, "") ?: "")
      .split(',')
      .mapNotNull { entry ->
        val parts = entry.split('@')
        val at = parts.getOrNull(1)?.toLongOrNull()
        if (parts.size == 2 && at != null && now - at < LIFETIME_MS) parts[0] to at else null
      }

  @Synchronized
  fun addHandshake(context: Context, id: String, now: Long = System.currentTimeMillis()) {
    val kept = (handshakes(context, now) + (id to now)).takeLast(MAX_HANDSHAKES)
    prefs(context).edit()
      .putString(KEY_HANDSHAKES, kept.joinToString(",") { "${it.first}@${it.second}" })
      .apply()
  }

  @Synchronized
  fun isLiveHandshake(context: Context, id: String, now: Long = System.currentTimeMillis()) =
    handshakes(context, now).any { it.first == id }

  @Synchronized
  fun putCode(context: Context, code: String, now: Long = System.currentTimeMillis()): Boolean {
    if (!CODE_PATTERN.matches(code)) return false
    prefs(context).edit().putString(KEY_CODE, code).putLong(KEY_CODE_AT, now).apply()
    return true
  }

  /** The code WhatsApp handed over, once: it is forgotten as it is taken. */
  @Synchronized
  fun takeCode(context: Context, now: Long = System.currentTimeMillis()): String? {
    val store = prefs(context)
    val code = store.getString(KEY_CODE, null)
    val at = store.getLong(KEY_CODE_AT, 0L)
    store.edit().remove(KEY_CODE).remove(KEY_CODE_AT).apply()
    return if (code != null && now - at < LIFETIME_MS) code else null
  }
}
