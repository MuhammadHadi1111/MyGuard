package com.myguard.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Puts the 10-minute scan back after a reboot or an app update. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.applicationContext
        if (!Prefs.setupDone(app)) return
        val action = intent.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            AlarmScheduler.scheduleNext(app, 15_000L)
        }
    }
}
