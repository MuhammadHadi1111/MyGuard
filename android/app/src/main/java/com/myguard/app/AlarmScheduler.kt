package com.myguard.app

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * 10-minute scans with AlarmManager exact alarms.
 * The alarm receiver schedules the next alarm itself after every scan.
 * On Android 12+ exact alarms need the "Alarms & reminders" switch.
 * Without that switch the alarm still runs, but Android may run it late.
 */
object AlarmScheduler {
    const val INTERVAL_MS = 10 * 60 * 1000L
    const val VERDICT_DELAY_MS = 5 * 60 * 1000L
    const val ACTION_SCAN = "com.myguard.app.action.SCAN"
    const val ACTION_VERDICTS = "com.myguard.app.action.VERDICTS"
    private const val REQ_SCAN = 1001
    private const val REQ_VERDICTS = 1002

    fun canScheduleExact(ctx: Context): Boolean {
        if (Build.VERSION.SDK_INT < 31) return true
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return false
        return try {
            am.canScheduleExactAlarms()
        } catch (t: Throwable) {
            false
        }
    }

    private fun alarmManager(ctx: Context): AlarmManager? =
        ctx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager

    private fun scanIntent(ctx: Context): Intent =
        Intent(ctx, ScanAlarmReceiver::class.java).setAction(ACTION_SCAN)

    private fun pending(ctx: Context, action: String, req: Int): PendingIntent {
        val i = Intent(ctx, ScanAlarmReceiver::class.java).setAction(action)
        return PendingIntent.getBroadcast(
            ctx, req, i,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /** Schedule the next 10-minute scan. Returns true when an exact alarm was set. */
    fun scheduleNext(ctx: Context, delayMs: Long = INTERVAL_MS): Boolean {
        val am = alarmManager(ctx) ?: return false
        val at = System.currentTimeMillis() + delayMs
        val pi = pending(ctx, ACTION_SCAN, REQ_SCAN)
        return try {
            if (canScheduleExact(ctx)) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
                Prefs.setNextScanAt(ctx, at)
                true
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
                Prefs.setNextScanAt(ctx, at)
                false
            }
        } catch (se: SecurityException) {
            // The exact-alarm switch was turned off between the check and the call.
            try {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
                Prefs.setNextScanAt(ctx, at)
            } catch (t: Throwable) {
            }
            false
        }
    }

    fun hasScanAlarm(ctx: Context): Boolean {
        return try {
            PendingIntent.getBroadcast(
                ctx, REQ_SCAN, scanIntent(ctx),
                PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
            ) != null
        } catch (t: Throwable) {
            false
        }
    }

    /** Called when the app opens: put the alarm back if it is missing. */
    fun ensureScheduled(ctx: Context) {
        if (!Prefs.setupDone(ctx)) return
        if (hasScanAlarm(ctx)) return
        val now = System.currentTimeMillis()
        val next = Prefs.nextScanAt(ctx)
        val delay = if (next > now && next - now <= INTERVAL_MS) next - now else 10_000L
        scheduleNext(ctx, delay)
    }

    /** One follow-up check for VirusTotal results that were still in the queue. */
    fun scheduleVerdictCheck(ctx: Context, delayMs: Long = VERDICT_DELAY_MS) {
        val am = alarmManager(ctx) ?: return
        val at = System.currentTimeMillis() + delayMs
        val pi = pending(ctx, ACTION_VERDICTS, REQ_VERDICTS)
        try {
            if (canScheduleExact(ctx)) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            }
        } catch (t: Throwable) {
            try {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            } catch (t2: Throwable) {
            }
        }
    }
}
