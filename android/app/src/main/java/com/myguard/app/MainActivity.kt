package com.myguard.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import org.json.JSONArray
import org.json.JSONObject

/**
 * The app shell: first-run setup, the lock screen, and the screens
 * (Dashboard, Device checks, Wi-Fi guard, VPN filter, Help chat, History,
 * Settings). The 10-minute background scan works on its own alarm and does
 * not depend on the open screen.
 */
class MainActivity : Activity() {
    private var tab = "dashboard"
    private var lastMessage = ""
    private var lockError = ""
    private var busy = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        MyGuardApp.ctx = applicationContext
    }

    override fun onResume() {
        super.onResume()
        AppLock.onForeground(this)
        if (Prefs.setupDone(this)) {
            AlarmScheduler.ensureScheduled(this)
            Bg.run { WifiGuard.checkAndNotify(applicationContext) }
        }
        render()
    }

    override fun onStop() {
        super.onStop()
        AppLock.onBackground(this)
    }

    private fun render() {
        if (!Prefs.setupDone(this)) {
            setContentView(buildSetup())
            return
        }
        if (AppLock.hasLock(this) && !AppLock.unlocked) {
            setContentView(buildLock())
            return
        }
        setContentView(buildMain())
    }

    // ------------------------------------------------------------ first run

    private fun buildSetup(): View {
        val (scroll, col) = Ui.scroll(this)
        col.addView(Ui.text(this, "MyGuard", 26f, Ui.BLUE, bold = true))
        col.addView(Ui.text(this, "First-time setup. Connect this phone to your MyGuard server.", 14f, Ui.MUTED))

        val card = Ui.card(this, 12)
        Ui.cardTitle(this, card, "Connect this phone")
        Ui.body(
            this, card,
            "On the website, open the Devices tab and tap \"Make pairing code\" (or \"New device key\"). Type the server address below, then the pairing code (for example ABCD-2345) or the device key.",
            13f, Ui.MUTED
        )
        val etUrl = Ui.input(this, "Server URL, for example https://myguard.abc.workers.dev", uri = true)
        val etCode = Ui.input(this, "Pairing code from the website")
        val etKey = Ui.input(this, "Or device key from the website (optional)")
        card.addView(etUrl)
        card.addView(etCode)
        card.addView(etKey)

        val btnPair = Ui.button(this, "Connect with pairing code", primary = true)
        btnPair.setOnClickListener {
            if (busy) return@setOnClickListener
            val url = Api.normalizeBaseUrl(etUrl.text.toString())
            if (url == null) {
                Ui.toast(this, "Use a full https:// address. Example: https://myguard.name.workers.dev")
                return@setOnClickListener
            }
            val code = etCode.text.toString().trim()
            if (code.isEmpty()) {
                Ui.toast(this, "Type the pairing code from the website.")
                return@setOnClickListener
            }
            busy = true
            lastMessage = "Connecting…"
            render()
            Bg.run {
                val app = applicationContext
                try {
                    val res = Api.pair(url, code)
                    runOnUiThread {
                        Prefs.setServerUrl(app, url)
                        if (!Prefs.setDeviceKey(app, res.key)) {
                            lastMessage = "Could not save the key in encrypted storage. Try again."
                        } else {
                            Prefs.setAccountEmail(app, res.accountEmail)
                            AppLock.unlocked = true
                            AlarmScheduler.scheduleNext(app)
                            lastMessage = "Connected: " + res.deviceName + ". Tap \"Scan now\" on the Dashboard."
                            ScanEngine.refreshVerdictsQuiet(app)
                        }
                        busy = false
                        askNotificationPermission()
                        render()
                    }
                } catch (e: ApiException) {
                    runOnUiThread {
                        lastMessage = ""
                        busy = false
                        Ui.toast(this@MainActivity, "Not connected: " + e.message)
                        render()
                    }
                }
            }
        }
        card.addView(btnPair)

        val btnKey = Ui.button(this, "Save device key")
        btnKey.setOnClickListener {
            if (busy) return@setOnClickListener
            val url = Api.normalizeBaseUrl(etUrl.text.toString())
            if (url == null) {
                Ui.toast(this, "Use a full https:// address. Example: https://myguard.name.workers.dev")
                return@setOnClickListener
            }
            val key = etKey.text.toString().trim().ifEmpty { Prefs.deviceKey(this) ?: "" }
            if (key.isEmpty()) {
                Ui.toast(this, "Paste the device key from the website.")
                return@setOnClickListener
            }
            busy = true
            lastMessage = "Testing the server and the key…"
            render()
            Bg.run {
                val app = applicationContext
                try {
                    val res = Api.verdicts(url, key)
                    runOnUiThread {
                        Prefs.setServerUrl(app, url)
                        if (!Prefs.setDeviceKey(app, key)) {
                            lastMessage = "Could not save the key in encrypted storage. Try again."
                        } else {
                            Prefs.setAccountEmail(app, res.accountEmail)
                            AppLock.unlocked = true
                            AlarmScheduler.scheduleNext(app)
                            lastMessage = "Saved. The server accepted the key. Tap \"Scan now\" to send the first scan."
                            ScanEngine.refreshVerdictsQuiet(app)
                        }
                        busy = false
                        askNotificationPermission()
                        render()
                    }
                } catch (e: ApiException) {
                    runOnUiThread {
                        lastMessage = ""
                        busy = false
                        Ui.toast(this@MainActivity, "Not saved: " + e.message)
                        render()
                    }
                }
            }
        }
        card.addView(btnKey)

        if (lastMessage.isNotEmpty()) {
            card.addView(Ui.text(this, lastMessage, 14f, Ui.BLUE).apply { setPadding(0, Ui.dp(this@MainActivity, 8), 0, 0) })
        }
        col.addView(card)

        val help = Ui.card(this, 4)
        Ui.body(
            this, help,
            "After setup: open \"Device checks\" and allow exact alarms, notifications and background activity. Without them the 10-minute scan can be late or stop.\n\n" +
                "MyGuard sends only app facts, hashes and phone settings to your server. It never sends app files, messages or your screen.",
            13f, Ui.MUTED
        )
        col.addView(help)
        return scroll
    }

    // ------------------------------------------------------------ lock screen

    private fun buildLock(): View {
        val (scroll, col) = Ui.scroll(this)
        col.addView(Ui.text(this, "MyGuard", 26f, Ui.BLUE, bold = true))
        col.addView(Ui.text(this, "Locked", 16f, Ui.TEXT, bold = true))
        val card = Ui.card(this, 12)
        if (lockError.isNotEmpty()) {
            card.addView(Ui.text(this, lockError, 14f, Ui.RED))
        }
        if (Prefs.hasPin(this)) {
            Ui.body(this, card, "Enter your PIN to open MyGuard.", 14f)
            val etPin = Ui.input(this, "PIN", password = true)
            etPin.inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
            card.addView(etPin)
            val btn = Ui.button(this, "Unlock", primary = true)
            btn.setOnClickListener {
                if (AppLock.verifyPin(this, etPin.text.toString().trim())) {
                    AppLock.unlocked = true
                    lockError = ""
                    render()
                } else {
                    lockError = "Wrong PIN."
                    render()
                }
            }
            card.addView(btn)
        } else if (Prefs.accountEmail(this).isNotEmpty()) {
            Ui.body(this, card, "Enter the password for the account \"" + Prefs.accountEmail(this) + "\". The server checks it.", 14f)
            val etPass = Ui.input(this, "Account password", password = true)
            card.addView(etPass)
            val btn = Ui.button(this, "Unlock", primary = true)
            btn.setOnClickListener {
                if (busy) return@setOnClickListener
                val pw = etPass.text.toString()
                if (pw.isEmpty()) return@setOnClickListener
                busy = true
                lockError = ""
                render()
                Bg.run {
                    val app = applicationContext
                    try {
                        val res = Api.unlock(Prefs.serverUrl(app), Prefs.deviceKey(app) ?: "", pw)
                        runOnUiThread {
                            AppLock.unlocked = true
                            Prefs.setAccountEmail(app, res.email)
                            busy = false
                            lockError = ""
                            render()
                        }
                    } catch (e: ApiException) {
                        runOnUiThread {
                            busy = false
                            lockError = e.message ?: "Could not unlock."
                            render()
                        }
                    }
                }
            }
            card.addView(btn)
        }
        Ui.body(this, card, "The app locks itself again after 3 minutes in the background.", 13f, Ui.MUTED)
        col.addView(card)
        return scroll
    }

    // -------------------------------------------------------------- main UI

    @SuppressLint("SetTextI18n") // English-only private app; UI text is plain strings.
    private fun buildMain(): View {
        val (scroll, col) = Ui.scroll(this)

        val head = LinearLayout(this)
        head.orientation = LinearLayout.HORIZONTAL
        head.gravity = Gravity.CENTER_VERTICAL
        val title = Ui.text(this, "MyGuard", 24f, Ui.BLUE, bold = true)
        val tlp = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        title.layoutParams = tlp
        head.addView(title)
        if (AppLock.hasLock(this)) {
            val lock = Button(this)
            lock.text = "Lock"
            lock.isAllCaps = false
            lock.textSize = 14f
            lock.setOnClickListener {
                AppLock.lock()
                render()
            }
            head.addView(lock)
        }
        col.addView(head)
        val account = Prefs.accountEmail(this)
        col.addView(Ui.text(this, if (account.isEmpty()) "No account on this phone (PIN lock only)" else "Account: $account", 13f, Ui.MUTED))

        // Tabs: one row that scrolls sideways.
        val tabRow = LinearLayout(this)
        tabRow.orientation = LinearLayout.HORIZONTAL
        val tabs = listOf(
            "dashboard" to "Dashboard",
            "checks" to "Device checks",
            "wifi" to "Wi-Fi guard",
            "vpn" to "VPN filter",
            "help" to "Help chat",
            "history" to "History",
            "settings" to "Settings"
        )
        for ((id, label) in tabs) {
            val b = Button(this)
            b.text = label
            b.isAllCaps = false
            b.textSize = 13f
            b.setPadding(Ui.dp(this, 12), Ui.dp(this, 6), Ui.dp(this, 12), Ui.dp(this, 6))
            val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            lp.rightMargin = Ui.dp(this, 6)
            lp.topMargin = Ui.dp(this, 8)
            b.layoutParams = lp
            if (tab == id) {
                b.setBackgroundColor(Ui.BLUE)
                b.setTextColor(Color.WHITE)
            }
            b.setOnClickListener {
                tab = id
                lockError = ""
                render()
            }
            tabRow.addView(b)
        }
        val hs = HorizontalScrollView(this)
        hs.addView(tabRow)
        col.addView(hs)

        val content = LinearLayout(this)
        content.orientation = LinearLayout.VERTICAL
        content.setPadding(0, Ui.dp(this, 4), 0, 0)
        col.addView(content)
        when (tab) {
            "checks" -> content.addView(DeviceChecks.buildContent(this) { runOnUiThread { render() } })
            "wifi" -> content.addView(WifiGuardUi.build(this) { runOnUiThread { render() } })
            "vpn" -> content.addView(VpnFilterUi.build(this, { runOnUiThread { render() } }) { prep ->
                startActivityForResult(prep, VPN_REQ)
            })
            "help" -> content.addView(HelpChat.build(this) { runOnUiThread { render() } })
            "history" -> addHistory(content)
            "settings" -> addSettings(content)
            else -> addDashboard(content)
        }
        return scroll
    }

    // ------------------------------------------------------------ dashboard

    private fun cachedState(): JSONObject? {
        val raw = Prefs.cachedState(this)
        if (raw.isEmpty()) return null
        return try {
            JSONObject(raw)
        } catch (t: Throwable) {
            null
        }
    }

    private fun addDashboard(col: LinearLayout) {
        val cached = cachedState()
        val counts = if (cached != null) Counts.from(cached.optJSONObject("counts")) else null

        val card = Ui.card(this, 8)
        Ui.cardTitle(this, card, "Status")
        val sb = StringBuilder()
        if (counts == null || counts.total == 0) {
            sb.append("Protection score: no result yet.\n")
        } else {
            val score = maxOf(0, 100 - counts.dangerous * 20 - counts.check * 5)
            sb.append("Protection score: $score / 100 (from the last server result)\n")
            sb.append("Dangerous: ${counts.dangerous} · Check: ${counts.check} · No known problem: ${counts.ok}\n")
            if (counts.pendingVt > 0) sb.append("Waiting for VirusTotal: ${counts.pendingVt}\n")
        }
        val lastScan = Prefs.lastScanAt(this)
        sb.append("Last scan sent: ").append(if (lastScan > 0) Ui.fmtAgo(lastScan) + " (" + Ui.fmtTime(lastScan) + ")" else "never").append("\n")
        val lastCheck = Prefs.lastCheckAt(this)
        sb.append("Last check on phone: ").append(if (lastCheck > 0) Ui.fmtAgo(lastCheck) else "never").append("\n")
        val waiting = Prefs.pendingCount(this)
        sb.append("Waiting to send: ").append(waiting).append(if (waiting > 0) " (offline scans)" else "").append("\n")
        val next = Prefs.nextScanAt(this)
        sb.append("Next 10-minute scan: ").append(if (next > 0) Ui.fmtTime(next) + " (" + Ui.until(next) + ")" else "scheduled soon").append("\n")
        sb.append("MyGuard version: ").append(Health.appVersion(this)).append("\n")
        if (cached != null) sb.append("Server result from: ").append(Ui.fmtAgo(Prefs.cachedAt(this))).append("\n")
        sb.append("Server: ").append(Prefs.serverUrl(this))
        card.addView(Ui.text(this, sb.toString().trimEnd(), 14f))
        if (lastMessage.isNotEmpty()) {
            card.addView(Ui.text(this, lastMessage, 14f, Ui.BLUE).apply { setPadding(0, Ui.dp(this@MainActivity, 8), 0, 0) })
        }
        val scanBtn = Ui.button(this, if (busy) "Please wait…" else "Scan now", primary = true)
        scanBtn.isEnabled = !busy
        scanBtn.setOnClickListener { scanNow() }
        card.addView(scanBtn)
        val refBtn = Ui.button(this, "Refresh from server")
        refBtn.isEnabled = !busy
        refBtn.setOnClickListener { refreshFromServer() }
        card.addView(refBtn)
        col.addView(card)

        // Sign in alerts: every sign in to the admin email. The main phone hears about them.
        val saCard = Ui.card(this, 4)
        Ui.cardTitle(this, saCard, "Sign in alerts")
        val sa = try {
            JSONArray(Prefs.signInAlerts(this))
        } catch (t: Throwable) {
            JSONArray()
        }
        if (sa.length() == 0) {
            Ui.body(this, saCard, "No admin sign in alerts yet. Alerts show here on the main phone.", 13f, Ui.MUTED)
        } else {
            var pendingCount = 0
            for (i in 0 until minOf(sa.length(), 5)) {
                val o = sa.optJSONObject(i) ?: continue
                if (o.optString("status") == "pending") pendingCount++
                val item = SignInAlert(
                    id = o.optLong("id", 0L),
                    at = o.optLong("at", 0L),
                    email = o.optString("email", ""),
                    ip = o.optString("ip", ""),
                    country = o.optString("country", ""),
                    agent = o.optString("agent", ""),
                    method = o.optString("method", "password"),
                    result = o.optString("result", ""),
                    status = o.optString("status", "")
                )
                Ui.body(this, saCard, Ui.fmtTime(item.at) + "\n" + RiskNotifier.signInAlertText(item), 14f)
            }
            if (pendingCount > 0) {
                Ui.body(this, saCard, "$pendingCount sign in(s) wait for Accept or Refuse. Open the website Alerts tab.", 13f, Ui.AMBER)
            }
            Ui.body(this, saCard, "Accept or Refuse in the website Alerts tab. No email is sent.", 13f, Ui.MUTED)
        }
        col.addView(saCard)

        // What changed
        val chCard = Ui.card(this, 4)
        Ui.cardTitle(this, chCard, "What changed in the last scan")
        val changes = try {
            JSONArray(Prefs.lastChanges(this))
        } catch (t: Throwable) {
            JSONArray()
        }
        if (changes.length() == 0) {
            Ui.body(this, chCard, if (lastScan > 0) "No change in the last sent scan." else "No scan sent yet.", 13f, Ui.MUTED)
        } else {
            for (i in 0 until minOf(changes.length(), 20)) {
                Ui.body(this, chCard, "• " + changes.optString(i), 14f)
            }
        }
        col.addView(chCard)

        // Apps
        val appsCard = Ui.card(this, 4)
        Ui.cardTitle(this, appsCard, "Apps")
        if (cached == null) {
            Ui.body(this, appsCard, "No server result yet. Tap \"Scan now\" when the phone is online.", 14f, Ui.MUTED)
        } else {
            val apps = cached.optJSONArray("apps") ?: JSONArray()
            val hidden = cached.optInt("hiddenCount", 0)
            if (hidden > 0) Ui.body(this, appsCard, "$hidden hidden app(s) are not shown here. They are still scanned and checked.", 13f, Ui.MUTED)
            if (apps.length() == 0) {
                Ui.body(this, appsCard, "The server has no apps for this phone yet. Tap \"Scan now\".", 14f, Ui.MUTED)
            }
            for (i in 0 until apps.length()) {
                val a = apps.optJSONObject(i) ?: continue
                val row = LinearLayout(this)
                row.orientation = LinearLayout.HORIZONTAL
                row.gravity = Gravity.CENTER_VERTICAL
                row.setPadding(0, Ui.dp(this, 10), 0, 0)
                row.addView(Ui.badge(this, a.optString("label")))
                val name = Ui.text(this, a.optString("name", a.optString("package")), 15f, Ui.TEXT, bold = true)
                name.setPadding(Ui.dp(this, 8), 0, 0, 0)
                row.addView(name)
                if (a.optBoolean("trusted", false)) {
                    val tr = Ui.text(this, "trusted", 11f, Ui.GREEN)
                    tr.setPadding(Ui.dp(this, 6), 0, 0, 0)
                    row.addView(tr)
                }
                appsCard.addView(row)
                val reason = a.optString("reason", "")
                if (reason.isNotEmpty()) {
                    appsCard.addView(Ui.text(this, reason, 13f, Ui.MUTED))
                }
            }
        }
        col.addView(appsCard)
    }

    private fun scanNow() {
        if (busy) return
        askNotificationPermission()
        busy = true
        lastMessage = "Scanning… The first scan can take a minute while MyGuard hashes apps."
        render()
        Bg.run {
            val out = ScanEngine.run(applicationContext, "manual", fullScan = true, forceSend = true)
            runOnUiThread {
                lastMessage = if (out.ok) out.message else "Scan problem: " + out.message
                busy = false
                render()
            }
        }
    }

    private fun refreshFromServer() {
        if (busy) return
        busy = true
        lastMessage = "Refreshing from the server…"
        render()
        Bg.run {
            val out = ScanEngine.checkVerdicts(applicationContext)
            runOnUiThread {
                lastMessage = out.message
                busy = false
                render()
            }
        }
    }

    // ------------------------------------------------------------- history

    private fun addHistory(col: LinearLayout) {
        val card = Ui.card(this, 8)
        Ui.cardTitle(this, card, "Scan history on this phone")
        Ui.body(this, card, "The last 20 scans started on this phone, sent or waiting. The full history is on the website.", 13f, Ui.MUTED)
        val arr = Prefs.history(this)
        if (arr.length() == 0) {
            Ui.body(this, card, "No scan yet.", 14f, Ui.MUTED)
        }
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val at = o.optLong("at", 0L)
            val status = if (o.optString("status") == "sent") "Sent" else "Waiting to send"
            Ui.body(this, card, Ui.fmtTime(at) + " — " + status + "\n" + o.optString("message", ""), 14f)
        }
        val waiting = Prefs.pendingCount(this)
        if (waiting > 0) Ui.body(this, card, "Waiting to send now: $waiting", 14f, Ui.AMBER)
        col.addView(card)
    }

    // ------------------------------------------------------------ settings

    private fun addSettings(col: LinearLayout) {
        val cached = cachedState()

        val server = Ui.card(this, 8)
        Ui.cardTitle(this, server, "Server and account")
        Ui.body(this, server, "Server: " + Prefs.serverUrl(this), 14f)
        Ui.body(this, server, "MyGuard version: " + Health.appVersion(this), 14f)
        val acc = Prefs.accountEmail(this)
        Ui.body(this, server, if (acc.isEmpty()) "No account is linked to this phone. The app lock uses a PIN only." else "Linked account: $acc. The app lock accepts this account's password.", 14f)
        val dev = cached?.optString("deviceName", "") ?: ""
        if (dev.isNotEmpty()) Ui.body(this, server, "Device name on the server: $dev", 14f)
        server.addView(Ui.button(this, "Sign in to server (open the website)").apply {
            setOnClickListener {
                startActivity(Intent(this@MainActivity, WebActivity::class.java))
            }
        })
        Ui.body(
            this, server,
            "This opens the MyGuard website inside the app. Sign in with your email and password. The dashboard then works inside the app too.",
            13f, Ui.MUTED
        )
        server.addView(Ui.button(this, "Reset connection (server URL and key)").apply {
            setOnClickListener {
                AlertDialog.Builder(this@MainActivity)
                    .setTitle("Reset connection?")
                    .setMessage("The app forgets the server URL and the device key on this phone. The device stays on the server until an admin disconnects it. You need a new pairing code or key to connect again.")
                    .setPositiveButton("Reset") { _, _ ->
                        Prefs.setServerUrl(applicationContext, "")
                        Prefs.setDeviceKey(applicationContext, "")
                        Prefs.setAccountEmail(applicationContext, "")
                        Prefs.setLastFingerprint(applicationContext, "")
                        AppLock.unlocked = false
                        render()
                    }
                    .setNegativeButton("Cancel", null)
                    .show()
            }
        })
        col.addView(server)

        val lock = Ui.card(this, 4)
        Ui.cardTitle(this, lock, "App lock")
        Ui.body(
            this, lock,
            "The app asks for your PIN or your account password before it opens. It locks itself again after 3 minutes in the background. Use the Lock button at the top to lock it now.",
            14f
        )
        if (Prefs.hasPin(this)) {
            Ui.body(this, lock, "PIN: set.", 14f, Ui.GREEN)
            lock.addView(Ui.button(this, "Change PIN").apply { setOnClickListener { askNewPin() } })
            lock.addView(Ui.button(this, "Remove PIN").apply {
                setOnClickListener {
                    AlertDialog.Builder(this@MainActivity)
                        .setTitle("Remove PIN?")
                        .setMessage(if (Prefs.accountEmail(this@MainActivity).isEmpty()) "There is no account on this phone. Without a PIN the app opens without a lock." else "The app lock will then ask for your account password only.")
                        .setPositiveButton("Remove") { _, _ ->
                            AppLock.removePin(applicationContext)
                            render()
                        }
                        .setNegativeButton("Cancel", null)
                        .show()
                }
            })
        } else {
            Ui.body(this, lock, "PIN: not set.", 14f, Ui.MUTED)
            lock.addView(Ui.button(this, "Set PIN", primary = true).apply { setOnClickListener { askNewPin() } })
        }
        col.addView(lock)

        val hidden = Ui.card(this, 4)
        Ui.cardTitle(this, hidden, "Hidden apps")
        Ui.body(this, hidden, "Hidden now: " + Prefs.hiddenPackages(this).size + ". Hidden apps are still scanned and checked. They are only hidden from the list, the history, the reasons and the notifications.", 14f)
        hidden.addView(Ui.button(this, "Choose hidden apps").apply {
            setOnClickListener { startActivity(Intent(this@MainActivity, HiddenAppsActivity::class.java)) }
        })
        col.addView(hidden)

        val sched = Ui.card(this, 4)
        Ui.cardTitle(this, sched, "Scan schedule")
        val next = Prefs.nextScanAt(this)
        Ui.body(
            this, sched,
            "MyGuard scans every 10 minutes in the background. This does not depend on the screen you have open. " +
                (if (next > 0) "Next scan: " + Ui.fmtTime(next) + " (" + Ui.until(next) + ")." else "Next scan: scheduled soon."),
            14f
        )
        col.addView(sched)
    }

    private fun askNewPin() {
        val input = Ui.input(this, "New PIN (4 to 12 digits)", password = true)
        input.inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
        AlertDialog.Builder(this)
            .setTitle("Set app PIN")
            .setView(input)
            .setPositiveButton("Save") { _, _ ->
                val pin = input.text.toString().trim()
                if (!AppLock.validPinFormat(pin)) {
                    Ui.toast(this, "Use 4 to 12 digits.")
                } else if (AppLock.setPin(this, pin)) {
                    Ui.toast(this, "PIN saved.")
                    render()
                } else {
                    Ui.toast(this, "Could not save the PIN in encrypted storage.")
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    // -------------------------------------------------------------- helpers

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

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == VPN_REQ) {
            if (resultCode == RESULT_OK) {
                VpnFilterService.start(this)
                window.decorView.postDelayed({ render() }, 800)
            } else {
                Ui.toast(this, "VPN permission was not given. The filter is off.")
            }
        }
    }

    companion object {
        private const val VPN_REQ = 501
    }
}
