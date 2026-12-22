package com.myguard.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Runs one scan when the alarm fires, then the schedule is already set for the
 * next scan. This is not a foreground service: the app sleeps between scans.
 */
class ScanAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.applicationContext
        MyGuardApp.ctx = app
        val action = intent.action ?: return
        if (!Prefs.setupDone(app)) return

        // Schedule the next scan BEFORE the work, so a kill cannot stop the schedule.
        if (action == AlarmScheduler.ACTION_SCAN) {
            AlarmScheduler.scheduleNext(app)
        }

        val pending = goAsync()
        Thread({
            try {
                when (action) {
                    AlarmScheduler.ACTION_SCAN -> {
                        val counter = Prefs.bumpScanCounter(app)
                        // Every 6th scheduled scan (about once an hour) is a full scan:
                        // it is sent even when nothing changed.
                        val fullScan = counter % 6 == 0
                        val out = ScanEngine.run(app, "alarm", fullScan = fullScan, forceSend = false)
                        Log.i("MyGuard", "alarm scan: sent=${out.sent} ok=${out.ok} msg=${out.message}")
                        // Wi-Fi guard is a separate check, also run on the regular alarm.
                        try {
                            WifiGuard.checkAndNotify(app)
                        } catch (t: Throwable) {
                        }
                    }
                    AlarmScheduler.ACTION_VERDICTS -> {
                        val out = ScanEngine.checkVerdicts(app)
                        Log.i("MyGuard", "verdict check: ok=${out.ok} msg=${out.message}")
                    }
                }
            } catch (t: Throwable) {
                Log.w("MyGuard", "background scan failed", t)
            } finally {
                try {
                    pending.finish()
                } catch (t: Throwable) {
                }
            }
        }, "myguard-alarm").start()
    }
}
