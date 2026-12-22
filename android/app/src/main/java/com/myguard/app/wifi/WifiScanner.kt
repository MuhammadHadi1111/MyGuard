package com.myguard.app.wifi

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.Socket
import java.util.Collections
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * Optional feature, kept in its own package so it is easy to drop.
 *
 * What it can do without root:
 *  - show the phone's own network info (IP, prefix, gateway, DNS) from LinkProperties
 *  - probe each address on the local subnet with short TCP connects to common ports
 *
 * What it cannot do (Android limits):
 *  - read the ARP table (blocked for normal apps since Android 10)
 *  - get MAC addresses, host names or a device list from the router
 *  - read the Wi-Fi SSID/BSSID without location permission (not requested)
 */
data class OwnNetwork(
    val onWifi: Boolean,
    val interfaceName: String?,
    val ipv4: String?,
    val prefix: Int?,
    val gateway: String?,
    val dns: List<String>,
    val note: String
)

data class ProbeResult(
    val found: List<String>,
    val probed: Int,
    val skipped: Int
)

object WifiScanner {
    private val PROBE_PORTS = intArrayOf(80, 443, 22, 445, 8080, 554, 53)
    private const val MAX_HOSTS = 1022
    private const val CONNECT_TIMEOUT_MS = 250
    private const val WORKERS = 32

    fun ownNetwork(ctx: Context): OwnNetwork? {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return null
        val network = cm.activeNetwork ?: return null
        val lp = cm.getLinkProperties(network) ?: return null
        val caps = cm.getNetworkCapabilities(network)
        val onWifi = caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true

        var ipv4: String? = null
        var prefix: Int? = null
        for (la in lp.linkAddresses) {
            val addr = la.address
            if (addr is Inet4Address) {
                ipv4 = addr.hostAddress
                prefix = la.prefixLength
            }
        }
        var gateway: String? = null
        for (r in lp.routes) {
            if (r.isDefaultRoute && r.gateway is Inet4Address) {
                gateway = r.gateway?.hostAddress
            }
        }
        val dns = lp.dnsServers.mapNotNull { it.hostAddress }.filter { !it.contains(":") }

        val note = if (!onWifi) {
            "The phone is not on Wi-Fi now. Connect to Wi-Fi and open this screen again."
        } else {
            "Wi-Fi name (SSID), BSSID and your Wi-Fi MAC address are not shown. Android needs location permission for them. MyGuard does not ask for location."
        }
        return OwnNetwork(onWifi, lp.interfaceName, ipv4, prefix, gateway, dns, note)
    }

    fun probe(own: OwnNetwork, cancelled: () -> Boolean, onProgress: (done: Int, total: Int) -> Unit): ProbeResult {
        if (!own.onWifi) return ProbeResult(emptyList(), 0, 0)
        val ip = own.ipv4 ?: return ProbeResult(emptyList(), 0, 0)
        val prefix = own.prefix ?: return ProbeResult(emptyList(), 0, 0)
        if (prefix !in 1..30) return ProbeResult(emptyList(), 0, 0)

        val ipL = ipv4ToLong(ip) ?: return ProbeResult(emptyList(), 0, 0)
        val mask = ((1L shl prefix) - 1) shl (32 - prefix)
        val net = ipL and mask
        val bcast = net or (mask.inv() and 0xffffffffL)
        val totalHosts = bcast - net - 1
        if (totalHosts <= 0) return ProbeResult(emptyList(), 0, 0)

        val limit = minOf(totalHosts, MAX_HOSTS.toLong()).toInt()
        val skipped = (totalHosts - limit).toInt()
        val hosts = ArrayList<String>(limit)
        var h = net + 1
        while (h < bcast && hosts.size < limit) {
            if (h != ipL) hosts.add(longToIp(h))
            h++
        }
        // Probe the gateway first: it almost always answers.
        val gw = own.gateway
        if (gw != null && hosts.remove(gw)) hosts.add(0, gw)

        val found: MutableList<String> = Collections.synchronizedList(ArrayList<String>())
        val done = AtomicInteger(0)
        val total = hosts.size
        val pool = Executors.newFixedThreadPool(WORKERS)
        for (host in hosts) {
            pool.execute {
                try {
                    if (!cancelled() && reachable(host)) found.add(host)
                } finally {
                    val d = done.incrementAndGet()
                    if (d % 16 == 0 || d == total) {
                        try {
                            onProgress(d, total)
                        } catch (t: Throwable) {
                        }
                    }
                }
            }
        }
        pool.shutdown()
        try {
            pool.awaitTermination(120, TimeUnit.SECONDS)
        } catch (t: InterruptedException) {
            Thread.currentThread().interrupt()
        }
        val sorted = found.toList().sortedBy { ipv4ToLong(it) ?: 0L }
        return ProbeResult(sorted, total, skipped)
    }

    /** True when a TCP connection to one of a few common ports succeeds. */
    private fun reachable(host: String): Boolean {
        for (port in PROBE_PORTS) {
            val s = Socket()
            try {
                s.connect(InetSocketAddress(host, port), CONNECT_TIMEOUT_MS)
                return true
            } catch (t: Throwable) {
                // Port closed, filtered, or host down: try the next port.
            } finally {
                try {
                    s.close()
                } catch (t: Throwable) {
                }
            }
        }
        return false
    }

    private fun ipv4ToLong(ip: String): Long? {
        val parts = ip.split(".")
        if (parts.size != 4) return null
        var v = 0L
        for (p in parts) {
            val n = p.toIntOrNull() ?: return null
            if (n !in 0..255) return null
            v = (v shl 8) or n.toLong()
        }
        return v
    }

    private fun longToIp(v: Long): String {
        return "${(v shr 24) and 255}.${(v shr 16) and 255}.${(v shr 8) and 255}.${v and 255}"
    }
}
