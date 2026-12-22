# MyGuard: test on the phone, milestone by milestone

Do the steps in order. Each milestone says what you should see. If something is different, tell me the milestone number and the exact message.

---

## Milestone 1: The app builds and opens

1. In GitHub, open **Actions → Build Android APK**.
2. Check: the run is green and it has an artifact named **MyGuard-debug-apk**.
3. Download the artifact on the phone, unzip it, open `app-debug.apk`, install it.
4. Open **MyGuard** from the app list.

**You should see:** the MyGuard screen with the Status card ("Not set up yet"), the buttons **Scan now**, **Help and permissions**, **Wi-Fi scan**, and the **First-time setup** card. No crash.

**Not tested by me:** the screen was built and compiled into a valid APK, but I could not run it on a phone or emulator. If a screen looks wrong, tell me.

---

## Milestone 2: The website login is locked to one email

1. On the phone browser, open your Worker address (`https://myguard.<name>.workers.dev`).
2. Tap **Sign in with GitHub** and use your GitHub account.
3. Log out. Open the address in a private tab and try **another** GitHub account.

**You should see:**
- Your account: the MyGuard page, with "No scan has arrived yet".
- The other account: "This account is not allowed". No login.
- `https://<worker>/app` in a private tab sends you back to the login page.
- Without `ALLOWED_EMAIL` set on the server, the login page says the server is not set up and shows no sign-in button.

---

## Milestone 3: First scan from the phone to the website

1. On the website: **Settings → Device key → Create a device key**. Copy the key.
2. In the app: paste the server URL and the key. Tap **Save and test**.
3. Tap **Scan now** and wait.
4. Look at the website with the page open.

**You should see:**
- App: "Saved. The server accepted the key." Then after the scan: "Scan sent. N dangerous app(s) not trusted…". The Status card shows **Last scan sent** and **Next scan**.
- Website, without a reload: the counts (Dangerous / Check / No known problem), the phone name "OPPO A6t 5G", the security patch date, the apps list with a label and a reason for every app, and one entry in **Scan history**.
- Device card: warnings for the things that are wrong on the phone (for example "Private DNS is off") and a note "Added user certificates: Android does not let an app read this list…".
- Tap the history entry: it opens the apps of that scan.

**Negative test:** in the app Settings, change the key to `wrong-key-12345678` and tap **Save and test**.
**You should see:** "Not saved: Device key is wrong." Then paste the right key again.

---

## Milestone 4: VirusTotal queue and trust

If `VT_API_KEY` is set on the server:

1. Right after the first scan, the website shows "Check" with "The VirusTotal check is in the queue…" for new apps, and a note "N app(s) wait for a VirusTotal result".
2. Leave the page open and wait. The server does 4 lookups per minute.

**You should see:** the queue note counts down. Apps change to **No known problem** ("VirusTotal found no problems in N security engines") or stay **Check** / become **Dangerous** when VirusTotal has a suspicious or malicious result. The page updates by itself.

3. Open **Settings** on the website: "Checked files (cached)" grows, "In queue" falls. Under VirusTotal you can see "Lookups today: x / 480".

Trust test:

4. In the app list, tap **Trust** on any app.
**You should see:** the button changes to **Untrust**, the Trusted filter count goes up, and the label stays the same. The **Trusted** filter shows the app.

5. Tap **Trust** on the app that is **Dangerous** (if there is one).
**You should see:** the next notification check does not warn about it again.

If `VT_API_KEY` is empty: every app shows **Check** with "VirusTotal is not set up on the server, so this app was not checked." This is correct behavior, not a bug.

---

## Milestone 5: 10-minute schedule and notifications (the important one)

1. App → **Help and permissions** → do all three steps (exact alarms, app info → auto-launch / background activity, battery optimization).
2. Go back. Status card should show:
   - "Exact alarms: allowed"
   - "Notifications: allowed"
   - "Battery optimization: off for MyGuard (good)"
   - "Next scan: <time> (in N min)"
3. Lock the phone and wait 10 to 12 minutes. Do not open the app.
4. Open the website and watch the **Last scan** time in the summary line. It changes on every scan that sent data. A scan that finds no change sends nothing, so the website time does NOT change; the app's "Last check on phone" does.
5. Restart the phone. Unlock it once. Wait up to 10 minutes. The app schedules the next scan after the boot message.

**You should see:** scans keep running while the phone is locked. If the phone stays locked for hours, Android may delay more than 10 minutes in deep sleep; check **Last check on phone** in the app after you unlock.

**Notification test (needs one Dangerous app):** the easiest way is a test app installed from a file (not from the Play Store) that asks for SMS. Install it, keep it, and wait for the next scan (or tap **Scan now**).
- **You should see:** a notification "MyGuard: Dangerous app", with the app name and the reason. Tap it: the uninstall screen opens. For a system app: App info opens. The notification has an **App settings** button.
- If the app is marked Trusted on the website, the next check does not notify about it.

**Honest limit:** if the exact alarm switch is off, the status line says "Exact alarms: NOT allowed. Scans can be late." Scans then run on Android's inexact schedule.

---

## Milestone 6: Wi-Fi scan (optional feature)

1. App → **Wi-Fi scan**.
2. **You should see:** "This phone on the network" with Interface, IPv4 address, Subnet, Gateway and DNS, and a note that the Wi-Fi name is not shown.
3. Tap **Scan the local network** and wait.
4. **You should see:** "Probed N addresses. M answered on a probed port." and a list with the gateway marked "(gateway, usually the router)" plus other addresses that answered. The limits card explains that this is not a full device list, and why (Android blocks the ARP table without root).
5. Turn Wi-Fi off and open the screen again. **You should see:** "The phone is not on Wi-Fi now…" and no scan runs.

**Honest limit:** a device that is off, asleep, or blocks ports 80, 443, 22, 445, 8080, 554 and 53 will not show. That is normal.

---

## Server checks (for a computer)

```bash
cd server
npx tsc --noEmit      # types
npx vitest run        # 43 tests: login wall, device key, scan API, risk rules, VirusTotal queue and 429 handling
```

Local run with a real D1 database:

```bash
cd server
cp .dev.vars.example .dev.vars    # fill in values
npx wrangler d1 migrations apply myguard-db --local
npx wrangler dev --test-scheduled
```

## What to send me if a test fails

- The milestone number.
- What you saw (text or a screenshot).
- The exact message on the app screen or the website.
- If it is a scan problem: the app's Status card text (Last scan sent / Last check on phone / Next scan).
