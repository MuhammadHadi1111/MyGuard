package com.myguard.app

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/** Small local store. Secrets (device key, PIN hash) are encrypted before they are saved. */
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

    /** Username of the account linked to this device, or empty (PIN only). */
    fun accountUsername(ctx: Context): String = sp(ctx).getString("account_username", "") ?: ""

    fun setAccountUsername(ctx: Context, name: String) {
        sp(ctx).edit().putString("account_username", name).apply()
    }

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

    // --- Last server result (for the dashboard and for offline use) ---

    fun cachedState(ctx: Context): String = sp(ctx).getString("state_cache", "") ?: ""

    fun cachedAt(ctx: Context): Long = sp(ctx).getLong("state_cache_at", 0L)

    fun setCachedState(ctx: Context, json: String, at: Long) {
        sp(ctx).edit().putString("state_cache", json).putLong("state_cache_at", at).apply()
    }

    fun lastChanges(ctx: Context): String = sp(ctx).getString("last_changes", "[]") ?: "[]"

    fun setLastChanges(ctx: Context, json: String) {
        sp(ctx).edit().putString("last_changes", json).apply()
    }

    // --- Hidden apps (chosen by the user in Settings > Hidden apps) ---

    fun hiddenPackages(ctx: Context): Set<String> =
        sp(ctx).getStringSet("hidden_pkgs", emptySet())?.toSet() ?: emptySet()

    fun setHiddenPackages(ctx: Context, set: Set<String>) {
        sp(ctx).edit().putStringSet("hidden_pkgs", set).apply()
    }

    // --- Offline queue: scans that wait to be sent ---

    fun pending(ctx: Context): MutableList<String> {
        val out = ArrayList<String>()
        try {
            val arr = JSONArray(sp(ctx).getString("pending_scans", "[]"))
            for (i in 0 until arr.length()) out.add(arr.optString(i, ""))
        } catch (t: Throwable) {
        }
        out.removeAll { it.isEmpty() }
        return out
    }

    private fun savePending(ctx: Context, list: List<String>) {
        val arr = JSONArray()
        for (s in list) arr.put(s)
        sp(ctx).edit().putString("pending_scans", arr.toString()).apply()
    }

    fun pendingCount(ctx: Context): Int = pending(ctx).size

    fun addPending(ctx: Context, body: String) {
        val list = pending(ctx)
        list.add(body)
        // Keep the newest 20; a long offline time should not fill the phone.
        while (list.size > 20) list.removeAt(0)
        savePending(ctx, list)
    }

    fun removePendingFirst(ctx: Context) {
        val list = pending(ctx)
        if (list.isNotEmpty()) {
            list.removeAt(0)
            savePending(ctx, list)
        }
    }

    // --- Local scan history (last 20 events, sent or waiting) ---

    fun history(ctx: Context): JSONArray {
        return try {
            JSONArray(sp(ctx).getString("history", "[]"))
        } catch (t: Throwable) {
            JSONArray()
        }
    }

    fun addHistory(ctx: Context, item: JSONObject) {
        val old = history(ctx)
        val arr = JSONArray()
        arr.put(item)
        var i = 0
        while (i < old.length() && arr.length() < 20) {
            arr.put(old.opt(i))
            i++
        }
        sp(ctx).edit().putString("history", arr.toString()).apply()
    }

    // --- App lock ---

    fun pinData(ctx: Context): String? = SecureStore.decrypt(sp(ctx).getString("pin_data", null))

    fun setPinData(ctx: Context, data: String): Boolean {
        val enc = SecureStore.encrypt(data) ?: return false
        sp(ctx).edit().putString("pin_data", enc).apply()
        return true
    }

    fun clearPin(ctx: Context) {
        sp(ctx).edit().remove("pin_data").apply()
    }

    fun hasPin(ctx: Context): Boolean = !pinData(ctx).isNullOrEmpty()

    fun bgAt(ctx: Context): Long = sp(ctx).getLong("bg_at", 0L)

    fun setBgAt(ctx: Context, at: Long) {
        sp(ctx).edit().putLong("bg_at", at).apply()
    }

    // --- Wi-Fi guard ---

    fun wifiFingerprint(ctx: Context): String = sp(ctx).getString("wifi_fp", "") ?: ""

    fun setWifiFingerprint(ctx: Context, fp: String) {
        sp(ctx).edit().putString("wifi_fp", fp).apply()
    }

    fun wifiLastAlert(ctx: Context): String = sp(ctx).getString("wifi_last_alert", "") ?: ""

    fun setWifiLastAlert(ctx: Context, text: String) {
        sp(ctx).edit().putString("wifi_last_alert", text).apply()
    }

    // --- VPN filter ---

    fun blockedVpn(ctx: Context): Set<String> =
        sp(ctx).getStringSet("vpn_blocked", emptySet())?.toSet() ?: emptySet()

    fun setBlockedVpn(ctx: Context, set: Set<String>) {
        sp(ctx).edit().putStringSet("vpn_blocked", set).apply()
    }
}
