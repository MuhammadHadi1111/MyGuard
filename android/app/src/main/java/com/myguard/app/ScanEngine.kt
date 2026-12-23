package com.myguard.app

import android.content.Context
import android.util.Log
import kotlinx.coroutines.*
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicBoolean

class ScanEngine(private val ctx: Context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val running = AtomicBoolean(false)

    @Volatile var lastFlushError: String? = null
    @Volatile var lastFlushOkAt: Long = 0L

    fun start() {
        scope.launch {
            while (isActive) {
                try {
                    run()
                } catch (t: Throwable) {
                    Log.w("ScanEngine", "run failed", t)
                }
                delay(15_000)
            }
        }
    }

    fun stop() {
        scope.cancel()
    }

    suspend fun run() {
        val pending = PendingScans.count(ctx)
        val lastSent = Prefs.lastScanSent(ctx)
        val lastSentText = if (lastSent == 0L) "never" else formatAge(System.currentTimeMillis() - lastSent)
        val msg = when {
            pending > 0 && lastFlushError != null ->
                "Server refused the scan: $lastFlushError (waiting to send: $pending)"
            pending > 0 -> "Waiting to send: $pending. Last scan sent: $lastSentText."
            else -> "Last scan sent: $lastSentText."
        }
        // push to UI via broadcast
        ctx.sendBroadcast(android.content.Intent("com.myguard.SCAN_STATUS").putExtra("msg", msg))
        flushPending()
    }

    private suspend fun flushPending() {
        while (PendingScans.count(ctx) > 0) {
            val (id, json) = PendingScans.peek(ctx) ?: break
            try {
                val res = Api.scan(ctx, json)
                PendingScans.remove(ctx, id)
                lastFlushError = null
                lastFlushOkAt = System.currentTimeMillis()
                Prefs.setLastScanSent(ctx, lastFlushOkAt)
            } catch (e: ApiException) {
                if (e.status == 400) {
                    // Keep the scan in the queue and surface the server's real reason.
                    lastFlushError = e.message
                    break
                }
                // network / other error: leave queued
                lastFlushError = e.message
                break
            } catch (e: Throwable) {
                lastFlushError = e.message ?: "network error"
                break
            }
        }
        if (PendingScans.count(ctx) == 0) {
            lastFlushError = null
        }
    }

    private fun formatAge(ms: Long): String {
        val s = ms / 1000
        return when {
            s < 60 -> "${s}s ago"
            s < 3600 -> "${s / 60}m ago"
            else -> "${s / 3600}h ago"
        }
    }
}
