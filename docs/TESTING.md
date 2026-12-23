# MyGuard: test on your phone, milestone by milestone

Do the steps in order. Each milestone says what you should see. If something is different, note the milestone letter, what you saw, and the exact message.

**Only you can test these on the Oppo A6t 5G (ColorOS).** The code was compiled, the server tests pass, and the APK builds, but no step below was run on a real phone in this round. The list at the end says what is untested.

---

## A. Accounts, roles and passwords

1. Open the website (`https://myguard.<name>.workers.dev`) in the phone browser.
2. **You should see:** only **Username**, **Password**, **Sign in**, and the line "No self sign up. User accounts are made by an admin in the admin panel." There is no GitHub button and no admin link on this page.
3. Open your admin sign-in link (docs/SETUP.md, step 6) in the browser address bar and sign in with one of the two admin emails. **You should see:** the MyGuard page, your email, an **Admin** badge and the tabs Dashboard, Devices, Users, Help, Settings.
4. Try a wrong password on the username form (any name): **You should see:** "Wrong username or password."
5. Try 11 wrong passwords quickly: after 10 tries **You should see:** "Too many tries. Wait 15 minutes and try again."
6. Open **Users**. Create `joshua` with a password of 8+ characters. **You should see:** the user in the list with "Active".
7. Log out. Sign in as `joshua`. **You should see:** only the tabs Dashboard, Help, Settings (no Devices or Users).
8. As `joshua`, open `https://<worker>/api/admin/overview` in the browser address bar. **You should see:** `{"error":"Admin only."}` (code 403).
9. As admin, tap **Reset password** on `joshua` and set a new one. **You should see:** the old password fails, the new one works. A session that was open in another tab must log in again.
10. As admin, tap **Disable** on `joshua`. **You should see:** `joshua` cannot sign in ("This account is disabled") and the user's phone stops sending scans.
11. Tap **Enable** again to undo it.

## B. App lock

1. Open the app after setup. If a PIN is set, **You should see:** "Locked" with a PIN box. If the phone has an account linked and no PIN, **You should see:** a password box ("The server checks it").
2. First time with no PIN: go to **Settings → App lock → Set PIN**. Pick 4 to 12 digits. **You should see:** "PIN saved."
3. Tap **Lock** at the top. **You should see:** the lock screen. A wrong PIN says "Wrong PIN."; the right PIN opens the app.
4. Open the app, press Home, wait more than 3 minutes, come back. **You should see:** the lock screen again.
5. With no PIN and an account on the phone: type the account password. Wrong password: "Wrong password." Right password: opens. With no internet: "Cannot reach the server…" (use a PIN for offline unlock).
6. Reinstall the app (or **Settings → Reset connection**). **You should see:** the first-run setup screen again.

## C. App sections

1. Open the app and unlock. **You should see:** the tab row: Dashboard, Device checks, Wi-Fi guard, VPN filter, Help chat, History, Settings.
2. **Dashboard:** Protection score, Dangerous / Check / No known problem counts, Last scan sent, Last check on phone, Waiting to send, Next 10-minute scan, **What changed in the last scan**, and the app list with the three coloured labels and reasons.
3. Tap **Scan now**. **You should see:** the message changes and the app list updates from the server.
4. Open another tab and wait for the 10-minute scan. **You should see:** the app still scans (check the website last scan time or open Dashboard after).

## D. Help chat

1. Open **Help chat** in the app. Ask "How do I connect a new phone?" with no internet. **You should see:** a simple answer from the built-in guide, marked "Offline: answer from the built-in guide."
2. Turn internet on. Ask "What do the labels mean?". **You should see:** an answer and "(From the built-in guide. AI answers need the server key…)" or "(From the AI model on your server.)" if `GROQ_API_KEY` or `GEMINI_API_KEY` is set on the server.
3. Do the same on the website (**Help** tab). Same answers.

## E. Hidden apps

1. App → **Settings → Hidden apps**. Turn on 2 or 3 apps (for example Firefox or YouTube). **You should see:** "Hidden now: N" goes up.
2. Tap **Scan now (send the change)**. **You should see:** the message "Scan sent…".
3. Open the **Dashboard**. **You should see:** the hidden apps are gone from the list, and "N hidden app(s) are not shown here. They are still scanned and checked."
4. Open the website as admin. **You should see:** those apps are not in the list, the counts do not include them, the history does not show them, and **Devices → All devices** shows "N hidden app(s) on this phone."
5. A hidden app that would be Dangerous does not send a notification.

## F. Admin panel and device health

1. Website → **Devices**. **You should see:** every device with Main/Connected badges, account or "No account (PIN lock only)", model, Android version, MyGuard version, last check-in, last scan, and problems with a **Fix:** line.
2. On the phone, turn off notifications for MyGuard, then **Scan now**. **You should see:** the problem "Notifications are blocked. Risk warnings will not show." and the fix hint. Allow notifications again and scan.
3. Turn off exact alarms and scan. **You should see:** "Exact alarms are not allowed. Scans can be late."
4. Turn battery optimization on for MyGuard and scan. **You should see:** "Battery optimization is on for MyGuard. Android may stop scans."
5. Leave a phone off the internet for more than 30 minutes. **You should see:** "The app has not checked in for N min." After 24 hours: "The phone has been offline for N h."
6. If the app version is older than 1.2: "The app is version … The newest version is 1.2."
7. **You should see** the note at the bottom: MyGuard can only report what each phone tells it about itself; it cannot see files or damage on another phone.

## G. Many devices

1. Website → **Devices → Connect a new device**. Type a name, pick an account (or "No account"), tap **Make pairing code**. **You should see:** a code like `ABCD-2345` and "Valid for 15 minutes, one use only."
2. On the second phone: open MyGuard, type the server URL and the code, tap **Connect with pairing code**. **You should see:** "Connected: …".
3. **You should see** on the website: the new device appears. Type the code a second time: "The pairing code is wrong or too old."
4. Tap **Make main** on the other device. **You should see:** the Main badge moves.
5. Tap **Disconnect** on a device. **You should see:** its app gets "Device key is wrong, or this device was disconnected." on the next send.
6. Tap **New device key** on a device. **You should see:** a key shown one time. Paste it in the app (Settings → Reset connection, then first-run "Save device key").
7. As user `joshua`, sign in on the website. **You should see:** only Joshua's phone, not the other devices.

## H. Offline

1. On the phone: aeroplane mode ON. Open the app, tap **Scan now**. **You should see:** a message that the scan is saved on the phone, and "Waiting to send: 1".
2. Open **History**. **You should see:** the scan with "Waiting to send".
3. Aeroplane mode OFF. Tap **Scan now** (or wait for the 10-minute scan). **You should see:** "Sent N scans (offline scans + this one)…", Waiting to send: 0, and the website gets the scans.

## I. Wi-Fi guard

1. App → **Wi-Fi guard**. **You should see:** "This network now" with "On Wi-Fi" (or "On mobile data"), the warnings you have, and the limits card ("What the guard checks, and when").
2. Tap **Check now** on your home Wi-Fi. **You should see:** either "No warning from the checks MyGuard can do." or a warning about a new network the first time the gateway/DNS changes.
3. Join a Wi-Fi with a sign-in page (a hotel, café or shop). **You should see:** "This Wi-Fi has a captive portal…" and/or "Unusual DNS setting…".
4. A Wi-Fi with a proxy set on the phone: **You should see** "A proxy is set on this Wi-Fi…".
5. Turn Wi-Fi off and on again or open the app. **You should see:** the guard checks again (Android may not wake the app for every change in the background; this is written in the card).
6. Tap **Open manual network scan** and then **Scan the local network**. **You should see:** the existing network scan screen with the limits card.

## J. VPN filter

1. App → **VPN filter**. Pick one app you do not need right now (for example a browser). Tap **Start filter**. **You should see:** the Android "Connection request" dialog. Allow it.
2. **You should see:** "Filter is ON", and a key icon (🔑) in the status bar. Open the picked app: it has no internet. Open another app (not picked): it works.
3. Tap **Stop filter**. **You should see:** the key icon goes away and the picked app has internet again.
4. Turn on another VPN app while the filter is on. **You should see:** Android allows only one VPN; MyGuard's filter stops.
5. **You should see** the limits text: cannot stop a hacker, cannot see other devices' traffic, only one VPN at a time.

## K. Sign in to server from the app

1. App → **Settings → Sign in to server (open the website)**. **You should see:** the MyGuard login page inside the app.
2. The page inside the app has the **Username / Password** form only (no GitHub button). Sign in with the account username and password. **You should see:** the dashboard inside the app. Back button goes back inside the website first.

## L. Deploy readiness

1. GitHub → **Actions**. **You should see:** the "Deploy server (optional, Cloudflare Workers)" workflow does NOT start on a normal push.
2. Start it by hand with no Cloudflare secrets. **You should see:** the run is green and the log says "Skipped: the Cloudflare secrets are not set".
3. Nothing was deployed for you. Deploy when your Cloudflare account and D1 database are ready (docs/SETUP.md).

## M. Security checks

1. GitHub → **Actions**. Run **CodeQL** (or wait for a push to `main`). **You should see:** a run with the analyze job.
2. On a private repo without GitHub Advanced Security: the CodeQL upload step shows an error message, but the run stays green. The Security tab shows nothing. That is a GitHub plan limit, not a code problem.
3. GitHub → **Security → Dependabot**. **You should see:** Dependabot alerts after it checks the repo, and update pull requests once a week.
4. Start **OWASP ZAP baseline (site)** by hand with your site URL. **You should see:** the report in the run. With no URL or a site that does not answer: "Skipped: …" and a green run.
5. Turn on **Secret scanning** and **Push protection** in Settings → Code security (docs/SETUP.md, step 10).

## N. Finish

Server tests (for a computer):

```bash
cd server
npx tsc --noEmit
npx vitest run
```

Android build (or the **Build Android APK** workflow, then install from the release link or download **MyGuard-debug-apk**):

```bash
cd android
gradle assembleDebug
gradle lintDebug
```

## O. Release and update (round 2)

1. Phone browser: open https://github.com/MuhammadHadi1111/MyGuard/releases/latest. **You should see:** the release page "MyGuard APK" with one asset, `MyGuard-1.2.apk`, and the note "MyGuard APK".
2. Tap the APK. **You should see:** the download starts, then Android offers to install it (allow "Install unknown apps" for the browser).
3. Install. **You should see:** MyGuard opens. Dashboard and Settings show "MyGuard version: 1.2"; Device checks shows "MyGuard version: 1.2".
4. Scan. **You should see** on the website Devices tab: MyGuard version 1.2 and no "update available" problem.
5. Install a newer APK over the old one (when a 1.3 is published). **You should see:** "Update" instead of "Install", and after it opens: the same PIN works, the server URL is still there, and History still shows the old scans.
6. On the website, sign in and do an admin action: **You should see:** it still works (the page sends the `x-myguard: web` header). The Help chat on the website works too.

## What is NOT tested on a real phone

- Every screen of the new app on ColorOS 15 (Oppo A6t 5G): lock screen, tabs, hidden apps list, help chat, history, VPN filter dialogs, WebView sign-in.
- The time-based checks: auto lock after 3 minutes, 10-minute background scan after a reboot, the Wi-Fi guard after a real network change.
- The VPN filter with real apps: that the picked apps get no internet and the others still work, and what happens with another VPN app on.
- The WebView sign-in cookie behavior with the site.
- CodeQL / Dependabot / ZAP runs on GitHub (the build machine cannot run them).
- The one-tap release download and install on the phone browser, and a real update from an older install over the new signed APK (the APK was built and its signature checked, but not installed on a phone).
- The release workflow itself (created on GitHub; the run result is checked after the push).
- The Cloudflare Workers + D1 deploy with your real account.

If one of these fails, tell me the milestone letter, what you saw, and the exact message.

## What to send if a test fails

- The milestone letter.
- What you saw (text or a screenshot).
- The exact message on the app screen or the website.
- For a scan problem: the app's Dashboard status text (Last scan sent / Last check on phone / Next 10-minute scan / Waiting to send).
