# MyGuard

A private security checker for Android phones. One person (the admin) runs the server and the admin panel. Each phone has the MyGuard app.

**Install the app on a phone (no computer): [docs/INSTALL.md](docs/INSTALL.md)** — open the release link, tap the APK, install.
Release link: https://github.com/MuhammadHadi1111/MyGuard/releases/latest

- **Cloud server + website** (`server/`): Cloudflare Worker + D1 (SQLite), TypeScript, Hono. Two admin emails (email + password, GitHub backup), user accounts made by the admin (email + password), sign-in alerts with Accept or Refuse, many phones, app labels, VirusTotal hash checks, hidden apps, device health, help chat.
- **Android app** (`android/`): Kotlin, no third-party libraries. 10-minute background scan, three labels, notifications, app lock, hidden apps, offline scans, Wi-Fi guard, VPN filter, help chat, sign-in to the website inside the app.

Read [docs/LIMITS.md](docs/LIMITS.md) first. It lists what Android does not let MyGuard see or do.

## Milestone status

| Milestone | What it is | Status |
| --- | --- | --- |
| A | Accounts, roles and passwords | Done. Two admin emails (`ALLOWED_EMAIL`, `ALLOWED_EMAIL_2`, defaults `workforme903@gmail.com` and `muhammadfha86@gmail.com`). Login is email + password; only these two emails may set an admin password on the first sign in (12+ characters). Users are made by the admin in the Users tab by email + password. PBKDF2 passwords, Secure/HttpOnly session cookies, login rate limit by IP and email, server-side role checks (a user gets 403 on admin APIs), device key still required for scans. |
| B | App lock | Done. Account password (checked on the server) or a local PIN; PIN hash stored in the Keystore-encrypted store; Lock button; auto lock after 3 minutes in the background. |
| C | App sections | Done. Dashboard (score, last scan, app list with the three labels, what changed), Device checks, Wi-Fi guard, VPN filter, Help chat, History, Settings. The 10-minute alarm runs on its own. |
| D | Help chat | Done. `POST /api/help`; real model with `GROQ_API_KEY` or `GEMINI_API_KEY` when set on the server, fixed local guide otherwise (same in the app, works offline). No key in the app or the repo. |
| E | Hidden apps | Done. Settings > Hidden apps in the app. Hidden apps are still scanned and checked; hidden from the list, counts, history, reasons, notifications and the website. Admin sees a hidden count line. |
| F | Admin panel and device health | Done. Website Devices and Users tabs: all devices, problems with a fix hint, hidden count, device keys, trusted apps, users. Each scan sends the app version and the app's own permission/alarm/battery state. The panel says plainly that the app can only report its own state. |
| G | Many devices | Done. No fixed limit. Each device has its own key and history. Main badge (can be moved), pairing code (one use, 15 minutes), disconnect. |
| H | Offline | Done. Scans run offline, are stored on the phone, shown, and sent when the connection returns. Dashboard shows "Waiting to send: N". |
| I | Wi-Fi guard | Done. Proxy, captive portal, odd DNS and new network (gateway/DNS changed). Separate from the 10-minute app scan. Manual network scan is a separate button with its limits card. |
| J | VPN filter | Done. `VpnService` drops the traffic of the picked apps. Limits shown in the app: one VPN at a time, key icon in the status bar, cannot stop a hacker, cannot see other devices' traffic. |
| K | Sign in to server from the app | Done. Settings > "Sign in to server" opens the MyGuard website in a WebView. |
| L | Deploy readiness | Done. Deploy workflow runs only by manual start; it checks the Cloudflare secrets first and logs a clear skip line when they are missing. Nothing was deployed. |
| M | Security checks | Done. CodeQL, Dependabot and a manual OWASP ZAP baseline workflow; secret scanning steps in [docs/SETUP.md](docs/SETUP.md). Findings and fixes in [docs/lessons.md](docs/lessons.md). |
| N | Finish | Done. README, [docs/TESTING.md](docs/TESTING.md), server tests and Android build/lint. What is not tested on a real phone is listed in TESTING.md. |
| O | Email login, admin password, sign-in alerts | Done. `/login` asks for Email and Password (old usernames still work as the email). Only the two admin emails set their own password on the first sign in. Every sign in to an admin email (and every wrong password try) is an alert with a phone notification to the main device; a new admin sign in waits for Accept or Refuse on the page or in the Alerts tab. No email is sent. GitHub login stays as the private backup `/auth/github`. |

## Folders

```
server/            Cloudflare Worker + D1, TypeScript, Hono. Tests in server/test.
android/           Kotlin Android app. No third-party libraries.
  app/src/main/java/com/myguard/app/         screens, scan, alarms, lock, Wi-Fi guard, VPN filter
  app/src/main/java/com/myguard/app/wifi/    manual local network scan
docs/              SETUP.md, TESTING.md, LIMITS.md, lessons.md
.github/workflows/ android.yml (APK), server-deploy.yml (manual deploy), codeql.yml, zap-baseline.yml
.github/dependabot.yml
```

## Part 1: Deploy the server

The server runs on **Cloudflare Workers** with a **D1** database. Full steps are in [docs/SETUP.md](docs/SETUP.md).

Short version with a computer terminal:

```bash
cd server
npm install
npx wrangler login
npx wrangler d1 create myguard-db          # copy the database_id into wrangler.toml

npx wrangler secret put ALLOWED_EMAIL          # admin 1 (default workforme903@gmail.com)
npx wrangler secret put ALLOWED_EMAIL_2        # admin 2 (default muhammadfha86@gmail.com)
npx wrangler secret put GITHUB_CLIENT_ID       # from a GitHub OAuth app
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler secret put SESSION_SECRET         # long random text (16+ characters)
npx wrangler secret put VT_API_KEY             # VirusTotal API key (free account)
npx wrangler secret put GROQ_API_KEY           # optional: real help chat answers

npx wrangler d1 migrations apply myguard-db --remote
npx wrangler deploy                            # prints https://myguard.<your-name>.workers.dev
```

**Optional: deploy from GitHub.** `.github/workflows/server-deploy.yml` runs only when you start it by hand (**Actions → Deploy server (optional, Cloudflare Workers) → Run workflow**). Add the repository secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `D1_DATABASE_ID` first. Without them the run stops with a clear skip line and stays green. The Worker secrets above are still set in Cloudflare.

### Server secrets

| Secret | What it is |
| --- | --- |
| `ALLOWED_EMAIL`, `ALLOWED_EMAIL_2` | The two admin email addresses. Defaults: `workforme903@gmail.com`, `muhammadfha86@gmail.com`. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Optional. A GitHub OAuth app (callback URL: `https://<your-worker>/auth/callback`). Backup admin way in only (`/auth/github`). |
| `SESSION_SECRET` | Signs login cookies and app unlock tokens. 16+ random characters. |
| `VT_API_KEY` | VirusTotal API key. Server only. Never in the app, the page or the repo. |
| `GROQ_API_KEY` or `GEMINI_API_KEY` | Optional. Help chat uses a real model. Without a key the fixed guide answers. Server only. |

Admins sign in on `/login` with one of the two admin emails and their password. The first sign in of each admin email opens **Set your password** (12+ characters); later sign ins wait for **Accept** or **Refuse**. A private GitHub backup stays at `/auth/github`; it is not linked on the login page and is written in [docs/SETUP.md](docs/SETUP.md), step 6. Normal users sign in with the email and password that an admin made for them. There is no self sign up.

## Part 2: Install the APK

The simplest way, no computer: [docs/INSTALL.md](docs/INSTALL.md).

1. Open https://github.com/MuhammadHadi1111/MyGuard/releases/latest on the phone.
2. Under **Assets**, tap **MyGuard-1.2.apk** (the newest version number). It installs directly; no zip, no unzip.
3. Allow "Install unknown apps" for the browser when Android asks. Tap **Install**, then **Open**. If Play Protect warns, tap **More details → Install anyway**.
4. Type the server URL. Type the pairing code (made on the website Devices tab) or a device key. Tap **Connect with pairing code** (or **Save device key**).
5. Open **Device checks** in the app and do the three steps: exact alarms, ColorOS auto-launch/background, notifications.
6. Tap **Scan now** on the Dashboard. Go to **Settings → App lock → Set PIN** to set a PIN.

The **Build Android APK** workflow builds the APK on every push that changes `android/` (and by hand), uploads the artifact **MyGuard-debug-apk**, and then creates or updates the GitHub Release tagged `latest` with the APK attached. The release notes are one line: "MyGuard APK". Only a run on `main` publishes the release.

The APK is signed with a fixed test key (`android/keystore.b64`, kept in the repo on purpose, not a secret), so a new version installs over the old one and keeps the PIN, the server URL and the history.

## Part 3: Use it

- **Admin website**: Dashboard (counts, what changed, phone checks, app list, history), Devices (pairing codes, device health with fix hints, main badge, device keys, disconnect, hidden count, trusted apps), Users (create by email, reset password, disable/enable), Alerts (sign in alerts, newest first, Accept or Refuse the three newest pending), Help, Settings. Admins can also use the same website from the phone.
- **Normal user website**: only their own phone: Dashboard, Help, Settings. No admin tabs, and the admin APIs answer 403.
- **Phone app**: lock screen first (PIN or account password), then Dashboard, Device checks, Wi-Fi guard, VPN filter, Help chat, History, Settings. The 10-minute scan runs on its own alarm, also when the app is closed or another screen is open.
- **Hidden apps** (Settings > Hidden apps): still scanned, just not shown.

## Security checks (milestone M)

- **CodeQL** runs on server code (`.github/workflows/codeql.yml`). Results are on the Security tab (Code scanning). On a private repo this needs GitHub Advanced Security; without it the upload step reports an error but the run stays green.
- **Dependabot** (`.github/dependabot.yml`) sends weekly update pull requests for npm (`server/`), Gradle (`android/`) and GitHub Actions.
- **OWASP ZAP baseline** (`.github/workflows/zap-baseline.yml`) runs only by hand with your site URL, passive checks only. Without a URL or when the site is down, it logs a skip line and stays green.
- **Secret scanning + push protection**: turn on in GitHub → Settings → Code security (see [docs/SETUP.md](docs/SETUP.md), step 10).

## Tests

```bash
cd server
npx tsc --noEmit
npx vitest run
```

Android: `gradle assembleDebug` and `gradle lintDebug` in `android/` (or the **Build Android APK** workflow).

App version: 1.2 (versionCode 3). It is shown in the app (Dashboard and Settings), in Device checks, and sent with every scan, so the admin panel shows the phone's version and flags an update when it is older than 1.2. An update over the old app keeps the PIN, the server URL and the history. The app shows the account by email (the saved field moved from `account_username` to `account_email` with a migration), a **Sign in alerts** card on the main phone, and a phone notification for new admin sign-in alerts.

More: [docs/INSTALL.md](docs/INSTALL.md) (install on a phone), [docs/TESTING.md](docs/TESTING.md) (phone test steps), [docs/LIMITS.md](docs/LIMITS.md) (honest limits), [docs/lessons.md](docs/lessons.md) (failures and fixes).
