package com.myguard.app

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** The fixed local guide. Same questions and answers as the server guide. Works offline. */
object LocalGuide {
    private data class Entry(val keywords: List<String>, val answer: String)

    private val entries = listOf(
        Entry(listOf("setup", "set", "start", "first", "install", "connect"),
            "Install the MyGuard APK from GitHub Actions (Build Android APK). Open the app. Type your server address and the pairing code or device key from the website. Tap \"Save and test\". Then open \"Device checks\" and allow alarms, notifications and background activity."),
        Entry(listOf("new", "phone", "pair", "pairing", "code", "connect", "device", "another"),
            "On the website, open the Devices tab. Type a name and pick the account for the phone. Tap \"Connect a new device\". Type the short pairing code in the MyGuard app on that phone. The code works one time and for 15 minutes."),
        Entry(listOf("key", "device", "token"),
            "The device key is made on the website (Devices tab, \"New device key\") and shown one time only. Paste it into the app first-run screen. The server keeps only a hash of the key."),
        Entry(listOf("login", "sign", "website", "password", "account", "web"),
            "Type your email and password on the login page. There is no self sign up: an admin makes user accounts in the admin panel. The two admin emails choose their own password on the first sign in. Every admin sign in shows as an alert, and a new one waits for Accept or Refuse."),
        Entry(listOf("forgot", "reset", "password", "change", "locked"),
            "An admin must reset the password in the website Users tab. Tap \"Reset password\", type a new password, and give it to the user. All old logins of that user stop working."),
        Entry(listOf("scan", "late", "stop", "alarm", "battery", "background", "coloros", "10"),
            "ColorOS stops apps in the background. Open Device checks in the app and do three steps: allow exact alarms, allow auto-launch and background activity, and turn off battery optimization for MyGuard. Without them the 10-minute scan can be late or stop."),
        Entry(listOf("label", "dangerous", "check", "ok", "mean", "color", "green", "red", "yellow"),
            "Dangerous (red): VirusTotal flags the file as malicious, or the app came from outside the Play Store and can read SMS, use accessibility or is a device admin. Check (yellow): some risk sign, or VirusTotal has not checked the app yet. No known problem (green): VirusTotal found nothing and there are no risk signs."),
        Entry(listOf("queue", "virustotal", "waiting", "slow", "virus"),
            "The free VirusTotal service allows 4 lookups per minute. New apps wait in a queue and the label changes by itself when the result comes. If the server has no VirusTotal key, every app stays Check."),
        Entry(listOf("hidden", "hide", "secret", "switch"),
            "In the app, open Settings > Hidden apps and turn on the apps you want to hide. Hidden apps are still scanned and checked. They are only hidden from the dashboard list, the history, the reasons and the notifications."),
        Entry(listOf("lock", "pin", "password", "auto", "privacy"),
            "The app asks for your account password, or a PIN that you set in Settings. You can tap \"Lock\" any time. The app locks itself again after a few minutes in the background."),
        Entry(listOf("wifi", "wi-fi", "network", "dns", "proxy", "portal"),
            "The Wi-Fi guard checks the network for a proxy, a captive portal, odd DNS servers and a network it has not seen before. Android hides the Wi-Fi name and whether it is open without location permission, so MyGuard says so instead of guessing."),
        Entry(listOf("vpn", "filter", "block", "network", "internet"),
            "The VPN filter blocks the apps you pick from using the internet. Android shows a key icon and only one VPN can run at a time. It cannot stop a hacker and cannot see other devices on your Wi-Fi. Turn on another VPN and MyGuard stops blocking."),
        Entry(listOf("cannot", "can", "limit", "limits", "certificate", "arp", "root"),
            "Android does not let a normal app list added user certificates or the full Wi-Fi device list. MyGuard does not guess. It tells you where to look by hand. Read the limits card in Device checks."),
        Entry(listOf("offline", "internet", "connection", "send", "waiting"),
            "Yes. Scans run with no connection. Results are stored on the phone and sent by themselves when the connection returns. The dashboard shows how many scans wait to be sent."),
        Entry(listOf("website", "dashboard", "link", "sign", "server"),
            "In the app, open Settings > Sign in to server. The website opens inside the app. Sign in with your email and password. The dashboard then works inside the app too."),
        Entry(listOf("trust", "trusted", "notification", "ignore"),
            "Tap \"Trust\" on an app in the website dashboard. The label stays the same, but the app will not send a notification again. Tap \"Untrust\" to undo it.")
    )

    fun answer(question: String): String {
        val q = question.lowercase()
        val words = q.split(Regex("[^a-z0-9-]+")).filter { it.length >= 3 }
        var best: Entry? = null
        var bestScore = 0
        for (e in entries) {
            var score = 0
            for (k in e.keywords) {
                if (q.contains(k)) score += 2
                for (w in words) if (w == k) score += 1
            }
            if (score > bestScore) {
                bestScore = score
                best = e
            }
        }
        if (best != null && bestScore >= 2) return best.answer
        return "I could not find this in the local guide. Try shorter words, for example \"setup\", \"pairing code\", \"hidden apps\", \"Wi-Fi guard\", \"VPN filter\", \"app lock\", \"queue\" or \"password\".\n\nThe built-in guide always works offline. For free-form answers, the server needs a chat model key (GROQ_API_KEY or GEMINI_API_KEY)."
    }
}

/** Help chat screen for the app. Uses POST /api/help; falls back to the local guide offline. */
object HelpChat {
    data class Msg(val text: String, val me: Boolean, val src: String = "")

    val messages = ArrayList<Msg>()
    private var busy = false

    fun build(activity: Activity, rebuild: () -> Unit): View {
        val (scroll, col) = Ui.scroll(activity)
        col.addView(Ui.text(activity, "Help chat", 24f, Ui.BLUE, bold = true))

        val note = Ui.card(activity, 8)
        Ui.body(
            activity, note,
            "Simple answers about setup and how to use MyGuard. The built-in guide always works offline. AI answers need the server key (GROQ_API_KEY or GEMINI_API_KEY), which is set on the server only.",
            13f, Ui.MUTED
        )
        col.addView(note)

        val chatCard = Ui.card(activity, 4)
        if (messages.isEmpty()) {
            Ui.body(activity, chatCard, "Ask a question in simple English, for example: How do I connect a new phone? Why do scans stop? What do the labels mean?", 13f, Ui.MUTED)
        }
        for (m in messages) {
            val b = TextView(activity)
            b.text = if (m.src.isEmpty()) m.text else m.text + "\n\n(" + m.src + ")"
            b.textSize = 14f
            b.setTextColor(if (m.me) Color.WHITE else Ui.TEXT)
            b.setLineSpacing(0f, 1.15f)
            b.setPadding(Ui.dp(activity, 10), Ui.dp(activity, 8), Ui.dp(activity, 10), Ui.dp(activity, 8))
            b.background = Ui.round(if (m.me) Ui.BLUE else Ui.BG, Ui.dp(activity, 12), Ui.dp(activity, 1))
            val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            lp.topMargin = Ui.dp(activity, 8)
            b.layoutParams = lp
            chatCard.addView(b)
        }
        col.addView(chatCard)

        val input = EditText(activity)
        input.hint = "Type your question"
        input.textSize = 15f
        input.isSingleLine = true
        input.setTextColor(Ui.TEXT)
        input.setHintTextColor(Ui.MUTED)
        input.background = Ui.round(Ui.CARD, Ui.dp(activity, 8), Ui.dp(activity, 1))
        input.setPadding(Ui.dp(activity, 10), Ui.dp(activity, 8), Ui.dp(activity, 10), Ui.dp(activity, 8))
        input.inputType = InputType.TYPE_CLASS_TEXT
        col.addView(input)
        val send = Ui.button(activity, if (busy) "Please wait…" else "Ask", primary = true)
        send.isEnabled = !busy
        send.setOnClickListener {
            val q = input.text.toString().trim()
            if (q.isEmpty() || busy) return@setOnClickListener
            input.setText("")
            messages.add(Msg(q, true))
            busy = true
            rebuild()
            Bg.run {
                val app = activity.applicationContext
                var answer: String
                var src: String
                if (Prefs.setupDone(app)) {
                    try {
                        val res = Api.help(Prefs.serverUrl(app), Prefs.deviceKey(app) ?: "", q)
                        answer = res.answer
                        src = when {
                            res.source == "ai" -> "From the AI model on your server."
                            res.aiConfigured -> "From the built-in guide (the model did not answer)."
                            else -> "From the built-in guide. AI answers need the server key (set on the server)."
                        }
                    } catch (e: Throwable) {
                        answer = LocalGuide.answer(q)
                        src = "Offline: answer from the built-in guide."
                    }
                } else {
                    answer = LocalGuide.answer(q)
                    src = "From the built-in guide (not connected to a server yet)."
                }
                busy = false
                messages.add(Msg(answer, false, src))
                if (messages.size > 30) messages.subList(0, messages.size - 30).clear()
                activity.runOnUiThread { rebuild() }
            }
        }
        col.addView(send)
        return scroll
    }
}

/** Stand-alone screen wrapper. */
class HelpChatActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        render()
    }

    private fun render() {
        setContentView(HelpChat.build(this) { runOnUiThread { render() } })
    }
}
