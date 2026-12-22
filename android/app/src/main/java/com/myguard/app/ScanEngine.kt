package com.myguard.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest

/**
 * One place for the scan flow: collect, compare, send, notify.
 * Data goes to the server only when something changed, on a full scan, or
 * when the user taps "Scan now".
 */
object ScanEngine {
    data class Outcome(
        val ok: Boolean,
        val sent: Boolean,
        val message: String,
        val alerts: Int = 0,
        val pendingVt: Int = 0
    )

    fun run(ctx: Context, trigger: String, fullScan: Boolean, forceSend: Boolean): Outcome {
        if (!Prefs.setupDone(ctx)) {
            return Outcome(false, false, "Setup is not finished.")
        }
        val base = Prefs.serverUrl(ctx)
        val key = Prefs.deviceKey(ctx)
            ?: return Outcome(false, false, "The device key cannot be read. Paste it again in Settings.")

        val started = System.currentTimeMillis()
        val collected = Collector.collect(ctx)
        val deviceJson = deviceJson(collected.device)
        val appsJson = appsJson(collected.apps)
        val fingerprint = fingerprint(deviceJson, appsJson)
        val changed = fingerprint != Prefs.lastFingerprint(ctx)
        val send = forceSend || fullScan || changed

        Prefs.setLastCheckAt(ctx, started)
        if (!send) {
            return Outcome(true, false, "No change on the phone. Nothing sent.")
        }

        val body = JSONObject()
            .put("protocol", 1)
            .put("full", fullScan || trigger == "manual")
            .put("changed", collected.hashedNow)
            .put("device", deviceJson)
            .put("apps", appsJson)
            .toString()

        return try {
            val res = Api.sendScan(base, key, body)
            Prefs.setLastFingerprint(ctx, fingerprint)
            Prefs.setLastScanAt(ctx, if (res.serverTime > 0) res.serverTime else System.currentTimeMillis())
            val posted = RiskNotifier.notifyRisks(ctx, res.alerts)
            Prefs.setVerdictChecks(ctx, 0)
            if (res.pendingVt > 0) AlarmScheduler.scheduleVerdictCheck(ctx)

            var msg = "Scan sent. " + res.alerts.size + " dangerous app(s) not trusted."
            if (posted > 0) msg += " $posted notification(s) shown."
            if (res.pendingVt > 0) msg += " ${res.pendingVt} app(s) wait for VirusTotal."
            if (!res.vtConfigured) msg += " VirusTotal is not set up on the server."
            Outcome(true, true, msg, res.alerts.size, res.pendingVt)
        } catch (e: ApiException) {
            Outcome(false, false, "Send failed: ${e.message}")
        } catch (t: Throwable) {
            Outcome(false, false, "Send failed: ${t.message ?: t.javaClass.simpleName}")
        }
    }

    /** Ask the server for the latest "Dangerous" list (VirusTotal results arrive late). */
    fun checkVerdicts(ctx: Context): Outcome {
        if (!Prefs.setupDone(ctx)) return Outcome(false, false, "Setup is not finished.")
        val base = Prefs.serverUrl(ctx)
        val key = Prefs.deviceKey(ctx) ?: return Outcome(false, false, "No device key.")
        return try {
            val res = Api.verdicts(base, key)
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
            Outcome(true, false, msg, res.alerts.size, res.pendingVt)
        } catch (e: ApiException) {
            Outcome(false, false, "Result check failed: ${e.message}")
        } catch (t: Throwable) {
            Outcome(false, false, "Result check failed: ${t.message ?: t.javaClass.simpleName}")
        }
    }

    private fun nv(v: Any?): Any = v ?: JSONObject.NULL

    private fun deviceJson(d: DeviceFacts): JSONObject {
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
    }

    private fun appsJson(apps: List<AppFacts>): JSONArray {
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
