package com.myguard.app

import android.util.Log
import java.util.concurrent.Executors

/** One background thread for all work. No extra libraries. */
object Bg {
    private val exec = Executors.newSingleThreadExecutor { r ->
        Thread(r, "myguard-bg").apply { isDaemon = true }
    }

    fun run(task: () -> Unit) {
        exec.execute {
            try {
                task()
            } catch (t: Throwable) {
                Log.e("MyGuard", "Background task failed", t)
            }
        }
    }
}
