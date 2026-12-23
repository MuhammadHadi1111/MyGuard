package com.myguard.app

import android.app.Activity
import android.os.Bundle
import android.view.View
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Hidden apps: pick apps from the installed list. Hidden apps are still
 * scanned and checked. They are only hidden from the dashboard list, the
 * history, the reasons and the notifications (on the phone and on the website).
 */
class HiddenAppsActivity : Activity() {
    private var listCol: LinearLayout? = null
    private var info: TextView? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        MyGuardApp.ctx = applicationContext
        render()
    }

    private fun render() {
        val (scroll, col) = Ui.scroll(this)
        col.addView(Ui.text(this, "Hidden apps", 24f, Ui.BLUE, bold = true))

        val note = Ui.card(this, 8)
        Ui.body(
            this, note,
            "Turn on the apps you want to hide. Hidden apps are still scanned and checked. They are only hidden from the dashboard app list, the history, the reasons shown and the notifications. The website hides them too.\n\n" +
                "The change is sent to the server on the next scan (MyGuard sends one right after you change this list).",
            13f, Ui.MUTED
        )
        info = Ui.text(this, "Hidden now: " + Prefs.hiddenPackages(this).size, 14f, Ui.TEXT, bold = true)
        info?.setPadding(0, Ui.dp(this, 8), 0, 0)
        note.addView(info)
        note.addView(Ui.button(this, "Scan now (send the change)").apply {
            setOnClickListener {
                Ui.toast(this@HiddenAppsActivity, "Sending…")
                Bg.run {
                    val out = ScanEngine.run(applicationContext, "hidden", fullScan = false, forceSend = true)
                    runOnUiThread { Ui.toast(this@HiddenAppsActivity, out.message) }
                }
            }
        })
        col.addView(note)

        val card = Ui.card(this, 4)
        Ui.cardTitle(this, card, "Installed apps")
        val inner = LinearLayout(this)
        inner.orientation = LinearLayout.VERTICAL
        card.addView(inner)
        listCol = inner
        fillList()
        col.addView(card)
        setContentView(scroll)
    }

    private fun fillList() {
        val inner = listCol ?: return
        inner.removeAllViews()
        info?.text = "Hidden now: " + Prefs.hiddenPackages(this).size
        val pm = packageManager
        val apps = try {
            pm.getInstalledPackages(0)
                .filter { it.packageName != packageName }
                .map { p ->
                    val ai = p.applicationInfo
                    val label = if (ai != null) pm.getApplicationLabel(ai).toString() else p.packageName
                    Pair(label, p.packageName)
                }
                .sortedBy { it.first.lowercase() }
        } catch (t: Throwable) {
            emptyList()
        }
        val hidden = Prefs.hiddenPackages(this)
        for ((label, pkg) in apps) {
            val cb = CheckBox(this)
            cb.text = label
            cb.textSize = 15f
            cb.setTextColor(Ui.TEXT)
            cb.isChecked = hidden.contains(pkg)
            cb.setOnCheckedChangeListener { _, checked ->
                val set = Prefs.hiddenPackages(this).toMutableSet()
                if (checked) set.add(pkg) else set.remove(pkg)
                Prefs.setHiddenPackages(this, set)
                info?.text = "Hidden now: " + set.size
            }
            inner.addView(cb)
        }
        if (apps.isEmpty()) {
            inner.addView(Ui.text(this, "Could not read the installed app list.", 14f, Ui.MUTED))
        }
    }
}

/** Simple WebView screen: open the MyGuard website inside the app and sign in. */
class WebActivity : Activity() {
    private var web: android.webkit.WebView? = null

    @Suppress("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val base = Prefs.serverUrl(this)
        if (base.isEmpty()) {
            Ui.toast(this, "Connect this phone to the server first.")
            finish()
            return
        }
        val w = android.webkit.WebView(this)
        w.settings.javaScriptEnabled = true
        w.settings.domStorageEnabled = true
        w.webViewClient = android.webkit.WebViewClient()
        android.webkit.CookieManager.getInstance().setAcceptCookie(true)
        web = w
        setContentView(w)
        w.loadUrl(base + "/login")
    }

    override fun onBackPressed() {
        val w = web
        if (w != null && w.canGoBack()) w.goBack() else super.onBackPressed()
    }
}
