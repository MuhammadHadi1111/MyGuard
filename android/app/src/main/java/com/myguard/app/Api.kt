package com.myguard.app

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class ApiException(message: String, val status: Int = 0) : Exception(message)

data class Alert(
    val packageName: String,
    val name: String,
    val reason: String,
    val system: Boolean
)

data class ScanResponse(
    val scanId: Long,
    val serverTime: Long,
    val alerts: List<Alert>,
    val pendingVt: Int,
    val vtConfigured: Boolean
)

data class VerdictsResponse(
    val alerts: List<Alert>,
    val pendingVt: Int,
    val lastScanAt: Long,
    val vtConfigured: Boolean
)

object Api {
    private const val CONNECT_TIMEOUT_MS = 15_000
    private const val READ_TIMEOUT_MS = 30_000

    /**
     * Accepts "https://host", "host" (becomes https) or a local test URL.
     * Plain http is allowed only for local test addresses.
     */
    fun normalizeBaseUrl(raw: String): String? {
        var u = raw.trim()
        if (u.isEmpty()) return null
        if (u.contains(" ")) return null
        if (!u.startsWith("https://") && !u.startsWith("http://")) u = "https://$u"
        u = u.trimEnd('/')
        if (u.length > 300) return null
        if (u.startsWith("http://")) {
            val rest = u.removePrefix("http://")
            val host = rest.substringBefore('/').substringBefore(':')
            val local = host == "localhost" || host == "127.0.0.1" || host == "10.0.2.2" ||
                host.startsWith("192.168.") || host.startsWith("10.")
            if (!local) return null
        }
        return u
    }

    fun verdicts(baseUrl: String, key: String): VerdictsResponse {
        val obj = request("GET", "$baseUrl/api/verdicts", key, null)
        return VerdictsResponse(
            alerts = parseAlerts(obj.optJSONArray("alerts")),
            pendingVt = obj.optInt("pendingVt", 0),
            lastScanAt = obj.optLong("lastScanAt", 0L),
            vtConfigured = obj.optBoolean("vtConfigured", false)
        )
    }

    fun sendScan(baseUrl: String, key: String, body: String): ScanResponse {
        val obj = request("POST", "$baseUrl/api/scan", key, body)
        return ScanResponse(
            scanId = obj.optLong("scanId", 0L),
            serverTime = obj.optLong("serverTime", 0L),
            alerts = parseAlerts(obj.optJSONArray("alerts")),
            pendingVt = obj.optInt("pendingVt", 0),
            vtConfigured = obj.optBoolean("vtConfigured", false)
        )
    }

    private fun parseAlerts(arr: JSONArray?): List<Alert> {
        if (arr == null) return emptyList()
        val out = ArrayList<Alert>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val pkg = o.optString("package", "")
            if (pkg.isEmpty()) continue
            out.add(
                Alert(
                    packageName = pkg,
                    name = o.optString("name", pkg),
                    reason = o.optString("reason", ""),
                    system = o.optBoolean("system", false)
                )
            )
        }
        return out
    }

    private fun request(method: String, url: String, key: String, body: String?): JSONObject {
        var conn: HttpURLConnection? = null
        try {
            conn = (URL(url).openConnection() as HttpURLConnection)
            conn.requestMethod = method
            conn.connectTimeout = CONNECT_TIMEOUT_MS
            conn.readTimeout = READ_TIMEOUT_MS
            conn.useCaches = false
            conn.instanceFollowRedirects = false
            conn.setRequestProperty("X-Device-Key", key)
            conn.setRequestProperty("Accept", "application/json")
            conn.setRequestProperty("User-Agent", "MyGuard-Android")
            if (body != null) {
                val bytes = body.toByteArray(Charsets.UTF_8)
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                conn.setFixedLengthStreamingMode(bytes.size)
                conn.outputStream.use { it.write(bytes) }
            }
            val code = conn.responseCode
            val text: String
            if (code in 200..299) {
                text = conn.inputStream.use { it.readBytes().toString(Charsets.UTF_8) }
            } else {
                text = conn.errorStream?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
            }
            if (code !in 200..299) {
                val msg = try {
                    JSONObject(text).optString("error", "")
                } catch (t: Throwable) {
                    ""
                }
                throw ApiException(if (msg.isNotEmpty()) msg else "The server answered with code $code.", code)
            }
            return try {
                JSONObject(text)
            } catch (t: Throwable) {
                throw ApiException("The server sent an answer that MyGuard cannot read.", code)
            }
        } catch (e: ApiException) {
            throw e
        } catch (t: Throwable) {
            val detail = t.message ?: t.javaClass.simpleName
            throw ApiException("Cannot reach the server. Check the URL and your internet connection. ($detail)")
        } finally {
            conn?.disconnect()
        }
    }
}
