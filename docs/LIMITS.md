# MyGuard: honest limits

Android does not let a normal app do everything. MyGuard does not fake results. When a check cannot be done, it says so on the website and in the app.

## What MyGuard cannot read (and does not guess)

| Item | Why | What MyGuard shows |
| --- | --- | --- |
| Added user certificates | Android has no public API for an app to list user-installed CA certificates. Root or ADB is needed. | A note that says "not checked" and where to look by hand: Settings → Security & privacy → More security settings → Encryption & credentials → Trusted credentials → User tab. |
| Full Wi-Fi device list | Since Android 10 the ARP table is blocked for normal apps. The router's client list needs admin access. | The manual network scan shows only the phone's own network info and addresses that answer a short TCP probe. No MAC addresses, names or vendors. |
| Wi-Fi name (SSID), open/closed state | Android needs location permission for these. MyGuard does not ask for location. | The Wi-Fi guard says it cannot see them and checks the gateway, proxy, captive portal and DNS instead. |
| SMS message content | MyGuard never asks for SMS permission. | It only reports which other apps have SMS permission granted. |
| Notification listener list | Android has no public API that lists enabled listeners by package. MyGuard reads the system setting `enabled_notification_listeners`, which holds the same list. | The flag, when the setting is readable. If a ColorOS version hides that setting, this one flag can be missing. Accessibility, overlay, device admin and SMS checks do not depend on it. |
| Another phone's files or damage | The server only gets what each phone reports about itself. | Device health for each phone comes from that phone's own report (app version, permissions, alarm, battery, last check-in). The admin panel says so plainly. |
| App files | MyGuard reads installed APK files only to make a SHA-256 hash. | It sends the hash to your server, never the file. |

## Hidden apps

- Hidden apps are still scanned and checked. They are only hidden from the dashboard app list, the counts, the history, the reasons and the notifications, on the phone and on the website.
- The admin sees a "hidden count" line and the hidden count per device, not the names.
- The hidden list is stored on the phone and sent with each scan. It applies to one device.

## Help chat

- Without `GROQ_API_KEY` or `GEMINI_API_KEY` on the server, the Help chat uses the fixed local guide (same answers on the server, in the app, and offline on the phone).
- With a key, the server asks the model with a short system prompt about MyGuard. If the model fails or times out, the fixed guide answers.
- No key is ever put in the app or in the repo. The app shows that AI answers need the server key.

## Wi-Fi guard

- Checks: proxy on the Wi-Fi, captive portal, odd DNS (none, local-only, too many, or a local DNS that is not the router), and a new network (gateway or DNS changed since last time).
- When it runs: when Android sends the network-change message to the app (Android 8+ does not always allow this in the background), when the app opens, and on the regular 10-minute check. It is a separate check from the app scan.
- Android hides the Wi-Fi name and whether it is open without location. MyGuard does not ask for location and does not guess.

## VPN filter

- It blocks the picked apps from the network: only those apps enter the MyGuard tunnel, and the service drops their packets. Other apps work normally.
- Only one VPN can be active at a time. Android shows a key icon in the status bar while the filter is on. If another VPN starts, MyGuard stops blocking.
- It cannot stop a hacker. It cannot see other devices on the Wi-Fi. It does not hide your traffic from your mobile provider or the Wi-Fi owner.
- The list of picked apps is stored on the phone.

## Device health (admin panel)

- Each scan sends the app version and what the app can see about itself: exact alarms allowed, notifications allowed, battery optimization off for MyGuard, scan alarm set.
- Problems shown: app not running (no check-in for 30 minutes), offline for more than 24 hours, scan alarm off, exact alarms off, notifications blocked, battery optimization on, update available (older than version 1.2).
- Each problem has a short fix hint. The panel cannot repair another phone; it only tells you what to do on that phone.

## Offline

- Scans run with no connection. The scan is stored on the phone (up to 20 waiting scans) and sent oldest-first when the connection returns.
- The dashboard shows the last server result and "Waiting to send: N". Labels offline are the last labels the server gave; they can be old.

## What can be missing or late

- **VirusTotal checks arrive late after a new app or a first scan.** The free API allows 4 lookups per minute (and 500 a day). New hashes go into a queue (cron, once a minute) and show "Check: The VirusTotal check is in the queue" until the result arrives.
- **VirusTotal has no record of some files** (for example, a very new or a private app). MyGuard says "VirusTotal has no record of this app file" and labels it Check, not "No known problem".
- **No VirusTotal key = no file checks.** Every app is Check with "VirusTotal is not set up".
- **Old security patch** means older than 90 days.
- **"Outside the Play Store"** means the installer is not `com.android.vending` and the app is not a pre-installed system app. Apps from the OPPO App Market count as outside the Play Store, as asked.
- **Scans can be late.** On Android 12+ exact alarms need the "Alarms & reminders" switch. Without it, MyGuard still sets an alarm, but Android may run it late. ColorOS can also block background work unless auto-launch and background activity are allowed. The app shows both states.
- **After a reboot**, Android sends the boot message only after the first unlock. Scans start again after that. Opening the app or a manual scan also reschedules.
- **First scan is slow.** The first scan reads and hashes every installed APK (no hash is read from disk again until that app changes). The hash cache is saved as it goes, so the next scan continues where it stopped.
- **Apps with a null hash** (the APK file could not be read) are shown as Check ("no hash"), never as clean.

## What the phone sends

- Installed apps: package name, label, version, install time, installer package, flags for SMS / accessibility / device admin / notification listener / overlay, granted notable permissions, the base APK's SHA-256, and whether the app is on the hidden list.
- Device facts: model, manufacturer, Android version, SDK, security patch date, screen lock on/off, USB debugging on/off, Private DNS mode, app version, and the app's own health (exact alarms, notifications, battery, scan alarm).
- It never sends APK files, messages, contacts, location, or the device key in a URL. The device key travels in the `X-Device-Key` header over HTTPS.

## Admin sign-in alerts

- Every sign in to an admin email creates an alert row: time, admin email, IP address, country when Cloudflare provides it, a short device summary (browser and system from the user agent) and the result. A wrong password try on an admin email is recorded as a notice too.
- No email is sent for alerts. They stay on the site (Alerts tab) and on the main phone (card and phone notification).
- The first password sign in of each admin email is accepted at once. Later sign ins wait on a page with Accept and Refuse. A trusted accepted session can accept or refuse the three newest pending alerts in the Alerts tab; older pending alerts cannot be decided there (refuse or accept them from their own page, or they end with the session).
- **Known risk:** until an admin email has a password, anyone who types that email on `/login` gets the **Set your password** page. Set both admin passwords right after the first deploy. If someone claims one first, use the GitHub backup `/auth/github` (always accepted), open the Alerts tab, refuse that session, and reset by using the GitHub backup from then on.
- The country comes from the Cloudflare request and can be wrong or missing (for example on some VPNs or local tests).
- The phone notification goes only to the device with the Main badge, and only while the app checks in (10-minute check or a manual scan).

## Security model (two admins, many users)

- **Admin login**: email and password on `/login`. Only `ALLOWED_EMAIL` and `ALLOWED_EMAIL_2` (defaults `workforme903@gmail.com` and `muhammadfha86@gmail.com`) may set a password, on the first sign in (12+ characters, PBKDF2). A later sign in waits for Accept or Refuse. The GitHub backup (`/auth/github`, when `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `SESSION_SECRET` are set) is always accepted; it is not linked on the login page (see [SETUP.md](SETUP.md), step 6).
- **User login**: email and password made by an admin in the admin panel. No self sign up. Emails are stored and matched in lower case. Old rows without an email sign in with the username in the Email box. Passwords are stored as PBKDF2-SHA256 (100,000 rounds, random salt). Plain passwords are never stored or logged; alerts never hold a password.
- **Sign-in alerts**: alert rows store only time, admin email, IP, country, device summary and result. No password or session token is stored in them.
- **Sessions**: signed HttpOnly cookies, `Secure` on HTTPS, SameSite=Lax, 30-day expiry, a new random token on every login. A password reset, a disable, or a changed `SESSION_SECRET` ends old sessions. There is no email password-reset flow: the admin sets a new password for a user in the Users tab (with the signed-in admin session and the page CSRF header), and old sessions end at once.
- **CSRF**: admin actions, trusting apps, device changes and the help chat need the `x-myguard: web` header and a same-site origin. Login and logout forms from another site are refused.
- **Input limits**: scan uploads are capped at 2 MB (413 when larger), at most 3000 apps, with length limits on every text field. Pairing codes are 8 characters from a 32-character alphabet (40 bits), valid 15 minutes, one use only, with 20 tries per 15 minutes per IP.
- **Security headers**: CSP, X-Frame-Options DENY, nosniff, Referrer-Policy no-referrer, HSTS on HTTPS, Permissions-Policy locks camera, microphone, location and USB.
- **Hidden apps stay hidden on the server API**: the state API sends only the hidden count, never the hidden package names.
- **Logs**: errors log only the error name and a short message, never passwords, session tokens, device keys or app data.
- **Rate limit**: 10 failed logins per 15 minutes per IP and per email (and the same for the admin password form and the set-password form). 8 failed app-unlock tries per 5 minutes per device. 20 pairing tries per 15 minutes per IP.
- **Roles on the server**: a normal user gets 403 on every admin API and sees only their own device and history.
- **Device API**: every request must carry the device key. The server stores only its SHA-256 hash and compares in constant time. Rotating the key or disconnecting the device stops the old key at once. A disabled account stops its phones too.
- **Secrets**: `VT_API_KEY`, the chat model keys, the GitHub client secret and `SESSION_SECRET` live only on the server. They are never in the app or the repo.
- **No root, no ADB, no wireless debugging** are used.

## Known gaps (not built yet)

- The website polls every 5 seconds instead of using server push.
- Scan history keeps the last 30 scans per device. Opening an old scan lists the apps from that scan with the **latest** labels (old labels are not stored per scan).
- The app's History shows the last 20 scans started on that phone, without the per-app list (the Dashboard has the app list; the website has the full history).
- Trust/Untrust is done on the website, not in the app.
