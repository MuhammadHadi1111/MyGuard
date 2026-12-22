# MyGuard

A private security checker for one person's own Android phone (Muhammad Hadi, Oppo A6t 5G, ColorOS).

- **Cloud website** (`server/`): one login (allowlist of one email), stores scans, checks APK hashes with VirusTotal (hashes only), shows every app as **No known problem**, **Check** or **Dangerous** with a reason in simple English.
- **Android app** (`android/`): scans every 10 minutes with AlarmManager exact alarms, sends only what changed, shows notifications for Dangerous apps, and explains the ColorOS settings it needs. No root, no ADB, no always-running service.
- **Wi-Fi scan** (`android/.../wifi/`): an optional screen that only runs when you open it. It is kept separate so it is easy to drop.

Read `docs/LIMITS.md` first. It lists what Android does not let MyGuard see.

## Folders

```
server/            Cloudflare Worker + D1 (SQLite), TypeScript, Hono. Tests in server/test.
android/           Kotlin Android app. No third-party libraries.
  app/src/main/java/com/myguard/app/         scan, alarms, notifications, UI
  app/src/main/java/com/myguard/app/wifi/    optional Wi-Fi scan (separate)
docs/              SETUP.md, TESTING.md, LIMITS.md
.github/workflows/ android.yml (builds the APK), server-deploy.yml (optional server deploy)
```

## Part 1: Deploy the server

The server runs on **Cloudflare Workers** with a **D1** database. The free plan is enough for one person (HTTPS included, no card needed). Full steps with every value are in [docs/SETUP.md](docs/SETUP.md).

Short version (needs a terminal on a computer; or use the optional GitHub workflow below):

```bash
cd server
npm install
npx wrangler login
npx wrangler d1 create myguard-db          # copy the database_id into wrangler.toml

npx wrangler secret put ALLOWED_EMAIL          # the one email allowed to log in
npx wrangler secret put GITHUB_CLIENT_ID       # from a GitHub OAuth app
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler secret put SESSION_SECRET         # any long random text (16+ characters)
npx wrangler secret put VT_API_KEY             # VirusTotal API key (free account)

npx wrangler d1 migrations apply myguard-db --remote
npx wrangler deploy                            # prints https://myguard.<your-name>.workers.dev
```

Then open the URL, sign in with the GitHub account that has `ALLOWED_EMAIL`, go to **Settings**, and create a device key. A cron trigger (`* * * * *`) works the VirusTotal queue: 4 lookups per minute, cached by hash.

**Optional: deploy from GitHub instead.** `.github/workflows/server-deploy.yml` runs type check, tests, migrations and `wrangler deploy` on every push. Add the repository secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `D1_DATABASE_ID` first. The Worker secrets above are still set in Cloudflare.

### Server secrets

| Secret | What it is |
| --- | --- |
| `ALLOWED_EMAIL` | The only email address that can log in. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | A GitHub OAuth app (callback URL: `https://<your-worker>/auth/callback`). |
| `SESSION_SECRET` | Signs the login cookie. 16+ random characters. |
| `VT_API_KEY` | VirusTotal API key. Server only. Never in the app, the page or the repo. |

The GitHub OAuth app must belong to the account whose **verified** email equals `ALLOWED_EMAIL`. All other accounts get a 403 page and no session.

## Part 2: Install the APK

1. Open the repository on GitHub and go to **Actions → Build Android APK** (run it with **Run workflow** if there is no run yet).
2. Open the newest run and download the artifact **MyGuard-debug-apk** (it is a `.zip`).
3. Unzip it on the phone and open `app-debug.apk`. Allow "Install unknown apps" for the browser or Files app when Android asks.
4. Open **MyGuard**. Paste the server URL and the device key from the website (**Settings → Device key**). Tap **Save and test**, then **Scan now**.
5. Open **Help and permissions** in the app and do the three steps: exact alarms, ColorOS auto-launch/background, notifications.

The APK is a debug build signed with the debug key. That is fine for a private app installed by sideloading. Every new workflow run gives a new artifact with the same name.

## Part 3: Use it

- **Website** (phone browser): the page updates live (it polls every 5 seconds). You can trust/untrust apps, see the scan history, rotate the device key, and see the VirusTotal queue. Trusted apps still show in the list but never raise a notification.
- **Phone**: MyGuard scans every 10 minutes. It sends a scan only when something changed, on the hourly full scan, or when you tap **Scan now**.

## Tests

```bash
cd server
npx tsc --noEmit
npx vitest run
```

More: [docs/TESTING.md](docs/TESTING.md) (phone test steps per milestone), [docs/LIMITS.md](docs/LIMITS.md) (honest limits).
