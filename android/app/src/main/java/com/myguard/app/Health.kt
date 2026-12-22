package com.myguard.app

import android.content.Context
import android.os.PowerManager
import org.json.JSONObject

/**
 * What MyGuard can say about itself on this phone: its permissions, the scan
 * alarm, and the battery setting. It is sent with every scan, so the website
 * can show device health. It never claims to know more than this.
 */
object Health {
    fun batteryOk(ctx: Context): Boolean {
        val pm = ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return true
        return try {
            pm.isIgnoringBatteryOptimizations(ctx.packageName)
        } catch (t: Throwable) {
            true
        }
    }

    fun appVersion(ctx: Context): String {
        return try {
            val pm = ctx.packageManager
            val info = pm.getPackageInfo(ctx.packageName, 0)
            info.versionName ?: "unknown"
        } catch (t: Throwable) {
            "unknown"
        }
    }

    fun collect(ctx: Context): JSONObject {
        return JSONObject()
            .put("exactAlarm", AlarmScheduler.canScheduleExact(ctx))
            .put("notifications", RiskNotifier.canNotify(ctx))
            .put("batteryOk", batteryOk(ctx))
            .put("scanAlarmSet", AlarmScheduler.hasScanAlarm(ctx))
    }

    /** Problems on this phone, with a short fix line. Shown in Device checks. */
    fun problems(ctx: Context): List<Pair<String, String>> {
        val out = ArrayList<Pair<String, String>>()
        if (!AlarmScheduler.canScheduleExact(ctx)) {
            out.add(Pair(
                "Exact alarms are not allowed. Scans can be late.",
                "Tap 'Open exact alarm setting' below and allow MyGuard."
            ))
        }
        if (!RiskNotifier.canNotify(ctx)) {
            out.add(Pair(
                "Notifications are blocked. Risk warnings will not show.",
                "Tap 'Open notification settings' below and allow MyGuard."
            ))
        }
        if (!batteryOk(ctx)) {
            out.add(Pair(
                "Battery optimization is on. Android may stop scans.",
                "Tap 'Ask to turn off battery optimization' below. Also allow auto-launch in ColorOS."
            ))
        }
        if (!AlarmScheduler.hasScanAlarm(ctx)) {
            out.add(Pair(
                "The 10-minute scan alarm is not set.",
                "Tap 'Scan now' on the Dashboard. The alarm is set again."
            ))
        }
        return out
    }
}
