package com.myguard.app

import android.Manifest
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.AppOpsManager
import android.app.KeyguardManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.view.accessibility.AccessibilityManager
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest

data class DeviceFacts(
    val model: String,
    val manufacturer: String,
    val android: String,
    val sdk: Int,
    val securityPatch: String?,
    val screenLock: Boolean?,
    val usbDebugging: Boolean?,
    val privateDns: String?,
    /** Android does not let an app list added user certificates. Always false. */
    val userCertsKnown: Boolean = false
)

data class AppFacts(
    val packageName: String,
    val label: String,
    val versionName: String,
    val versionCode: Long,
    val sha256: String?,
    val system: Boolean,
    val installer: String?,
    val firstInstall: Long,
    val lastUpdate: Long,
    val sms: Boolean,
    val accessibility: Boolean,
    val deviceAdmin: Boolean,
    val notificationListener: Boolean,
    val overlay: Boolean,
    val permissions: List<String>
)

data class CollectResult(
    val device: DeviceFacts,
    val apps: List<AppFacts>,
    /** How many APKs were read and hashed in this scan. */
    val hashedNow: Int
)

/**
 * Reads what Android allows a normal app to read. No root, no ADB.
 * APK files are hashed only when the app is new or changed (version or update
 * time). Other apps' APK files are readable on Android without root.
 */
object Collector {
    private val NOTABLE_PERMS = listOf(
        Manifest.permission.READ_SMS,
        Manifest.permission.RECEIVE_SMS,
        Manifest.permission.SEND_SMS,
        Manifest.permission.READ_CALL_LOG,
        Manifest.permission.READ_CONTACTS,
        Manifest.permission.ACCESS_FINE_LOCATION,
        Manifest.permission.RECORD_AUDIO,
        Manifest.permission.CAMERA
    )

    fun collectDevice(ctx: Context): DeviceFacts {
        val cr = ctx.contentResolver
        val kg = ctx.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        val screenLock = try {
            kg?.isDeviceSecure
        } catch (t: Throwable) {
            null
        }
        val usbDebugging = try {
            val v = Settings.Global.getInt(cr, Settings.Global.ADB_ENABLED, -1)
            if (v < 0) null else v == 1
        } catch (t: Throwable) {
            null
        }
        val privateDns = try {
            Settings.Global.getString(cr, "private_dns_mode")
        } catch (t: Throwable) {
            null
        }
        val patch = try {
            Build.VERSION.SECURITY_PATCH?.takeIf { it.isNotEmpty() }
        } catch (t: Throwable) {
            null
        }
        return DeviceFacts(
            model = Build.MODEL ?: "unknown",
            manufacturer = Build.MANUFACTURER ?: "unknown",
            android = Build.VERSION.RELEASE ?: "unknown",
            sdk = Build.VERSION.SDK_INT,
            securityPatch = patch,
            screenLock = screenLock,
            usbDebugging = usbDebugging,
            privateDns = privateDns,
            userCertsKnown = false
        )
    }

    fun collect(ctx: Context): CollectResult {
        val pm = ctx.packageManager
        val device = collectDevice(ctx)
        val accessibility = enabledAccessibilityPackages(ctx)
        val listeners = enabledListenerPackages(ctx)
        val admins = activeAdminPackages(ctx)
        val appOps = ctx.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager

        val updatedCache = try {
            JSONObject(Prefs.hashCache(ctx))
        } catch (t: Throwable) {
            JSONObject()
        }

        val packages = try {
            pm.getInstalledPackages(PackageManager.GET_PERMISSIONS)
        } catch (t: Throwable) {
            emptyList()
        }
        val apps = ArrayList<AppFacts>(packages.size)
        var hashedNow = 0
        var sinceSave = 0

        for (pi in packages) {
            val ai = pi.applicationInfo ?: continue
            val pkg = pi.packageName

            val versionCode: Long = if (Build.VERSION.SDK_INT >= 28) {
                pi.longVersionCode
            } else {
                @Suppress("DEPRECATION")
                pi.versionCode.toLong()
            }
            val lastUpdate = pi.lastUpdateTime
            val system = (ai.flags and (ApplicationInfo.FLAG_SYSTEM or ApplicationInfo.FLAG_UPDATED_SYSTEM_APP)) != 0
            val installer = installerOf(pm, pkg)
            val label = try {
                pm.getApplicationLabel(ai).toString()
            } catch (t: Throwable) {
                pkg
            }
            val versionName = pi.versionName ?: ""

            // Hash only new or changed apps. The cache keeps package -> stamp + sha256.
            val stamp = "$versionCode:$lastUpdate"
            var sha: String? = null
            val old = updatedCache.optJSONObject(pkg)
            if (old != null && old.optString("stamp") == stamp) {
                sha = old.optString("sha", "").ifEmpty { null }
            }
            if (sha == null) {
                sha = sha256OfFile(ai.sourceDir)
                if (sha != null) {
                    hashedNow++
                    sinceSave++
                }
            }
            updatedCache.put(
                pkg,
                JSONObject().put("stamp", stamp).put("sha", sha ?: "")
            )
            if (sinceSave >= 8) {
                // Save as we go, so a long first scan is not lost if Android stops us.
                Prefs.setHashCache(ctx, updatedCache.toString())
                sinceSave = 0
            }

            val requested = pi.requestedPermissions ?: emptyArray()
            val grantedNotable = ArrayList<String>()
            for (perm in requested) {
                if (perm != null && NOTABLE_PERMS.contains(perm) &&
                    pm.checkPermission(perm, pkg) == PackageManager.PERMISSION_GRANTED
                ) {
                    grantedNotable.add(perm)
                }
            }
            val sms = grantedNotable.contains(Manifest.permission.READ_SMS) ||
                grantedNotable.contains(Manifest.permission.RECEIVE_SMS) ||
                grantedNotable.contains(Manifest.permission.SEND_SMS)

            val overlay = try {
                @Suppress("DEPRECATION")
                val mode = appOps?.checkOpNoThrow(AppOpsManager.OPSTR_SYSTEM_ALERT_WINDOW, ai.uid, pkg)
                mode == AppOpsManager.MODE_ALLOWED
            } catch (t: Throwable) {
                false
            }

            apps.add(
                AppFacts(
                    packageName = pkg,
                    label = label,
                    versionName = versionName,
                    versionCode = versionCode,
                    sha256 = sha,
                    system = system,
                    installer = installer,
                    firstInstall = pi.firstInstallTime,
                    lastUpdate = lastUpdate,
                    sms = sms,
                    accessibility = accessibility.contains(pkg),
                    deviceAdmin = admins.contains(pkg),
                    notificationListener = listeners.contains(pkg),
                    overlay = overlay,
                    permissions = grantedNotable
                )
            )
        }

        Prefs.setHashCache(ctx, updatedCache.toString())
        apps.sortBy { it.packageName }
        return CollectResult(device, apps, hashedNow)
    }

    private fun installerOf(pm: PackageManager, pkg: String): String? {
        return try {
            if (Build.VERSION.SDK_INT >= 30) {
                pm.getInstallSourceInfo(pkg).installingPackageName
            } else {
                @Suppress("DEPRECATION")
                pm.getInstallerPackageName(pkg)
            }
        } catch (t: Throwable) {
            null
        }
    }

    private fun enabledAccessibilityPackages(ctx: Context): Set<String> {
        return try {
            val am = ctx.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
            val list = am?.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
                ?: return emptySet()
            val out = HashSet<String>()
            for (info in list) {
                val pkg = info.resolveInfo?.serviceInfo?.packageName
                if (!pkg.isNullOrEmpty()) out.add(pkg)
            }
            out
        } catch (t: Throwable) {
            emptySet()
        }
    }

    /**
     * Android has no public API that lists enabled notification listeners by
     * package. The system keeps them in the secure setting
     * "enabled_notification_listeners" as flattened ComponentNames.
     */
    private fun enabledListenerPackages(ctx: Context): Set<String> {
        return try {
            val flat = Settings.Secure.getString(
                ctx.contentResolver,
                "enabled_notification_listeners"
            ) ?: ""
            val out = HashSet<String>()
            for (part in flat.split(":")) {
                val cn = ComponentName.unflattenFromString(part)
                if (cn != null) out.add(cn.packageName)
            }
            out
        } catch (t: Throwable) {
            emptySet()
        }
    }

    private fun activeAdminPackages(ctx: Context): Set<String> {
        return try {
            val dpm = ctx.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
            dpm?.activeAdmins?.map { it.packageName }?.toSet() ?: emptySet()
        } catch (t: Throwable) {
            emptySet()
        }
    }

    private fun sha256OfFile(path: String?): String? {
        if (path.isNullOrEmpty()) return null
        var input: FileInputStream? = null
        return try {
            val file = File(path)
            if (!file.canRead()) return null
            val digest = MessageDigest.getInstance("SHA-256")
            input = FileInputStream(file)
            val buf = ByteArray(64 * 1024)
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                digest.update(buf, 0, n)
            }
            val bytes = digest.digest()
            val sb = StringBuilder(bytes.size * 2)
            for (b in bytes) sb.append(String.format("%02x", b))
            sb.toString()
        } catch (t: Throwable) {
            null
        } finally {
            try {
                input?.close()
            } catch (t: Throwable) {
            }
        }
    }
}
