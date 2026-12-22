package com.myguard.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Device checks: what MyGuard can read about this phone, the permissions it
 * needs (with buttons to the right system pages) and the honest limits.
 */
object DeviceChecks {
    fun buildContent(activity: Activity, rebuild: () -> Unit): View {
        val (scroll, col) = Ui.scroll(activity)
        col.addView(Ui.text(activity, "Device checks", 24f, Ui.BLUE, bold = true))

        val state = Ui.card(activity, 8)
        Ui.cardTitle(activity, state, "This phone now")
        val sb = StringBuilder()
        sb.append("Exact alarms: ").append(if (AlarmScheduler.canScheduleExact(activity)) "allowed" else "NOT allowed").append("\n")
        sb.append("Notifications: ").append(if (RiskNotifier.canNotify(activity)) "allowed" else "blocked").append("\n")
        sb.append("Battery optimization: ").append(if (Health.batteryOk(activity)) "off for MyGuard (good)" else "on. Android may delay scans").append("\n")
        sb.append("Scan alarm: ").append(if (AlarmScheduler.hasScanAlarm(activity)) "set" else "NOT set").append("\n")
        val next = Prefs.nextScanAt(activity)
        sb.append("Next scan: ").append(if (next > 0) Ui.fmtTime(next) + " (" + Ui.until(next) + ")" else "scheduled soon").append("\n")
        val lastCheck = Prefs.lastCheckAt(activity)
        sb.append("Last check on phone: ").append(if (lastCheck > 0) Ui.fmtAgo(lastCheck) else "never").append("\n")
        sb.append("MyGuard version: ").append(Health.appVersion(activity))
        state.addView(Ui.text(activity, sb.toString(), 14f))
        val problems = Health.problems(activity)
        for ((text, hint) in problems) {
            Ui.body(activity, state, "\u26A0 " + text + "\nFix: " + hint, 14f, Ui.AMBER)
        }
        col.addView(state)

        // 1. Exact alarms
        val c1 = Ui.card(activity, 4)
        Ui.cardTitle(activity, c1, "1. Exact alarms (Android 12 and newer)")
        Ui.body(
            activity, c1,
            "Android 12 and newer asks for a switch before an app may set exact alarms. Without this switch, MyGuard still sets the 10-minute alarm, but Android can run it late (sometimes many minutes late, or not while the phone sleeps deeply).\n\n" +
                "The switch is usually under Settings → Apps → Special app access → Alarms & reminders → MyGuard (on some phones: Settings → Apps → MyGuard → Alarms & reminders).\n\n" +
                "After you allow it, come back here. MyGuard uses exact alarms again for the next scan.",
            14f
        )
        c1.addView(Ui.button(activity, "Open exact alarm setting").apply {
            setOnClickListener { openExactAlarm(activity) }
        })
        col.addView(c1)

        // 2. ColorOS background
        val c2 = Ui.card(activity, 4)
        Ui.cardTitle(activity, c2, "2. Let MyGuard run in the background (ColorOS)")
        Ui.body(
            activity, c2,
            "ColorOS stops apps in the background more often than stock Android. Do these three things:\n\n" +
                "Auto-launch: allow MyGuard to start itself.\n" +
                "App info: Settings → Apps → MyGuard → Battery → allow background activity.\n" +
                "Battery: set MyGuard to \"Don't optimize\" or \"Allow\".\n\n" +
                "On many ColorOS versions the auto-launch switch is in: Phone Manager → App management → Auto-launch, or Settings → Battery → More settings → Auto-launch. Long-press the MyGuard icon → App info also gets you there on newer ColorOS. The names can be different on your ColorOS version. Look for Auto-launch, Allow auto launch, or Allow background activity.\n\n" +
                "If ColorOS blocks MyGuard, scans stop until you open the app again. MyGuard cannot override ColorOS by itself.",
            14f
        )
        c2.addView(Ui.button(activity, "Open MyGuard app info").apply {
            setOnClickListener { openAppDetails(activity) }
        })
        c2.addView(Ui.button(activity, "Ask to turn off battery optimization").apply {
            setOnClickListener { requestIgnoreBattery(activity) }
        })
        col.addView(c2)

        // 3. Notifications
        val c3 = Ui.card(activity, 4)
        Ui.cardTitle(activity, c3, "3. Notifications (Android 13 and newer)")
        Ui.body(
            activity, c3,
            "MyGuard shows a local notification when it finds a Dangerous app that you did not mark as trusted. Android 13 and newer needs the Notifications permission for this. Tapping the notification opens the uninstall screen for that app (or App info for a system app).\n\n" +
                "If notifications are blocked, the website still shows every result.",
            14f
        )
        c3.addView(Ui.button(activity, "Open notification settings").apply {
            setOnClickListener { openNotifications(activity) }
        })
        col.addView(c3)

        // 4. Honest limits
        val c4 = Ui.card(activity, 4)
        Ui.cardTitle(activity, c4, "What Android does not let MyGuard do")
        Ui.body(
            activity, c4,
            "• Added user certificates: an app cannot read the list of user-installed certificates. MyGuard does not guess. Check it by hand: Settings → Security & privacy → More security settings → Encryption & credentials → Trusted credentials → User tab.\n\n" +
                "• Wi-Fi devices: without root, Android blocks the ARP table, so MyGuard cannot list every device on your Wi-Fi. The manual network scan only shows what answers a probe.\n\n" +
                "• Wi-Fi name and open networks: Android hides these from apps that do not ask for location. MyGuard does not ask for location.\n\n" +
                "• Deep sleep: Android and ColorOS can delay a scheduled scan. Exact alarms and the ColorOS settings above make this less likely, not impossible.\n\n" +
                "• App files: MyGuard reads installed APK files only to make a SHA-256 hash. It sends the hash to your server, never the file.\n\n" +
                "• Another phone: the website can only show what each phone reports about itself (app version, permissions, alarm, battery, last check-in). It cannot see files or damage on another phone.\n\n" +
                "• No root, no ADB, no wireless debugging are used or needed.",
            14f
        )
        col.addView(c4)
        return scroll
    }

    private fun toast(activity: Activity, msg: String) = Ui.toast(activity, msg)

    fun openAppDetails(activity: Activity) {
        try {
            activity.startActivity(
                Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + activity.packageName)
                )
            )
        } catch (t: Throwable) {
            toast(activity, "Could not open the app settings page: " + t.message)
        }
    }

    fun openExactAlarm(activity: Activity) {
        if (Build.VERSION.SDK_INT >= 31) {
            try {
                activity.startActivity(
                    Intent(
                        Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.parse("package:" + activity.packageName)
                    )
                )
                return
            } catch (t: Throwable) {
                // Fall through to app details.
            }
        } else {
            toast(activity, "This Android version does not need the exact alarm switch.")
        }
        openAppDetails(activity)
    }

    fun requestIgnoreBattery(activity: Activity) {
        try {
            activity.startActivity(
                Intent(
                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:" + activity.packageName)
                )
            )
        } catch (t: Throwable) {
            openAppDetails(activity)
        }
    }

    fun openNotifications(activity: Activity) {
        try {
            val i = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            i.putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
            activity.startActivity(i)
        } catch (t: Throwable) {
            openAppDetails(activity)
        }
    }
}

/** Stand-alone wrapper for the Device checks screen. */
class HelpActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        render()
    }

    override fun onResume() {
        super.onResume()
        render()
    }

    private fun render() {
        setContentView(DeviceChecks.buildContent(this) { runOnUiThread { render() } })
    }
}
