package com.myguard.app

import android.content.Context
import java.security.MessageDigest
import java.security.SecureRandom

/**
 * App lock: a local PIN or the linked account password.
 * The PIN is stored as a salted hash inside the Keystore-encrypted store.
 * The account password is checked on the server; it is never stored.
 * Auto lock: after AUTO_LOCK_MS in the background the app asks again.
 */
object AppLock {
    const val AUTO_LOCK_MS = 3 * 60 * 1000L

    @Volatile
    var unlocked: Boolean = false

    fun hasLock(ctx: Context): Boolean = Prefs.hasPin(ctx) || Prefs.accountUsername(ctx).isNotEmpty()

    fun lock() {
        unlocked = false
    }

    private fun hex(bytes: ByteArray): String {
        val sb = StringBuilder(bytes.size * 2)
        for (b in bytes) sb.append(String.format("%02x", b))
        return sb.toString()
    }

    private fun hashPin(pin: String, salt: String): String {
        val md = MessageDigest.getInstance("SHA-256")
        var data = (salt + ":" + pin).toByteArray(Charsets.UTF_8)
        for (i in 0 until 20_000) {
            md.reset()
            md.update(data)
            md.update(salt.toByteArray(Charsets.UTF_8))
            data = md.digest()
        }
        return hex(data)
    }

    private fun newSalt(): String {
        val b = ByteArray(16)
        SecureRandom().nextBytes(b)
        return hex(b)
    }

    /** Returns false when the hash could not be saved in encrypted storage. */
    fun setPin(ctx: Context, pin: String): Boolean {
        val salt = newSalt()
        val data = salt + ":" + hashPin(pin, salt)
        if (!Prefs.setPinData(ctx, data)) return false
        unlocked = true
        return true
    }

    fun removePin(ctx: Context) {
        Prefs.clearPin(ctx)
    }

    fun verifyPin(ctx: Context, pin: String): Boolean {
        val stored = Prefs.pinData(ctx) ?: return false
        val parts = stored.split(":")
        if (parts.size != 2) return false
        val candidate = hashPin(pin, parts[0])
        return candidate == parts[1]
    }

    fun validPinFormat(pin: String): Boolean = pin.length in 4..12 && pin.all { it.isDigit() }

    /** Call when the app goes to the background. */
    fun onBackground(ctx: Context) {
        Prefs.setBgAt(ctx, System.currentTimeMillis())
    }

    /** Call when the app comes back. Locks itself after a few minutes away. */
    fun onForeground(ctx: Context) {
        if (!unlocked) return
        val at = Prefs.bgAt(ctx)
        if (at > 0 && System.currentTimeMillis() - at > AUTO_LOCK_MS) unlocked = false
    }
}
