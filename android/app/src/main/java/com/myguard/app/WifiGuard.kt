package com.myguard.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.NetworkCapabilities
import android.net.ProxyInfo
import android.util.Log

/**
 * Wi-Fi guard: a separate check from the 10-minute app scan. It runs when
 * Android tells the app the network changed (where Android allows that),
 * when the app opens, and on each regular scan.
 *
 * Android hides the Wi-Fi name and the open/closed state without location
 * permission. MyGuard does not ask for location, so it checks the gateway,
 * proxy, captive portal and DNS instead, and says so in the UI.
 */
object WifiGuard {
    data class Warning(val code: String, val text: String)

    fun check(ctx: Context): List<Warning> {
        val out = ArrayList<Warning>()
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return out
        val net = try {
            cm.activeNetwork
        } catch (t: Throwable) {
            null
        } ?: return out
        val caps = try {
            cm.getNetworkCapabilities(net)
        } catch (t: Throwable) {
            null
        } ?: return out
        if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return out
        val lp = try {
            cm.getLinkProperties(net)
        } catch (t: Throwable) {
            null
        }

        // Captive portal (a Wi-Fi that asks you to sign in on a page).
        if (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL)) {
            out.add(Warning(
                "captive_portal",
                "This Wi-Fi has a captive portal (a sign-in page). Other apps may see that page instead of the internet."
            ))
        }

        // Proxy set on this Wi-Fi.
        val proxy: ProxyInfo? = lp?.httpProxy
        if (proxy != null && !proxy.toString().contains("NONE")) {
            val host = proxy.host ?: proxy.pacFileUrl?.toString() ?: "set"
            out.add(Warning(
                "proxy",
                "A proxy is set on this Wi-Fi ($host). Your traffic goes through it."
            ))
        }

        // Odd DNS: none, loopback, link-local, many servers, or a local DNS
        // that is not the gateway (a router does not normally do that).
        val dns = lp?.dnsServers?.mapNotNull { it.hostAddress } ?: emptyList()
        val gateways = lp?.routes?.filter { it.isDefaultRoute }?.mapNotNull { it.gateway?.hostAddress } ?: emptyList()
        val odd = ArrayList<String>()
        if (dns.isEmpty()) odd.add("no DNS server is shown")
        for (d in dns) {
            if (d.startsWith("127.") || d.startsWith("169.254.") || d == "::1") odd.add("$d is a local-only address")
            else if (d.startsWith("192.168.") || d.startsWith("10.") || d.startsWith("172.")) {
                if (gateways.isNotEmpty() && gateways.none { it == d }) odd.add("$d is a local address but not the router")
            }
        }
        if (dns.size > 3) odd.add("${dns.size} DNS servers are listed")
        if (odd.isNotEmpty()) {
            out.add(Warning(
                "odd_dns",
                "Unusual DNS setting: " + odd.joinToString("; ") + "."
            ))
        }

        // New network: the gateway/DNS/proxy fingerprint is not one seen before.
        val fp = fingerprint(lp)
        val last = Prefs.wifiFingerprint(ctx)
        if (fp.isNotEmpty() && last.isNotEmpty() && fp != last) {
            out.add(Warning(
                "new_network",
                "This looks like a new Wi-Fi network (gateway or DNS changed). Android hides the Wi-Fi name without location permission."
            ))
        }
        return out
    }

    /** Short fingerprint of the network settings MyGuard can read without location. */
    fun fingerprint(lp: LinkProperties?): String {
        if (lp == null) return ""
        val gw = lp.routes?.filter { it.isDefaultRoute }?.mapNotNull { it.gateway?.hostAddress }?.sorted()?.joinToString(",") ?: ""
        val dns = lp.dnsServers.mapNotNull { it.hostAddress }.sorted().joinToString(",")
        val proxy = lp.httpProxy?.let { it.host ?: it.pacFileUrl?.toString() ?: "" } ?: ""
        if (gw.isEmpty() && dns.isEmpty()) return ""
        return "gw=$gw;dns=$dns;proxy=$proxy"
    }

    fun current(): String {
        return try {
            val cm = MyGuardApp.ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            val net = cm?.activeNetwork
            val caps = if (net != null) cm.getNetworkCapabilities(net) else null
            when {
                caps == null -> "No network."
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "On Wi-Fi"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "On mobile data"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "On Ethernet"
                else -> "On another network"
            }
        } catch (t: Throwable) {
            "Network state not readable."
        }
    }

    /** Save the fingerprint first (so a new network is not reported again) and notify. */
    fun checkAndNotify(ctx: Context): List<Warning> {
        return try {
            val warnings = check(ctx)
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            val net = cm?.activeNetwork
            val caps = if (net != null) cm?.getNetworkCapabilities(net) else null
            if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                val lp = cm?.getLinkProperties(net)
                val fp = fingerprint(lp)
                val old = Prefs.wifiFingerprint(ctx)
                if (fp.isNotEmpty()) Prefs.setWifiFingerprint(ctx, fp)
                if (old.isEmpty() && fp.isNotEmpty()) {
                    // First time on Wi-Fi: record the network, no "new network" alert.
                }
            }
            if (warnings.isNotEmpty()) {
                val key = warnings.joinToString("|") { it.code }
                if (key != Prefs.wifiLastAlert(ctx)) {
                    Prefs.setWifiLastAlert(ctx, key)
                    RiskNotifier.notifyWifi(ctx, key, warnings.joinToString("\n") { it.text })
                }
            } else if (Prefs.wifiLastAlert(ctx).isNotEmpty()) {
                Prefs.setWifiLastAlert(ctx, "")
            }
            warnings
        } catch (t: Throwable) {
            Log.w("MyGuard", "wifi guard failed", t)
            emptyList()
        }
    }
}

/** Small holder so helpers outside an Activity can reach the app context. */
object MyGuardApp {
    lateinit var ctx: Context
}

/** Manifest receiver for network changes, where Android still sends them to apps. */
class WifiChangeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.applicationContext
        MyGuardApp.ctx = app
        val pending = goAsync()
        Thread({
            try {
                WifiGuard.checkAndNotify(app)
            } catch (t: Throwable) {
                Log.w("MyGuard", "wifi change failed", t)
            } finally {
                try {
                    pending.finish()
                } catch (t: Throwable) {
                }
            }
        }, "myguard-wifi").start()
    }
}
