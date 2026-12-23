# MyGuard: test on your phone, milestone by milestone

Do the steps in order. Each milestone says what you should see. If something is different, note the milestone letter, what you saw, and the exact message.

**Only you can test these on the Oppo A6t 5G (ColorOS).** The code was compiled, the server tests pass, and the APK builds, but no step below was run on a real phone in this round. The list at the end says what is untested.

Before section A, deploy the server once (docs/SETUP.md, step 4). The live site changes only after the deploy; a push alone does not update it. The deploy applies migration `0003_email_admin_alerts.sql`.

---

## A. Email login, admin password and roles

1. Open the website (`https://myguard.<name>.workers.dev`) in the phone browser.
2. **You should see:** only **Email**, **Password**, **Sign in**, and the line "No self sign up. User accounts are made by an admin in the admin panel." There is no GitHub button and no admin link on this page.
3. Type one of the two admin emails (for example `workforme903@gmail.com`, capital letters do not matter) and any password. Tap **Sign in**. **You should see:** the **Set your password** page (password 12+ characters, repeat password). No other email gets this page.
4. Try a short password (fewer than 12): **You should see:** "Use at least 12 characters." Try two different passwords: "The two passwords are not the same."
5. Type the same 12+ character password twice and tap **Save password and sign in**. **You should see:** the MyGuard page, your email, an **Admin** badge and the tabs Dashboard, Devices, Users, Alerts, Help, Settings. There is no separate first-sign-in screen for this first one.
6. Log out. Type the same admin email with a wrong password. **You should see:** "Wrong email or password." Do the same for a normal user email: same message (the page does not say if an email exists).
7. Do the same for the second admin email: its own **Set your password** page, its own password. After it is set, opening `/login?setup=<that email>` again does not set it again.
8. Sign in with an admin email and the right password a second time. **You should see:** the page **New sign in to your admin email** with the time, the email, the IP address, the country (if known), the device summary, and two buttons: **Accept** and **Refuse**.
9. Tap **Refuse**. **You should see:** the login page with "This sign in was refused. Sign in again if it was you." This browser is signed out.
10. Sign in again and tap **Accept**. **You should see:** the admin panel. You stay signed in.
11. Sign in a third time, and while it waits, open the admin panel in the browser where you already accepted. Open the **Alerts** tab. **You should see:** the pending sign in at the top with **Accept** and **Refuse**. Tap **Accept**. **You should see:** the waiting session works now. Only the three newest pending alerts have buttons.
12. Try 11 wrong passwords quickly for one email: after 10 tries **You should see:** "Too many tries. Wait 15 minutes and try again." (Limit is per IP and per email.)
13. Open **Users**. Create `joshua@example.com` with a password of 8+ characters. **You should see:** the user in the list with "Active" and the email shown.
14. Log out. Sign in as `joshua@example.com`. **You should see:** only the tabs Dashboard, Help, Settings (no Devices, Users or Alerts).
15. As `joshua@example.com`, open `https://<worker>/api/admin/overview` and `https://<worker>/api/admin/alerts` in the browser address bar. **You should see:** `{"error":"Admin only."}` (code 403).
16. As admin, tap **Reset password** on the user and set a new one. **You should see:** the old password fails, the new one works. A session that was open in another tab must log in again.
17. As admin, tap **Disable** on the user. **You should see:** the user cannot sign in ("This account is disabled. Ask the admin.") and the user's phone stops sending scans. Tap **Enable** again to undo it.
18. An old account from before this update (made with a username and no email): sign in with the username in the Email box and the old password. **You should see:** it still works.

## B. App lock

1. Open the app after setup. If a PIN is set, **You should see:** "Locked" with a PIN box. If the phone has an account linked and no PIN, **You should see:** a password box ("The server checks it") with the account email.
2. First time with no PIN: go to **Settings → App lock → Set PIN**. Pick 4 to 12 digits. **You should see:** "PIN saved."
3. Tap **Lock** at the top. **You should see:** the lock screen. A wrong PIN says "Wrong PIN."; the right PIN opens the app.
4. Open the app, press Home, wait more than 3 minutes, come back. **You should see:** the lock screen again.
5. With no PIN and an account on the phone: type the account password. Wrong password: "Wrong password." Right password: opens. With no internet: "Cannot reach the server…" (use a PIN for offline unlock).
6. Reinstall the app (or **Settings → Reset connection**). **You should see:** the first-run setup screen again.

## C. App sections

1. Open the app and unlock. **You should see:** the tab row: Dashboard, Device checks, Wi-Fi guard, VPN filter, Help chat, History, Settings.
2. **Dashboard:** Protection score, Dangerous / Check / No known problem counts, Last scan sent, Last check on phone, Waiting to send, Next 10-minute scan, **Sign in alerts** card, **What changed in the last scan**, and the app list with the three coloured labels and reasons.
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

1. Website → **Devices**. **You should see:** every device with Main/Connected badges, account email or "No account (PIN lock only)", model, Android version, MyGuard version, last check-in, last scan, and problems with a **Fix:** line.
2. On the phone, turn off notifications for MyGuard, then **Scan now**. **You should see:** the problem "Notifications are blocked. Risk warnings will not show." and the fix hint. Allow notifications again and scan.
3. Turn off exact alarms and scan. **You should see:** "Exact alarms are not allowed. Scans can be late."
4. Turn battery optimization on for MyGuard and scan. **You should see:** "Battery optimization is on for MyGuard. Android may stop scans."
5. Leave a phone off the internet for more than 30 minutes. **You should see:** "The app has not checked in for N min." After 24 hours: "The phone has been offline for N h."
6. If the app version is older than 1.2: "The app is version … The newest version is 1.2."
7. **You should see** the note at the bottom: MyGuard can only report what each phone tells it about itself; it cannot see files or damage on another phone.

## G. Many devices

1. Website → **Devices → Connect a new device**. Type a name, pick an account by email (or "No account"), tap **Make pairing code**. **You should see:** a code like `ABCD-2345` and "Valid for 15 minutes, one use only."
2. On the second phone: open MyGuard, type the server URL and the code, tap **Connect with pairing code**. **You should see:** "Connected: …".
3. **You should see** on the website: the new device appears. Type the code a second time: "The pairing code is wrong or too old."
4. Tap **Make main** on the other device. **You should see:** the Main badge moves, and the **Sign in alerts** card and notifications move to that phone.
5. Tap **Disconnect** on a device. **You should see:** its app gets "Device key is wrong, or this device was disconnected." on the next send.
6. Tap **New device key** on a device. **You should see:** a key shown one time. Paste it in the app (Settings → Reset connection, then first-run "Save device key").
7. As user `joshua@example.com`, sign in on the website. **You should see:** only Joshua's phone, not the other devices.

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
2. The page inside the app has the **Email / Password** form only (no GitHub button). Sign in with your email and password. **You should see:** the dashboard inside the app. Back button goes back inside the website first.
3. As an admin with a waiting sign in: the same **Accept / Refuse** page shows inside the app.

## L. Deploy readiness

1. GitHub → **Actions**. **You should see:** the "Deploy server (optional, Cloudflare Workers)" workflow does NOT start on a normal push.
2. Start it by hand with no Cloudflare secrets. **You should see:** the run is green and the log says "Skipped: the Cloudflare secrets are not set".
3. Nothing was deployed for you. Deploy when your Cloudflare account and D1 database are ready (docs/SETUP.md).

## M. Security checks

1. GitHub → **Actions**. Run **CodeQL** (or wait for a push to `main`). **You should see:** a run with the analyze job.
2. On a private repo without GitHub Advanced Security: the CodeQL upload step shows an error message, but the run stays green. The Security tab shows nothing. That is a GitHub plan limit, not a code problem.
3. GitHub → **Security → Dependabot**. **You should see:** Dependabot alerts after it checks the repo, and update pull requests once a week.
4. Start **OWASP ZAP baseline (site)** by hand with your site URL. **You should see:** the report in the run. With no URL or a site that does not answer: "Skipped: …" and a green run.
5. Turn on **Secret scanning** and **Push protection** in Settings → Code security (docs/SETUP.md, step 11).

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

## P. Admin sign-in alerts (round 3)

1. On the main phone, after the app has checked in once, sign in on the website with an admin email and a wrong password. **You should see on the main phone:** a notification "MyGuard: admin sign in" with the email, "wrong password try", the IP and the device, and the **Sign in alerts** card on the Dashboard shows the new row at the top.
2. Sign in with the right password (a waiting sign in). **You should see on the main phone:** a notification "new sign in waits for Accept or Refuse", and the card shows "2 sign in(s) wait for Accept or Refuse."
3. Open the website **Alerts** tab as admin. **You should see:** every row newest first: time, email, IP and country, device summary, result and status, and **Accept** / **Refuse** only on the three newest pending rows. The red unread count on the Dashboard goes away after the tab loads.
4. Tap **Accept** on the waiting row. **You should see:** the waiting browser works now.
5. Sign in again and tap **Refuse** in the panel. **You should see:** the waiting browser is signed out on its next tap; the row says refused.
6. Check the second phone (not Main): **You should see** no **Sign in alerts** card rows and no sign-in notifications (only the main device gets them).
7. Check the Alerts tab note: "No email is sent." Check your Gmail: **You should see** no alert email.
8. Open the phone **Help chat** and the website **Help** tab, ask "How do I sign in?". **You should see:** the email and password answer, with the admin password and alerts text.
9. On a phone that had version 1.2 with an account linked: install the new APK over it, open the app. **You should see:** the same lock screen, with the account email still shown (the old saved name moved to the new email field).

## What is NOT tested on a real phone

- Every screen of the new app on ColorOS 15 (Oppo A6t 5G): lock screen, tabs, hidden apps list, help chat, history, VPN filter dialogs, WebView sign-in.
- The time-based checks: auto lock after 3 minutes, 10-minute background scan after a reboot, the Wi-Fi guard after a real network change.
- The VPN filter with real apps: that the picked apps get no internet and the others still work, and what happens with another VPN app on.
- The WebView sign-in cookie behavior with the site.
- The sign-in alert phone notification and the **Sign in alerts** card on a real phone (the code builds and lints, but the notification was not seen on a device).
- The Accept / Refuse page in a real phone browser and inside the app WebView.
- The account email migration from an installed 1.2 app (the build machine cannot install the old and new APK over each other).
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
