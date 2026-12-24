package com.myguard.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest

/**
 * One place for the scan flow: collect, compare, send (or queue offline), notify,
 * and keep the last server result for the dashboard.
 * Data goes to the server only when something changed, on a full scan, or
 * when the user taps "Scan now".
 */
object ScanEngine {
    data class Outcome(
        val ok: Boolean,
        val sent: Boolean,
        val queued: Boolean,
        val message: String,
        val alerts: Int = 0,
        val pendingVt: Int = 0
    )

    fun run(ctx: Context, trigger: String, fullScan: Boolean, forceSend: Boolean): Outcome {
        if (!Prefs.setupDone(ctx)) {
            return Outcome(false, false, false, "Setup is not finished.")
        }
        val base = Prefs.serverUrl(ctx)
        val key = Prefs.deviceKey(ctx)
            ?: return Outcome(false, false, false, "The device key cannot be read. Paste it again in Settings.")

        val started = System.currentTimeMillis()
        val collected = Collector.collect(ctx)
        val deviceJson = deviceJson(ctx, collected.device)
        val appsJson = appsJson(ctx, collected.apps)
        val print = fingerprint(deviceJson, appsJson)
        val changed = print != Prefs.lastFingerprint(ctx)
        val send = forceSend || fullScan || changed

        Prefs.setLastCheckAt(ctx, started)
        AlarmScheduler.ensureScheduled(ctx)
        if (!send) {
            // Keep the server's last_seen_at fresh even when nothing changed,
            // so a healthy phone is not shown as "not checked in".
            refreshVerdictsQuiet(ctx)
            return Outcome(true, false, false, "No change on the phone. Nothing sent.")
        }

        val body = JSONObject()
            .put("protocol", 1)
            .put("full", fullScan || trigger == "manual")
            .put("changed", collected.hashedNow)
            .put("device", deviceJson)
            .put("apps", appsJson)
            .toString()

        // Keep the scan on the phone first. It is sent now, or later when the
        // internet comes back.
        Prefs.addPending(ctx, body)
        val before = Prefs.pendingCount(ctx)
        val sentCount = flushPending(ctx, base, key)
        val waiting = Prefs.pendingCount(ctx)

        if (sentCount == 0) {
            val msg = when {
                lastFlushError != null -> "Server refused the scan: $lastFlushError"
                waiting > 0 -> "Offline: scan saved on the phone. It will be sent when the internet comes back. Waiting to send: $waiting."
                else -> "Scan saved on the phone, but could not be sent."
            }
            recordHistory(ctx, "queued", msg)
            return Outcome(
                ok = true,
                sent = false,
                queued = true,
                message = msg,
                pendingVt = 0
            )
        }

        val last = lastScanResponse
        lastScanResponse = null
        if (waiting == 0) Prefs.setLastFingerprint(ctx, print)

        val posted = if (last != null) RiskNotifier.notifyRisks(ctx, last.alerts) else 0
        if (last != null && last.pendingVt > 0) {
            Prefs.setVerdictChecks(ctx, 0)
            AlarmScheduler.scheduleVerdictCheck(ctx)
        }
        if (last != null) {
            Prefs.setLastChanges(ctx, changesJson(last.changes).toString())
            saveCachedFromScan(ctx, last)
        }
        // Pull the full list so the dashboard labels are current.
        refreshVerdictsQuiet(ctx)

        val alerts = last?.alerts?.size ?: 0
        var msg = "Scan sent. $alerts dangerous app(s) not trusted."
        if (sentCount > 1) msg = "Sent $sentCount scans (offline scans + this one). $alerts dangerous app(s) not trusted."
        if (posted > 0) msg += " $posted notification(s) shown."
        if (last != null && last.pendingVt > 0) msg += " ${last.pendingVt} app(s) wait for VirusTotal."
        if (last != null && !last.vtConfigured) msg += " VirusTotal is not set up on the server."
        if (waiting > 0) msg += " Still waiting to send: $waiting."
        if (before > 1 && sentCount > 0) msg += " Offline scans were sent first."
        recordHistory(ctx, "sent", msg)
        return Outcome(true, true, false, msg, alerts, last?.pendingVt ?: 0)
    }

    @Volatile
    var lastFlushError: String? = null

    /** Send scans that wait in the offline queue, oldest first. Returns how many were sent. */
    fun flushPending(ctx: Context, base: String = Prefs.serverUrl(ctx), key: String = Prefs.deviceKey(ctx) ?: ""): Int {
        if (key.isEmpty()) return 0
        lastFlushError = null
        var sent = 0
        while (true) {
            val list = Prefs.pending(ctx)
            if (list.isEmpty()) break
            val body = list[0]
            try {
                val res = Api.sendScan(base, key, body)
                Prefs.removePendingFirst(ctx)
                Prefs.setLastScanAt(ctx, if (res.serverTime > 0) res.serverTime else System.currentTimeMillis())
                lastScanResponse = res
                sent++
            } catch (e: ApiException) {
                if (e.status == 400) {
                    // Keep the scan and show the server's real reason. Do not drop silently.
                    lastFlushError = e.message
                    break
                }
                break
            } catch (t: Throwable) {
                break
            }
        }
        return sent
    }

    @Volatile
    private var lastScanResponse: ScanResponse? = null

    private fun changesJson(changes: List<String>): JSONArray {
        val arr = JSONArray()
        for (c in changes) arr.put(c)
        return arr
    }

    private fun recordHistory(ctx: Context, status: String, message: String) {
        val item = JSONObject()
            .put("at", System.currentTimeMillis())
            .put("status", status)
            .put("message", message)
        Prefs.addHistory(ctx, item)
    }

    private fun saveCachedFromScan(ctx: Context, res: ScanResponse) {
        // The full app list comes from refreshVerdicts; keep the old list until then.
        try {
            val old = if (Prefs.cachedState(ctx).isEmpty()) JSONObject() else JSONObject(Prefs.cachedState(ctx))
            old.put("counts", res.counts.toJson())
            old.put("pendingVt", res.pendingVt)
            old.put("vtConfigured", res.vtConfigured)
            old.put("lastScanAt", res.serverTime)
            Prefs.setCachedState(ctx, old.toString(), System.currentTimeMillis())
        } catch (t: Throwable) {
        }
    }

    /** Ask the server for the latest list and alerts. Used by the alarm follow-up and the Dashboard. */
    fun checkVerdicts(ctx: Context): Outcome {
        if (!Prefs.setupDone(ctx)) return Outcome(false, false, false, "Setup is not finished.")
        val base = Prefs.serverUrl(ctx)
        val key = Prefs.deviceKey(ctx) ?: return Outcome(false, false, false, "No device key.")
        val sent = flushPending(ctx, base, key)
        lastScanResponse = null
        return try {
            val res = Api.verdicts(base, key)
            val signPosted = saveCache(ctx, res)
            Prefs.setAccountEmail(ctx, res.accountEmail)
            val posted = RiskNotifier.notifyRisks(ctx, res.alerts)
            val n = Prefs.verdictChecks(ctx) + 1
            if (res.pendingVt > 0 && n < 12) {
                Prefs.setVerdictChecks(ctx, n)
                AlarmScheduler.scheduleVerdictCheck(ctx)
            } else {
                Prefs.setVerdictChecks(ctx, 0)
            }
            var msg = "Result check done. ${res.alerts.size} dangerous app(s) not trusted."
            if (posted > 0) msg += " $posted notification(s) shown."
            if (signPosted > 0) msg += " $signPosted admin sign-in alert(s) shown."
            if (sent > 0) msg += " Sent $sent waiting scan(s)."
            Outcome(true, sent > 0, false, msg, res.alerts.size, res.pendingVt)
        } catch (e: ApiException) {
            Outcome(false, false, false, "Result check failed: ${e.message}")
        } catch (t: Throwable) {
            Outcome(false, false, false, "Result check failed: ${t.message ?: t.javaClass.simpleName}")
        }
    }

    /** Same as checkVerdicts, but stays quiet about network errors (manual refresh). */
    fun refreshVerdictsQuiet(ctx: Context) {
        if (!Prefs.setupDone(ctx)) return
        try {
            val base = Prefs.serverUrl(ctx)
            val key = Prefs.deviceKey(ctx) ?: return
            val res = Api.verdicts(base, key)
            saveCache(ctx, res)
            Prefs.setAccountEmail(ctx, res.accountEmail)
        } catch (t: Throwable) {
        }
    }

    /** Saves the latest server answer and posts phone notifications. Returns sign-in alerts posted. */
    private fun saveCache(ctx: Context, res: VerdictsResponse): Int {
        val apps = JSONArray()
        for (a in res.apps) {
            apps.put(
                JSONObject()
                    .put("package", a.packageName)
                    .put("name", a.name)
                    .put("label", a.label)
                    .put("reason", a.reason)
                    .put("trusted", a.trusted)
            )
        }
        val obj = JSONObject()
            .put("counts", res.counts.toJson())
            .put("apps", apps)
            .put("pendingVt", res.pendingVt)
            .put("vtConfigured", res.vtConfigured)
            .put("hiddenCount", res.hiddenCount)
            .put("lastScanAt", res.lastScanAt)
            .put("deviceName", res.deviceName)
            .put("accountEmail", res.accountEmail)
        Prefs.setCachedState(ctx, obj.toString(), System.currentTimeMillis())
        val sa = JSONArray()
        for (a in res.signInAlerts) {
            sa.put(
                JSONObject()
                    .put("id", a.id)
                    .put("at", a.at)
                    .put("email", a.email)
                    .put("ip", a.ip)
                    .put("country", a.country)
                    .put("agent", a.agent)
                    .put("method", a.method)
                    .put("result", a.result)
                    .put("status", a.status)
            )
        }
        Prefs.setSignInAlerts(ctx, sa.toString())
        return RiskNotifier.notifySignInAlerts(ctx, res.signInAlerts)
    }

    private fun nv(v: Any?): Any = v ?: JSONObject.NULL

    private fun deviceJson(ctx: Context, d: DeviceFacts): JSONObject {
        return JSONObject()
            .put("model", d.model)
            .put("manufacturer", d.manufacturer)
            .put("android", d.android)
            .put("sdk", d.sdk)
            .put("securityPatch", nv(d.securityPatch))
            .put("screenLock", nv(d.screenLock))
            .put("usbDebugging", nv(d.usbDebugging))
            .put("privateDns", nv(d.privateDns))
            .put("userCerts", "unavailable")
            .put("appVersion", Health.appVersion(ctx))
            .put("health", Health.collect(ctx))
    }

    private fun appsJson(ctx: Context, apps: List<AppFacts>): JSONArray {
        val hidden = Prefs.hiddenPackages(ctx)
        val arr = JSONArray()
        for (a in apps) {
            val perms = JSONArray()
            for (p in a.permissions) perms.put(p)
            arr.put(
                JSONObject()
                    .put("package", a.packageName)
                    .put("label", a.label)
                    .put("versionName", a.versionName)
                    .put("versionCode", a.versionCode)
                    .put("sha256", nv(a.sha256))
                    .put("system", a.system)
                    .put("installer", nv(a.installer))
                    .put("firstInstall", a.firstInstall)
                    .put("lastUpdate", a.lastUpdate)
                    .put("permissions", perms)
                    .put("sms", a.sms)
                    .put("accessibility", a.accessibility)
                    .put("deviceAdmin", a.deviceAdmin)
                    .put("notificationListener", a.notificationListener)
                    .put("overlay", a.overlay)
                    .put("hidden", hidden.contains(a.packageName))
            )
        }
        return arr
    }

    private fun fingerprint(deviceJson: JSONObject, appsJson: JSONArray): String {
        val digest = MessageDigest.getInstance("SHA-256")
        digest.update(deviceJson.toString().toByteArray(Charsets.UTF_8))
        digest.update(appsJson.toString().toByteArray(Charsets.UTF_8))
        val bytes = digest.digest()
        val sb = StringBuilder(bytes.size * 2)
        for (b in bytes) sb.append(String.format("%02x", b))
        return sb.toString()
    }
}
