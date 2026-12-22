package com.myguard.app

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.text.InputType
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import com.myguard.app.wifi.WifiScanActivity
import java.text.DateFormat
import java.util.Date

class MainActivity : Activity() {
    private lateinit var tvStatus: TextView
    private lateinit var tvResult: TextView
    private lateinit var tvSetupTitle: TextView
    private lateinit var tvSetupHint: TextView
    private lateinit var etUrl: EditText
    private lateinit var etKey: EditText
    private lateinit var btnSave: Button
    private lateinit var btnScan: Button
    private lateinit var btnHelp: Button
    private lateinit var btnWifi: Button
    private var busy = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(buildUi())
    }

    override fun onResume() {
        super.onResume()
        if (Prefs.setupDone(this)) AlarmScheduler.ensureScheduled(this)
        refresh()
    }

    // ------------------------------------------------------------------ UI

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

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

    private fun text(s: String, sizeSp: Float = 15f, color: Int = Color.parseColor("#111827"), bold: Boolean = false): TextView {
        val t = TextView(this)
        t.text = s
        t.textSize = sizeSp
        t.setTextColor(color)
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD)
        return t
    }

    private fun button(label: String, primary: Boolean = false): Button {
        val b = Button(this)
        b.text = label
        b.isAllCaps = false
        b.textSize = 15f
        if (primary) {
            b.setBackgroundColor(Color.parseColor("#0B5FFF"))
            b.setTextColor(Color.WHITE)
        }
        val lp = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = dp(8)
        b.layoutParams = lp
        return b
    }

    private fun buildUi(): ScrollView {
        val scroll = ScrollView(this)
        scroll.setBackgroundColor(Color.parseColor("#F2F4F7"))
        scroll.isFillViewport = true
        val col = LinearLayout(this)
        col.orientation = LinearLayout.VERTICAL
        col.setPadding(dp(16), dp(20), dp(16), dp(28))
        scroll.addView(col)

        col.addView(text("MyGuard", 26f, Color.parseColor("#0B5FFF"), bold = true))
        col.addView(text("Private security check for this phone. It is yours only.", 14f, Color.parseColor("#5B6472")))

        val statusCard = card()
        (statusCard.layoutParams as LinearLayout.LayoutParams).topMargin = dp(12)
        statusCard.addView(text("Status", 16f, Color.parseColor("#111827"), bold = true))
        tvStatus = text("", 14f)
        tvStatus.setLineSpacing(0f, 1.15f)
        statusCard.addView(tvStatus)
        col.addView(statusCard)

        btnScan = button("Scan now", primary = true)
        btnScan.setOnClickListener { scanNow() }
        col.addView(btnScan)

        btnHelp = button("Help and permissions")
        btnHelp.setOnClickListener {
            startActivity(Intent(this, HelpActivity::class.java))
        }
        col.addView(btnHelp)

        btnWifi = button("Wi-Fi scan")
        btnWifi.setOnClickListener {
            startActivity(Intent(this, WifiScanActivity::class.java))
        }
        col.addView(btnWifi)

        tvResult = text("", 14f, Color.parseColor("#111827"))
        tvResult.setPadding(0, dp(10), 0, dp(4))
        col.addView(tvResult)

        // Setup / settings card
        val setupCard = card()
        (setupCard.layoutParams as LinearLayout.LayoutParams).topMargin = dp(8)
        tvSetupTitle = text("First-time setup", 16f, Color.parseColor("#111827"), bold = true)
        setupCard.addView(tvSetupTitle)
        tvSetupHint = text("", 13f, Color.parseColor("#5B6472"))
        tvSetupHint.setPadding(0, dp(4), 0, dp(6))
        setupCard.addView(tvSetupHint)

        etUrl = EditText(this)
        etUrl.hint = "Server URL, for example https://myguard.abc.workers.dev"
        etUrl.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
        etUrl.setTextSize(15f)
        etUrl.isSingleLine = true
        setupCard.addView(etUrl)

        etKey = EditText(this)
        etKey.hint = "Device key from the website Settings"
        etKey.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
        etKey.setTextSize(15f)
        etKey.isSingleLine = true
        setupCard.addView(etKey)

        btnSave = button("Save and test", primary = false)
        btnSave.setOnClickListener { saveAndTest() }
        setupCard.addView(btnSave)
        col.addView(setupCard)

        // Honest limits card
        val info = card()
        info.addView(text("What MyGuard can and cannot do", 16f, Color.parseColor("#111827"), bold = true))
        val infoText = text(
            "MyGuard scans every 10 minutes. Android can delay a scan when the phone is asleep, more so when exact alarms are not allowed.\n\n" +
                "MyGuard sends only app facts, hashes and device settings to your server. It never sends app files.\n\n" +
                "Android does not let an app read the list of added user certificates. MyGuard says so in the website and does not guess.\n\n" +
                "MyGuard does not read your messages, files or screen. It only checks which accesses apps have.",
            13f, Color.parseColor("#3B4351")
        )
        infoText.setLineSpacing(0f, 1.15f)
        info.addView(infoText)
        col.addView(info)

        return scroll
    }

    // --------------------------------------------------------------- actions

    private fun toast(msg: String) {
        android.widget.Toast.makeText(this, msg, android.widget.Toast.LENGTH_LONG).show()
    }

    private fun updateButtons() {
        btnScan.isEnabled = !busy
        btnSave.isEnabled = !busy
        btnWifi.isEnabled = !busy
    }

    private fun saveAndTest() {
        if (busy) return
        val url = Api.normalizeBaseUrl(etUrl.text.toString())
        if (url == null) {
            toast("Use a full https:// address. Example: https://myguard.name.workers.dev")
            return
        }
        val typedKey = etKey.text.toString().trim()
        val key = if (typedKey.isNotEmpty()) typedKey else (Prefs.deviceKey(this) ?: "")
        if (key.isEmpty()) {
            toast("Paste the device key from the website Settings.")
            return
        }
        busy = true
        updateButtons()
        tvResult.text = "Testing the server and the key…"
        Bg.run {
            try {
                val res = Api.verdicts(url, key)
                runOnUiThread {
                    Prefs.setServerUrl(this, url)
                    if (!Prefs.setDeviceKey(this, key)) {
                        tvResult.text = "Could not save the key in encrypted storage. Try again."
                        busy = false
                        refresh()
                        return@runOnUiThread
                    }
                    etKey.setText("")
                    AlarmScheduler.scheduleNext(this)
                    var msg = "Saved. The server accepted the key."
                    if (res.lastScanAt > 0) msg += " Last scan on the server: ${fmtTime(res.lastScanAt)}."
                    msg += " Tap \"Scan now\" to send the first scan."
                    tvResult.text = msg
                    busy = false
                    refresh()
                    askNotificationPermission()
                }
            } catch (e: ApiException) {
                runOnUiThread {
                    tvResult.text = "Not saved: ${e.message}"
                    busy = false
                    refresh()
                }
            }
        }
    }

    private fun scanNow() {
        if (busy) return
        if (!Prefs.setupDone(this)) {
            toast("Finish setup first: paste the server URL and the device key.")
            return
        }
        askNotificationPermission()
        busy = true
        updateButtons()
        tvResult.text = "Scanning… The first scan can take a minute while MyGuard hashes apps."
        Bg.run {
            val out = ScanEngine.run(this, "manual", fullScan = true, forceSend = true)
            runOnUiThread {
                tvResult.text = if (out.ok) out.message else "Scan problem: ${out.message}"
                busy = false
                refresh()
            }
        }
    }

    private fun askNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            try {
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 42)
            } catch (t: Throwable) {
            }
        }
    }

    // --------------------------------------------------------------- refresh

    private fun refresh() {
        val done = Prefs.setupDone(this)
        tvSetupTitle.text = if (done) "Settings" else "First-time setup"
        tvSetupHint.text = if (done) {
            "The device key is stored encrypted on this phone (Android Keystore). To change the key, create a new one on the website (Settings → Device key), then paste it here. Leave the key box empty to keep the current key."
        } else {
            "On the website, open Settings → Device key and create a key. Paste the server URL and the key here. MyGuard shows only the hash of the key on the server, so copy the key when it is shown."
        }
        etKey.hint = if (done) "Paste a new key (leave empty to keep the current one)" else "Device key from the website Settings"
        if (!etUrl.hasFocus()) etUrl.setText(Prefs.serverUrl(this))

        val sb = StringBuilder()
        if (!done) {
            sb.append("Not set up yet.\nPaste the server URL and the device key below.")
        } else {
            val exact = AlarmScheduler.canScheduleExact(this)
            val next = Prefs.nextScanAt(this)
            val last = Prefs.lastScanAt(this)
            val lastCheck = Prefs.lastCheckAt(this)
            sb.append("Server: ").append(Prefs.serverUrl(this)).append("\n")
            sb.append("Last scan sent: ").append(if (last > 0) fmtAgo(last) + " (" + fmtTime(last) + ")" else "never").append("\n")
            sb.append("Last check on phone: ").append(if (lastCheck > 0) fmtAgo(lastCheck) else "never").append("\n")
            sb.append("Next scan: ").append(if (next > 0) fmtTime(next) + " (" + until(next) + ")" else "scheduled soon").append("\n")
            sb.append("Exact alarms: ").append(
                if (exact) "allowed" else "NOT allowed. Scans can be late. Open Help to allow it."
            ).append("\n")
            sb.append("Notifications: ").append(
                if (RiskNotifier.canNotify(this)) "allowed" else "blocked. Open Help to allow them."
            ).append("\n")
            val pm = getSystemService(POWER_SERVICE) as? PowerManager
            val ignoring = try {
                pm?.isIgnoringBatteryOptimizations(packageName) == true
            } catch (t: Throwable) {
                false
            }
            sb.append("Battery optimization: ").append(
                if (ignoring) "off for MyGuard (good)" else "on. Android may delay scans. Open Help."
            )
        }
        tvStatus.text = sb.toString()
        updateButtons()
    }

    private fun fmtTime(ts: Long): String =
        DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(ts))

    private fun fmtAgo(ts: Long): String {
        val s = maxOf(0L, (System.currentTimeMillis() - ts) / 1000)
        return when {
            s < 60 -> "$s sec ago"
            s < 3600 -> "${s / 60} min ago"
            s < 86400 -> "${s / 3600} h ago"
            else -> "${s / 86400} days ago"
        }
    }

    private fun until(ts: Long): String {
        val s = (ts - System.currentTimeMillis()) / 1000
        return when {
            s <= 0 -> "now"
            s < 60 -> "in $s sec"
            else -> "in ${s / 60} min"
        }
    }
}
