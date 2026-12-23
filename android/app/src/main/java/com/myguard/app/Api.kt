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

data class VerdictApp(
    val packageName: String,
    val name: String,
    val label: String,
    val reason: String,
    val trusted: Boolean
)

data class Counts(
    val dangerous: Int = 0,
    val check: Int = 0,
    val ok: Int = 0,
    val trusted: Int = 0,
    val total: Int = 0,
    val pendingVt: Int = 0
) {
    fun toJson(): JSONObject = JSONObject()
        .put("dangerous", dangerous).put("check", check).put("ok", ok)
        .put("trusted", trusted).put("total", total).put("pendingVt", pendingVt)

    companion object {
        fun from(o: JSONObject?): Counts {
            if (o == null) return Counts()
            return Counts(
                dangerous = o.optInt("dangerous", 0),
                check = o.optInt("check", 0),
                ok = o.optInt("ok", 0),
                trusted = o.optInt("trusted", 0),
                total = o.optInt("total", 0),
                pendingVt = o.optInt("pendingVt", 0)
            )
        }
    }
}

data class ScanResponse(
    val scanId: Long,
    val serverTime: Long,
    val alerts: List<Alert>,
    val pendingVt: Int,
    val vtConfigured: Boolean,
    val counts: Counts,
    val changes: List<String>
)

/** One sign in to an admin email (or a wrong password try). No email is sent for these. */
data class SignInAlert(
    val id: Long,
    val at: Long,
    val email: String,
    val ip: String,
    val country: String,
    val agent: String,
    val method: String,
    val result: String,
    val status: String
)

data class VerdictsResponse(
    val alerts: List<Alert>,
    val apps: List<VerdictApp>,
    val counts: Counts,
    val pendingVt: Int,
    val lastScanAt: Long,
    val vtConfigured: Boolean,
    val hiddenCount: Int,
    val accountEmail: String,
    val deviceName: String,
    val signInAlerts: List<SignInAlert>
)

data class PairResponse(
    val key: String,
    val deviceName: String,
    val accountEmail: String
)

data class UnlockResponse(
    val email: String,
    val token: String
)

data class HelpResponse(
    val answer: String,
    val source: String,
    val aiConfigured: Boolean
)

object Api {
    private const val CONNECT_TIMEOUT_MS = 8_000
    private const val READ_TIMEOUT_MS = 20_000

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
            apps = parseApps(obj.optJSONArray("apps")),
            counts = Counts.from(obj.optJSONObject("counts")),
            pendingVt = obj.optInt("pendingVt", 0),
            lastScanAt = obj.optLong("lastScanAt", 0L),
            vtConfigured = obj.optBoolean("vtConfigured", false),
            hiddenCount = obj.optInt("hiddenCount", 0),
            accountEmail = accountEmailOf(obj.optJSONObject("account")),
            deviceName = obj.optString("deviceName", ""),
            signInAlerts = parseSignInAlerts(obj.optJSONArray("signInAlerts"))
        )
    }

    /** The account is shown by email. Old servers send only "username". */
    private fun accountEmailOf(o: JSONObject?): String {
        if (o == null) return ""
        val mail = o.optString("email", "")
        return if (mail.isNotEmpty()) mail else o.optString("username", "")
    }

    private fun parseSignInAlerts(arr: JSONArray?): List<SignInAlert> {
        if (arr == null) return emptyList()
        val out = ArrayList<SignInAlert>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val id = o.optLong("id", 0L)
            if (id <= 0L) continue
            out.add(
                SignInAlert(
                    id = id,
                    at = o.optLong("at", 0L),
                    email = o.optString("email", ""),
                    ip = o.optString("ip", ""),
                    country = o.optString("country", ""),
                    agent = o.optString("agent", ""),
                    method = o.optString("method", "password"),
                    result = o.optString("result", ""),
                    status = o.optString("status", "")
                )
            )
        }
        return out
    }

    fun sendScan(baseUrl: String, key: String, body: String): ScanResponse {
        val obj = request("POST", "$baseUrl/api/scan", key, body)
        return ScanResponse(
            scanId = obj.optLong("scanId", 0L),
            serverTime = obj.optLong("serverTime", 0L),
            alerts = parseAlerts(obj.optJSONArray("alerts")),
            pendingVt = obj.optInt("pendingVt", 0),
            vtConfigured = obj.optBoolean("vtConfigured", false),
            counts = Counts.from(obj.optJSONObject("counts")),
            changes = parseChangeTexts(obj.optJSONArray("changes"))
        )
    }

    /** First-run: the phone sends the pairing code from the website and gets its device key. */
    fun pair(baseUrl: String, code: String): PairResponse {
        val obj = request("POST", "$baseUrl/api/pair", null, JSONObject().put("code", code).toString())
        return PairResponse(
            key = obj.optString("key", ""),
            deviceName = obj.optString("deviceName", ""),
            accountEmail = accountEmailOf(obj.optJSONObject("account"))
        )
    }

    /** App lock: check the linked account password on the server. */
    fun unlock(baseUrl: String, key: String, password: String): UnlockResponse {
        val obj = request("POST", "$baseUrl/api/device/unlock", key, JSONObject().put("password", password).toString())
        return UnlockResponse(
            email = obj.optString("email", "").ifEmpty { obj.optString("username", "") },
            token = obj.optString("token", "")
        )
    }

    fun help(baseUrl: String, key: String, question: String): HelpResponse {
        val obj = request("POST", "$baseUrl/api/help", key, JSONObject().put("question", question).toString())
        return HelpResponse(
            answer = obj.optString("answer", ""),
            source = obj.optString("source", "guide"),
            aiConfigured = obj.optBoolean("aiConfigured", false)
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

    private fun parseApps(arr: JSONArray?): List<VerdictApp> {
        if (arr == null) return emptyList()
        val out = ArrayList<VerdictApp>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val pkg = o.optString("package", "")
            if (pkg.isEmpty()) continue
            out.add(
                VerdictApp(
                    packageName = pkg,
                    name = o.optString("name", pkg),
                    label = o.optString("label", "check"),
                    reason = o.optString("reason", ""),
                    trusted = o.optBoolean("trusted", false)
                )
            )
        }
        return out
    }

    private fun parseChangeTexts(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        val out = ArrayList<String>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val type = o.optString("type", "")
            val name = o.optString("name", o.optString("package", ""))
            val from = o.optString("from", "")
            val to = o.optString("to", "")
            val text = when (type) {
                "added" -> "New app: $name" + (if (to.isNotEmpty()) " (${Ui.labelName(to)})" else "")
                "removed" -> "Removed: $name"
                "updated" -> "Updated: $name" + (if (from.isNotEmpty()) " ($from -> $to)" else "")
                "label" -> "Label changed: $name (${Ui.labelName(from)} -> ${Ui.labelName(to)})"
                else -> ""
            }
            if (text.isNotEmpty()) out.add(text)
        }
        return out
    }

    private fun request(method: String, url: String, key: String?, body: String?): JSONObject {
        var conn: HttpURLConnection? = null
        try {
            conn = (URL(url).openConnection() as HttpURLConnection)
            conn.requestMethod = method
            conn.connectTimeout = CONNECT_TIMEOUT_MS
            conn.readTimeout = READ_TIMEOUT_MS
            conn.useCaches = false
            conn.instanceFollowRedirects = false
            if (key != null) conn.setRequestProperty("X-Device-Key", key)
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
            throw ApiException("Cannot reach the server. Check the URL and your internet connection. ($detail)", 0)
        } finally {
            conn?.disconnect()
        }
    }
}
