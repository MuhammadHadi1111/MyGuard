package com.myguard.app

import android.content.Context
import android.content.SharedPreferences

/** Small local store. The device key is encrypted before it is saved. */
object Prefs {
    private const val FILE = "myguard"

    private fun sp(ctx: Context): SharedPreferences =
        ctx.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun serverUrl(ctx: Context): String = sp(ctx).getString("server_url", "") ?: ""

    fun setServerUrl(ctx: Context, url: String) {
        sp(ctx).edit().putString("server_url", url).apply()
    }

    fun deviceKey(ctx: Context): String? =
        SecureStore.decrypt(sp(ctx).getString("device_key", null))

    /** Returns false when the key could not be encrypted. */
    fun setDeviceKey(ctx: Context, key: String): Boolean {
        val enc = SecureStore.encrypt(key) ?: return false
        sp(ctx).edit().putString("device_key", enc).apply()
        return true
    }

    fun setupDone(ctx: Context): Boolean =
        serverUrl(ctx).isNotEmpty() && !deviceKey(ctx).isNullOrEmpty()

    fun lastScanAt(ctx: Context): Long = sp(ctx).getLong("last_scan_at", 0L)

    fun setLastScanAt(ctx: Context, at: Long) {
        sp(ctx).edit().putLong("last_scan_at", at).apply()
    }

    fun lastCheckAt(ctx: Context): Long = sp(ctx).getLong("last_check_at", 0L)

    fun setLastCheckAt(ctx: Context, at: Long) {
        sp(ctx).edit().putLong("last_check_at", at).apply()
    }

    fun nextScanAt(ctx: Context): Long = sp(ctx).getLong("next_scan_at", 0L)

    fun setNextScanAt(ctx: Context, at: Long) {
        sp(ctx).edit().putLong("next_scan_at", at).apply()
    }

    fun lastFingerprint(ctx: Context): String = sp(ctx).getString("last_fingerprint", "") ?: ""

    fun setLastFingerprint(ctx: Context, value: String) {
        sp(ctx).edit().putString("last_fingerprint", value).apply()
    }

    /** Counts scheduled scans since setup. Every 6th one is a full scan. */
    fun bumpScanCounter(ctx: Context): Int {
        val next = (sp(ctx).getInt("scan_counter", 0) + 1) and 0x7fffffff
        sp(ctx).edit().putInt("scan_counter", next).apply()
        return next
    }

    fun verdictChecks(ctx: Context): Int = sp(ctx).getInt("verdict_checks", 0)

    fun setVerdictChecks(ctx: Context, n: Int) {
        sp(ctx).edit().putInt("verdict_checks", n).apply()
    }

    /** JSON object: package name -> reason text that was already notified. */
    fun lastNotified(ctx: Context): String = sp(ctx).getString("last_notified", "{}") ?: "{}"

    fun setLastNotified(ctx: Context, json: String) {
        sp(ctx).edit().putString("last_notified", json).apply()
    }

    /** JSON object: package name -> {stamp, sha}. Avoids re-hashing unchanged APKs. */
    fun hashCache(ctx: Context): String = sp(ctx).getString("hash_cache", "{}") ?: "{}"

    fun setHashCache(ctx: Context, json: String) {
        sp(ctx).edit().putString("hash_cache", json).apply()
    }
}
