package com.myguard.app.wifi

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Optional Wi-Fi scan screen. It only runs when the user opens it and taps
 * the scan button. Nothing is sent to the server.
 */
class WifiScanActivity : Activity() {
    @Volatile
    private var cancelled = false
    private var scanning = false

    private lateinit var tvOwn: TextView
    private lateinit var tvProgress: TextView
    private lateinit var tvFound: TextView
    private lateinit var btnScan: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(buildUi())
    }

    override fun onResume() {
        super.onResume()
        showOwn()
    }

    override fun onDestroy() {
        cancelled = true
        super.onDestroy()
    }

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

    private fun card(): LinearLayout {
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
        return c
    }

    private fun buildUi(): ScrollView {
        val scroll = ScrollView(this)
        scroll.setBackgroundColor(Color.parseColor("#F2F4F7"))
        val col = LinearLayout(this)
        col.orientation = LinearLayout.VERTICAL
        col.setPadding(dp(16), dp(20), dp(16), dp(28))
        scroll.addView(col)

        col.addView(text("Wi-Fi scan", 24f, Color.parseColor("#0B5FFF"), bold = true))
        col.addView(text("Shows this phone's network and which local addresses answer a probe. It does not collect data for the server.", 13f, Color.parseColor("#5B6472")))

        val ownCard = card()
        (ownCard.layoutParams as LinearLayout.LayoutParams).topMargin = dp(12)
        ownCard.addView(text("This phone on the network", 16f, Color.parseColor("#111827"), bold = true))
        tvOwn = text("", 14f, Color.parseColor("#111827"))
        tvOwn.setPadding(0, dp(6), 0, 0)
        ownCard.addView(tvOwn)
        col.addView(ownCard)

        btnScan = Button(this)
        btnScan.text = "Scan the local network"
        btnScan.isAllCaps = false
        btnScan.textSize = 15f
        btnScan.setBackgroundColor(Color.parseColor("#0B5FFF"))
        btnScan.setTextColor(Color.WHITE)
        btnScan.setOnClickListener { startScan() }
        col.addView(btnScan)

        tvProgress = text("", 14f, Color.parseColor("#111827"))
        tvProgress.setPadding(0, dp(10), 0, dp(4))
        col.addView(tvProgress)

        tvFound = text("", 15f, Color.parseColor("#111827"))
        tvFound.setLineSpacing(0f, 1.2f)
        col.addView(tvFound)

        val limits = card()
        limits.addView(text("What this scan can and cannot see", 16f, Color.parseColor("#111827"), bold = true))
        limits.addView(
            text(
                "Cannot see:\n" +
                    "• The full list of devices on your Wi-Fi. Without root, Android blocks the ARP table on modern versions. MyGuard does not ask the router for its client list.\n" +
                    "• MAC addresses, device names or brands. Android does not give them to a normal app.\n" +
                    "• The Wi-Fi name (SSID) or your Wi-Fi MAC address, unless the app has location permission. MyGuard does not ask for location.\n\n" +
                    "Can see:\n" +
                    "• The phone's own IPv4 address, subnet size, gateway and DNS servers.\n" +
                    "• Addresses on the same subnet that accept a short TCP connection on one of these ports: 80, 443, 22, 445, 8080, 554, 53.\n\n" +
                    "A device that is off, asleep, or blocks all of these ports will not show. A result is a hint, not proof. A full subnet scan (up to 1022 addresses) can take up to about a minute. Larger networks are capped at 1022 addresses.",
                13f, Color.parseColor("#3B4351")
            )
        )
        col.addView(limits)

        return scroll
    }

    private fun showOwn() {
        val own = WifiScanner.ownNetwork(this)
        if (own == null) {
            tvOwn.text = "No active network. Connect to Wi-Fi and try again."
            return
        }
        val sb = StringBuilder()
        if (own.interfaceName != null) sb.append("Interface: ").append(own.interfaceName).append("\n")
        sb.append("On Wi-Fi: ").append(if (own.onWifi) "yes" else "no").append("\n")
        sb.append("IPv4 address: ").append(own.ipv4 ?: "not available").append("\n")
        sb.append("Subnet: /").append(own.prefix?.toString() ?: "?").append("\n")
        sb.append("Gateway: ").append(own.gateway ?: "not available").append("\n")
        sb.append("DNS: ").append(if (own.dns.isEmpty()) "not available" else own.dns.joinToString(", ")).append("\n\n")
        sb.append(own.note)
        tvOwn.text = sb.toString()
    }

    private fun startScan() {
        if (scanning) return
        val own = WifiScanner.ownNetwork(this)
        if (own == null || !own.onWifi || own.ipv4 == null || own.prefix == null) {
            tvProgress.text = "No Wi-Fi IPv4 network to scan. Connect to Wi-Fi and try again."
            return
        }
        scanning = true
        cancelled = false
        btnScan.isEnabled = false
        tvFound.text = ""
        tvProgress.text = "Starting the probe…"
        val appContext = applicationContext
        Thread({
            try {
                val res = WifiScanner.probe(
                    own,
                    cancelled = { cancelled },
                    onProgress = { done, total ->
                        runOnUiThread {
                            if (!isFinishing) {
                                tvProgress.text = "Probed $done of $total addresses. Checking answers…"
                            }
                        }
                    }
                )
                runOnUiThread {
                    if (isFinishing) return@runOnUiThread
                    scanning = false
                    btnScan.isEnabled = true
                    if (cancelled) {
                        tvProgress.text = "Scan stopped."
                        return@runOnUiThread
                    }
                    var msg = "Probed ${res.probed} addresses. ${res.found.size} answered on a probed port."
                    if (res.skipped > 0) msg += " ${res.skipped} addresses were skipped because the network is large."
                    tvProgress.text = msg
                    if (res.found.isEmpty()) {
                        tvFound.text = "No device answered. Some devices block these ports, so this does not mean the network is empty."
                    } else {
                        val sb = StringBuilder()
                        sb.append("Addresses that answered (not a full list of devices):\n\n")
                        for (ip in res.found) {
                            val tag = when {
                                ip == own.gateway -> "  (gateway, usually the router)"
                                ip == own.ipv4 -> "  (this phone)"
                                else -> ""
                            }
                            sb.append("• ").append(ip).append(tag).append("\n")
                        }
                        tvFound.text = sb.toString()
                    }
                }
            } catch (t: Throwable) {
                runOnUiThread {
                    if (isFinishing) return@runOnUiThread
                    scanning = false
                    btnScan.isEnabled = true
                    tvProgress.text = "The scan stopped with an error: ${t.message ?: t.javaClass.simpleName}"
                }
            }
        }, "myguard-wifi").start()
    }
}
