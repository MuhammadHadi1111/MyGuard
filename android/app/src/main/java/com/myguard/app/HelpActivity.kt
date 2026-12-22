package com.myguard.app

import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.app.Activity
import android.provider.Settings
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

/**
 * Explains the permissions and ColorOS settings that MyGuard needs, with
 * buttons that open the right system page. No AndroidX: plain Activity.
 */
class HelpActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(buildUi())
    }

    override fun onResume() {
        super.onResume()
        statusHeader.text = currentStatus()
    }

    private lateinit var statusHeader: TextView

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    private fun text(s: String, sizeSp: Float, color: Int, bold: Boolean = false): TextView {
        val t = TextView(this)
        t.text = s
        t.textSize = sizeSp
        t.setTextColor(color)
        t.setLineSpacing(0f, 1.15f)
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD)
        return t
    }

    private fun card(title: String, body: String): LinearLayout {
        val c = LinearLayout(this)
        c.orientation = LinearLayout.VERTICAL
        val pad = dp(14)
        c.setPadding(pad, pad, pad, pad)
        val bg = GradientDrawable()
        bg.cornerRadius = dp(14).toFloat()
        bg.setColor(Color.WHITE)
        bg.setStroke(dp(1), Color.parseColor("#E2E6EC"))
        c.background = bg
        val lp = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        )
        lp.bottomMargin = dp(12)
        c.layoutParams = lp
        c.addView(text(title, 16f, Color.parseColor("#111827"), bold = true))
        val t = text(body, 14f, Color.parseColor("#3B4351"))
        t.setPadding(0, dp(6), 0, 0)
        c.addView(t)
        return c
    }

    private fun button(label: String, onClick: () -> Unit): Button {
        val b = Button(this)
        b.text = label
        b.isAllCaps = false
        b.textSize = 14f
        val lp = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = dp(8)
        b.layoutParams = lp
        b.setOnClickListener { onClick() }
        return b
    }

    private fun buildUi(): ScrollView {
        val scroll = ScrollView(this)
        scroll.setBackgroundColor(Color.parseColor("#F2F4F7"))
        val col = LinearLayout(this)
        col.orientation = LinearLayout.VERTICAL
        col.setPadding(dp(16), dp(20), dp(16), dp(28))
        scroll.addView(col)

        col.addView(text("Help and permissions", 24f, Color.parseColor("#0B5FFF"), bold = true))
        statusHeader = text("", 14f, Color.parseColor("#111827"))
        statusHeader.setPadding(0, dp(8), 0, dp(12))
        col.addView(statusHeader)

        // 1. Exact alarms
        val c1 = card(
            "1. Exact alarms (Android 12 and newer)",
            "Android 12 and newer asks for a switch before an app may set exact alarms. Without this switch, MyGuard still sets the 10-minute alarm, but Android can run it late (sometimes many minutes late, or not while the phone sleeps deeply).\n\n" +
                "The switch is usually under Settings → Apps → Special app access → Alarms & reminders → MyGuard (on some phones: Settings → Apps → MyGuard → Alarms & reminders).\n\n" +
                "After you allow it, come back here. MyGuard uses exact alarms again for the next scan."
        )
        c1.addView(button("Open exact alarm setting") { openExactAlarm() })
        col.addView(c1)

        // 2. ColorOS background
        val c2 = card(
            "2. Let MyGuard run in the background (ColorOS)",
            "ColorOS stops apps in the background more often than stock Android. Do these three things:\n\n" +
                "Auto-launch: allow MyGuard to start itself.\n" +
                "App info: Settings → Apps → MyGuard → Battery → allow background activity.\n" +
                "Battery: set MyGuard to \"Don't optimize\" or \"Allow\".\n\n" +
                "On many ColorOS versions the auto-launch switch is in: Phone Manager → App management → Auto-launch, or Settings → Battery → More settings → Auto-launch. Long-press the MyGuard icon → App info also gets you there on newer ColorOS. The names can be different on your ColorOS version. Look for Auto-launch, Allow auto launch, or Allow background activity.\n\n" +
                "If ColorOS blocks MyGuard, scans stop until you open the app again. MyGuard cannot override ColorOS by itself."
        )
        c2.addView(button("Open MyGuard app info") { openAppDetails() })
        c2.addView(button("Ask to turn off battery optimization") { requestIgnoreBattery() })
        col.addView(c2)

        // 3. Notifications
        val c3 = card(
            "3. Notifications (Android 13 and newer)",
            "MyGuard shows a local notification when it finds a Dangerous app that you did not mark as trusted. Android 13 and newer needs the Notifications permission for this. Tapping the notification opens the uninstall screen for that app (or App info for a system app).\n\n" +
                "If notifications are blocked, the website still shows every result."
        )
        c3.addView(button("Open notification settings") { openNotifications() })
        col.addView(c3)

        // 4. Honest limits
        val c4 = card(
            "What Android does not let MyGuard do",
            "• Added user certificates: an app cannot read the list of user-installed certificates. MyGuard does not guess. Check it by hand: Settings → Security & privacy → More security settings → Encryption & credentials → Trusted credentials → User tab.\n\n" +
                "• Wi-Fi devices: without root, Android blocks the ARP table, so MyGuard cannot list every device on your Wi-Fi. The Wi-Fi scan only shows what can be reached with a probe.\n\n" +
                "• Deep sleep: Android and ColorOS can delay a scheduled scan. Exact alarms and the ColorOS settings above make this less likely, not impossible.\n\n" +
                "• App files: MyGuard reads installed APK files only to make a SHA-256 hash. It sends the hash to your server, never the file. The hash is only checked with VirusTotal when an app is new or changed.\n\n" +
                "• No root, no ADB, no wireless debugging are used or needed."
        )
        col.addView(c4)

        return scroll
    }

    private fun currentStatus(): String {
        val exact = AlarmScheduler.canScheduleExact(this)
        val notify = RiskNotifier.canNotify(this)
        return "Exact alarms: " + (if (exact) "allowed" else "NOT allowed") +
            "\nNotifications: " + (if (notify) "allowed" else "blocked")
    }

    private fun toast(msg: String) {
        Toast.makeText(this, msg, Toast.LENGTH_LONG).show()
    }

    private fun openAppDetails() {
        try {
            startActivity(
                Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:$packageName")
                )
            )
        } catch (t: Throwable) {
            toast("Could not open the app settings page: ${t.message}")
        }
    }

    private fun openExactAlarm() {
        if (Build.VERSION.SDK_INT >= 31) {
            try {
                startActivity(
                    Intent(
                        Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.parse("package:$packageName")
                    )
                )
                return
            } catch (t: Throwable) {
                // Fall through to app details.
            }
        } else {
            toast("This Android version does not need the exact alarm switch.")
        }
        openAppDetails()
    }

    private fun requestIgnoreBattery() {
        try {
            startActivity(
                Intent(
                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:$packageName")
                )
            )
        } catch (t: Throwable) {
            openAppDetails()
        }
    }

    private fun openNotifications() {
        try {
            val i = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            i.putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
            startActivity(i)
        } catch (t: Throwable) {
            openAppDetails()
        }
    }
}
