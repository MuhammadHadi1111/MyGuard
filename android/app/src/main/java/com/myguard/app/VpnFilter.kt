package com.myguard.app

import android.app.Activity
import android.content.Intent
import android.net.VpnService
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.view.View
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.ScrollView

/**
 * VPN filter: the user picks apps, and MyGuard blocks those apps from using
 * the internet through a local VpnService. Only the picked apps enter the
 * tunnel; every packet is dropped. Other apps are not in the tunnel and work
 * normally.
 *
 * Honest limits: only one VPN can be active (Android shows a key icon). It
 * cannot stop a hacker, cannot see other devices' traffic, and stops working
 * when another VPN is turned on.
 */
class VpnFilterService : VpnService() {
    private var tun: ParcelFileDescriptor? = null
    @Volatile
    private var running = false
    private var worker: Thread? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        startFilter()
        return START_STICKY
    }

    private fun startFilter() {
        stopWorker()
        val blocked = Prefs.blockedVpn(this).filter { it != packageName }
        if (blocked.isEmpty()) {
            // Nothing picked: do not take over the network.
            active = false
            stopSelf()
            return
        }
        val b = Builder()
            .setSession("MyGuard filter")
            .addAddress("10.111.222.1", 32)
            .addRoute("0.0.0.0", 0)
        try {
            b.addAddress("fd00:1:fd00:1::1", 128)
            b.addRoute("::", 0)
        } catch (t: Throwable) {
        }
        var added = 0
        for (p in blocked) {
            try {
                b.addAllowedApplication(p)
                added++
            } catch (t: Throwable) {
                // The app was uninstalled or cannot be added.
            }
        }
        if (added == 0) {
            active = false
            stopSelf()
            return
        }
        val fd = try {
            b.establish()
        } catch (t: Throwable) {
            null
        }
        if (fd == null) {
            active = false
            stopSelf()
            return
        }
        tun = fd
        running = true
        active = true
        worker = Thread({
            val buf = ByteArray(2048)
            val input = try {
                java.io.FileInputStream(fd.fileDescriptor)
            } catch (t: Throwable) {
                null
            }
            if (input == null) {
                running = false
                return@Thread
            }
            while (running) {
                try {
                    val n = input.read(buf)
                    if (n < 0) break
                    // Drop the packets on purpose: these apps get no network.
                } catch (t: Throwable) {
                    break
                }
            }
        }, "myguard-vpn").also {
            it.isDaemon = true
            it.start()
        }
    }

    private fun stopWorker() {
        running = false
        try {
            tun?.close()
        } catch (t: Throwable) {
        }
        tun = null
        worker?.interrupt()
        worker = null
        active = false
    }

    override fun onRevoke() {
        stopSelf()
        super.onRevoke()
    }

    override fun onDestroy() {
        stopWorker()
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "com.myguard.app.action.VPN_START"
        const val ACTION_STOP = "com.myguard.app.action.VPN_STOP"

        @Volatile
        var active: Boolean = false
            private set

        fun start(ctx: android.content.Context) {
            val i = Intent(ctx, VpnFilterService::class.java).setAction(ACTION_START)
            ctx.startService(i)
        }

        fun stop(ctx: android.content.Context) {
            val i = Intent(ctx, VpnFilterService::class.java).setAction(ACTION_STOP)
            ctx.startService(i)
        }
    }
}

object VpnFilterUi {
    fun build(activity: Activity, rebuild: () -> Unit, askVpn: (Intent) -> Unit): View {
        val (scroll, col) = Ui.scroll(activity)
        col.addView(Ui.text(activity, "VPN filter", 24f, Ui.BLUE, bold = true))

        val info = Ui.card(activity, 8)
        Ui.cardTitle(activity, info, "Block picked apps from the internet")
        Ui.body(activity, info, "Turn on the switch for the apps you want to block, then tap \"Start filter\". Android asks you to allow a VPN connection the first time. MyGuard does not send your traffic anywhere: it drops the packets of the picked apps.")
        Ui.body(
            activity, info,
            "What it cannot do:\n" +
                "• It cannot stop a hacker.\n" +
                "• It cannot see the traffic of other devices on your Wi-Fi.\n" +
                "• Only one VPN can run at a time. If another VPN is on, MyGuard stops blocking.\n" +
                "• Android shows a key icon in the status bar while the filter is on. That is normal.",
            13f, Ui.MUTED
        )
        col.addView(info)

        val state = Ui.card(activity, 4)
        Ui.cardTitle(activity, state, if (VpnFilterService.active) "Filter is ON" else "Filter is OFF")
        Ui.body(
            activity, state,
            if (VpnFilterService.active) "The picked apps below have no internet now. Other apps work normally."
            else "The picked apps below can use the internet now.",
            14f, if (VpnFilterService.active) Ui.GREEN else Ui.MUTED
        )
        val btn = Ui.button(activity, if (VpnFilterService.active) "Stop filter" else "Start filter", primary = !VpnFilterService.active)
        btn.setOnClickListener {
            if (VpnFilterService.active) {
                VpnFilterService.stop(activity)
                btn.postDelayed({ rebuild() }, 600)
            } else {
                if (Prefs.blockedVpn(activity).isEmpty()) {
                    Ui.toast(activity, "Pick at least one app below first.")
                    return@setOnClickListener
                }
                val prep = VpnService.prepare(activity)
                if (prep != null) askVpn(prep)
                else {
                    VpnFilterService.start(activity)
                    btn.postDelayed({ rebuild() }, 800)
                }
            }
        }
        state.addView(btn)
        col.addView(state)

        val listCard = Ui.card(activity, 4)
        Ui.cardTitle(activity, listCard, "Apps to block")
        val picked = Prefs.blockedVpn(activity)
        val pm = activity.packageManager
        val apps = try {
            pm.getInstalledPackages(0)
                .filter { it.packageName != activity.packageName }
                .map { p ->
                    val ai = p.applicationInfo
                    val label = if (ai != null) pm.getApplicationLabel(ai).toString() else p.packageName
                    Pair(label, p.packageName)
                }
                .sortedBy { it.first.lowercase() }
        } catch (t: Throwable) {
            emptyList()
        }
        var count = 0
        for ((label, pkg) in apps) {
            val cb = CheckBox(activity)
            cb.text = "$label (${pkg.substringAfterLast('.')})"
            cb.textSize = 14f
            cb.setTextColor(Ui.TEXT)
            cb.isChecked = picked.contains(pkg)
            cb.setOnCheckedChangeListener { _, checked ->
                val set = Prefs.blockedVpn(activity).toMutableSet()
                if (checked) set.add(pkg) else set.remove(pkg)
                Prefs.setBlockedVpn(activity, set)
                if (VpnFilterService.active) {
                    // Apply the new list right away.
                    VpnFilterService.start(activity)
                    Ui.toast(activity, "List changed. The filter restarts with the new list.")
                }
            }
            listCard.addView(cb)
            count++
        }
        if (count == 0) Ui.body(activity, listCard, "Could not read the installed app list.", 13f, Ui.MUTED)
        col.addView(listCard)
        return scroll
    }
}

/** Stand-alone screen (opened from the manifest entry, kept for direct links). */
class VpnFilterActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        render()
    }

    override fun onResume() {
        super.onResume()
        render()
    }

    private fun render() {
        setContentView(VpnFilterUi.build(this, { render() }) { prep -> startActivityForResult(prep, 601) })
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 601 && resultCode == RESULT_OK) {
            VpnFilterService.start(this)
            window.decorView.postDelayed({ render() }, 800)
        }
    }
}
