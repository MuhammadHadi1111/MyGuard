package com.myguard.app

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.provider.Settings
import org.json.JSONObject

/**
 * Local notifications for "Dangerous" apps that are not trusted.
 * Tapping a notification opens the uninstall screen for that app (or the App
 * info screen for a system app, which cannot be uninstalled).
 * The same alert is not shown twice.
 */
object RiskNotifier {
    private const val CHANNEL_ID = "risks"
    private const val WIFI_CHANNEL_ID = "wifi"
    private const val SIGNIN_CHANNEL_ID = "signin"

    /** One line of text about a sign-in alert, used on the phone card and in the notification. */
    fun signInAlertText(a: SignInAlert): String {
        val what = when (a.result) {
            "first_sign_in" -> "first sign in (accepted)"
            "pending" -> if (a.status == "accepted") "sign in accepted" else if (a.status == "refused") "sign in refused" else "new sign in waits for Accept or Refuse"
            "wrong_password" -> "wrong password try"
            "github" -> "GitHub backup sign in (accepted)"
            else -> a.result
        }
        val where = if (a.country.isNotEmpty()) a.ip + " (" + a.country + ")" else a.ip
        return a.email + ": " + what + " from " + where + ". " + a.agent
    }

    /**
     * Phone notification for new admin sign-in alerts. The main phone hears about
     * every sign in to the admin email. The first fetch only remembers where it is.
     * Returns how many notifications were posted.
     */
    fun notifySignInAlerts(ctx: Context, alerts: List<SignInAlert>): Int {
        if (alerts.isEmpty()) return 0
        val newest = alerts.maxOf { it.id }
        val last = Prefs.lastSignInAlertId(ctx)
        if (last == 0L) {
            Prefs.setLastSignInAlertId(ctx, newest)
            return 0
        }
        val fresh = alerts.filter { it.id > last }.sortedByDescending { it.id }.take(3)
        if (newest > last) Prefs.setLastSignInAlertId(ctx, newest)
        if (fresh.isEmpty()) return 0
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return 0
        if (!canNotify(ctx)) return 0
        val ch = NotificationChannel(
            SIGNIN_CHANNEL_ID,
            "Admin sign in alerts",
            NotificationManager.IMPORTANCE_HIGH
        )
        ch.description = "Tells the main phone about sign ins to the admin email."
        ch.enableVibration(true)
        nm.createNotificationChannel(ch)
        val open = Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        var posted = 0
        for (a in fresh) {
            val text = signInAlertText(a)
            val pi = PendingIntent.getActivity(
                ctx, 7000 + (a.id % 1000).toInt(), open,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            try {
                val notif = Notification.Builder(ctx, SIGNIN_CHANNEL_ID)
                    .setSmallIcon(android.R.drawable.stat_sys_warning)
                    .setContentTitle("MyGuard: admin sign in")
                    .setContentText(text)
                    .setStyle(Notification.BigTextStyle().bigText(text + "\nOpen the website Alerts tab to Accept or Refuse."))
                    .setAutoCancel(true)
                    .setContentIntent(pi)
                    .build()
                nm.notify(70000 + (a.id % 1000).toInt(), notif)
                posted++
            } catch (t: Throwable) {
                // Ignore a single failed notification; the next check tries again.
            }
        }
        return posted
    }

    fun canNotify(ctx: Context): Boolean {
        if (Build.VERSION.SDK_INT >= 33) {
            val granted = ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
            if (!granted) return false
        }
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return false
        return nm.areNotificationsEnabled()
    }

    /** Returns how many new notifications were posted. */
    fun notifyRisks(ctx: Context, alerts: List<Alert>): Int {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return 0
        if (!canNotify(ctx)) return 0
        ensureChannel(nm)

        val old = try {
            JSONObject(Prefs.lastNotified(ctx))
        } catch (t: Throwable) {
            JSONObject()
        }
        val now = JSONObject()
        var posted = 0

        for (a in alerts) {
            now.put(a.packageName, a.reason)
            if (old.optString(a.packageName, "") == a.reason) continue
            if (posted >= 3) continue
            try {
                nm.notify(a.packageName.hashCode(), build(ctx, a))
                posted++
            } catch (t: Throwable) {
                // Ignore a single failed notification; the next check tries again.
            }
        }
        Prefs.setLastNotified(ctx, now.toString())
        return posted
    }

    /** Wi-Fi guard warning. One notification per distinct warning text. */
    fun notifyWifi(ctx: Context, key: String, text: String): Boolean {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return false
        if (!canNotify(ctx)) return false
        val ch = NotificationChannel(WIFI_CHANNEL_ID, "Wi-Fi guard", NotificationManager.IMPORTANCE_DEFAULT)
        ch.description = "Warns when the phone joins a new or risky Wi-Fi."
        nm.createNotificationChannel(ch)
        val open = Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val pi = PendingIntent.getActivity(
            ctx, 9001, open,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        try {
            val notif = Notification.Builder(ctx, WIFI_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_sys_warning)
                .setContentTitle("MyGuard: Wi-Fi notice")
                .setContentText(text)
                .setStyle(Notification.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build()
            nm.notify(key.hashCode(), notif)
            return true
        } catch (t: Throwable) {
            return false
        }
    }

    private fun ensureChannel(nm: NotificationManager) {
        val ch = NotificationChannel(
            CHANNEL_ID,
            "Risk warnings",
            NotificationManager.IMPORTANCE_HIGH
        )
        ch.description = "Warns about apps that MyGuard labels Dangerous."
        ch.enableVibration(true)
        nm.createNotificationChannel(ch)
    }

    private fun build(ctx: Context, a: Alert): Notification {
        val details = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:${a.packageName}")
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        // Main tap: uninstall screen for a normal app; App info for a system app.
        var main = details
        if (!a.system) {
            val uninstall = Intent(
                Intent.ACTION_UNINSTALL_PACKAGE,
                Uri.parse("package:${a.packageName}")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (uninstall.resolveActivity(ctx.packageManager) != null) main = uninstall
        }

        val piMain = PendingIntent.getActivity(
            ctx, a.packageName.hashCode(), main,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val piDetails = PendingIntent.getActivity(
            ctx, a.packageName.hashCode() + 17, details,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val body = "${a.name} (${a.packageName})\n${a.reason}"
        val builder = Notification.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_warning)
            .setContentTitle("MyGuard: Dangerous app")
            .setContentText("${a.name}: ${a.reason}")
            .setStyle(Notification.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(piMain)
        if (!a.system) {
            val icon = Icon.createWithResource(ctx, android.R.drawable.ic_menu_manage)
            builder.addAction(
                Notification.Action.Builder(icon, "App settings", piDetails).build()
            )
        }
        return builder.build()
    }
}
