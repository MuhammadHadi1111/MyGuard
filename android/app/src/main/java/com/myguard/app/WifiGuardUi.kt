package com.myguard.app

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.view.View
import com.myguard.app.wifi.WifiScanActivity

/**
 * Wi-Fi guard screen: network state and warnings now, a manual re-check,
 * and the separate manual local network scan. Shows its honest limits.
 */
object WifiGuardUi {
    fun build(activity: Activity, rebuild: () -> Unit): View {
        MyGuardApp.ctx = activity.applicationContext
        val (scroll, col) = Ui.scroll(activity)
        col.addView(Ui.text(activity, "Wi-Fi guard", 24f, Ui.BLUE, bold = true))

        val now = Ui.card(activity, 8)
        Ui.cardTitle(activity, now, "This network now")
        Ui.body(activity, now, WifiGuard.current() + ".")
        val warnings = WifiGuard.check(activity)
        if (warnings.isEmpty()) {
            Ui.body(activity, now, "No warning from the checks MyGuard can do.", 14f, Ui.GREEN)
        } else {
            for (w in warnings) {
                Ui.body(activity, now, "• " + w.text, 14f, Ui.AMBER)
            }
        }
        val check = Ui.button(activity, "Check now")
        check.setOnClickListener {
            Bg.run {
                WifiGuard.checkAndNotify(activity.applicationContext)
                activity.runOnUiThread { rebuild() }
            }
        }
        now.addView(check)
        col.addView(now)

        val limits = Ui.card(activity, 4)
        Ui.cardTitle(activity, limits, "What the guard checks, and when")
        Ui.body(
            activity, limits,
            "It checks:\n" +
                "• A proxy set on this Wi-Fi.\n" +
                "• A captive portal (a Wi-Fi sign-in page).\n" +
                "• Odd DNS servers (none, local-only, or a local DNS that is not the router).\n" +
                "• A new network: the gateway or DNS changed since the last time.\n\n" +
                "When it runs: when Android tells MyGuard the network changed (Android does not always allow this in the background), when you open the app, and on the regular 10-minute check. This is separate from the app scan.\n\n" +
                "What Android hides: the Wi-Fi name and whether the network is open need location permission. MyGuard does not ask for location, so it does not guess. It compares the gateway, proxy and DNS instead.",
            13f, Ui.MUTED
        )
        col.addView(limits)

        val scan = Ui.card(activity, 4)
        Ui.cardTitle(activity, scan, "Manual network scan (separate)")
        Ui.body(
            activity, scan,
            "Shows this phone's network settings and checks which addresses on the local network answer on a few common ports. It only runs when you tap the button. Android blocks the ARP table without root, so it cannot list every device.",
            13f, Ui.MUTED
        )
        val scanBtn = Ui.button(activity, "Open manual network scan")
        scanBtn.setOnClickListener {
            activity.startActivity(Intent(activity, WifiScanActivity::class.java))
        }
        scan.addView(scanBtn)
        col.addView(scan)
        return scroll
    }
}

/** Stand-alone screen wrapper. */
class WifiGuardActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        render()
    }

    override fun onResume() {
        super.onResume()
        render()
    }

    private fun render() {
        setContentView(WifiGuardUi.build(this) {
            runOnUiThread { render() }
        })
    }
}
