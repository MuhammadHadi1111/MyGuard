# MyGuard: honest limits

Android does not let a normal app do everything. MyGuard does not fake results. When a check cannot be done, it says so on the website and in the app.

## What MyGuard cannot read (and does not guess)

| Item | Why | What MyGuard shows |
| --- | --- | --- |
| Added user certificates | Android has no public API for an app to list user-installed CA certificates. Root or ADB is needed. | A note that says "not checked" and where to look by hand: Settings → Security & privacy → More security settings → Encryption & credentials → Trusted credentials → User tab. |
| Full Wi-Fi device list | Since Android 10 the ARP table is blocked for normal apps. The router's client list needs admin access. | The Wi-Fi scan shows only the phone's network info and addresses that answer a short TCP probe. No MAC addresses, names or vendors. |
| Wi-Fi name (SSID) and BSSID | Android needs location permission for these. MyGuard does not ask for location. | "Not shown" with the reason. |
| SMS message content | MyGuard never asks for SMS permission. | It only reports which other apps have SMS permission granted. |
| Notification listener list | Android has no public API that lists enabled listeners by package. MyGuard reads the system setting `enabled_notification_listeners`, which holds the same list. | The flag, when the setting is readable. If a ColorOS version hides that setting, this one flag can be missing. Accessibility, overlay, device admin and SMS checks do not depend on it. |
| Network traffic / URLs | Needs a VPN service. Not part of MyGuard. | Nothing. |

## What can be missing or late

- **VirusTotal checks arrive late after a new app or a first scan.** The free API allows 4 lookups per minute (and 500 a day). New hashes go into a queue (cron, once a minute) and show "Check: The VirusTotal check is in the queue" until the result arrives. When the result arrives, the label changes and the website updates by itself.
- **VirusTotal has no record of some files** (for example, a very new or a private app). MyGuard says "VirusTotal has no record of this app file" and labels it Check, not "No known problem".
- **No VirusTotal key = no file checks.** Every app is Check with "VirusTotal is not set up".
- **Old security patch** means older than 90 days.
- **"Outside the Play Store"** means the installer is not `com.android.vending` and the app is not a pre-installed system app. Apps from the OPPO App Market count as outside the Play Store, as asked.
- **Scans can be late.** On Android 12+ exact alarms need the "Alarms & reminders" switch. Without it, MyGuard still sets an alarm, but Android may run it late. ColorOS can also block background work unless auto-launch and background activity are allowed. The app shows both states.
- **After a reboot**, Android sends the boot message only after the first unlock. Scans start again after that. The app opens once after boot to reschedule, or a manual scan or opening the app also reschedules.
- **First scan is slow.** The first scan reads and hashes every installed APK (no hash is read from disk again until that app changes). A scan started from the **Scan now** button runs while the app is open. A scan started by the alarm has a short background window; the hash cache is saved as it goes, so the next scan continues where it stopped.
- **Apps with a null hash** (the APK file could not be read) are shown as Check ("no hash"), never as clean.

## What the phone sends

- Installed apps: package name, label, version, install time, installer package, flags for SMS / accessibility / device admin / notification listener / overlay, granted notable permissions, and the base APK's SHA-256.
- Device facts: model, manufacturer, Android version, SDK, security patch date, screen lock on/off, USB debugging on/off, Private DNS mode.
- It never sends APK files, messages, contacts, location, or the device key in a URL. The device key travels in the `X-Device-Key` header over HTTPS.

## Security model (one user)

- **Website login**: GitHub OAuth, then the verified email must equal `ALLOWED_EMAIL`. No other login route exists. The session is a signed HttpOnly cookie (HMAC, 30 days). If `ALLOWED_EMAIL` changes, old cookies stop working.
- **Device API**: every request must carry the device key. The server stores only its SHA-256 hash and compares in constant time. Rotating the key in Settings stops the old key at once.
- **Secrets**: `VT_API_KEY`, the GitHub client secret and `SESSION_SECRET` live only on the server. They are never in the app or the repo.
- **No root, no ADB, no wireless debugging** are used.

## Known gaps (not built yet)

- No "acknowledge/dismiss" for a dangerous app other than **Trust**.
- The scan history keeps the last 30 scans. Opening an old scan lists the apps from that scan with the **latest** labels (old labels are not stored per scan).
- The website polls every 5 seconds instead of using server push.
