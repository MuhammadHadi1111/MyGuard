# MyGuard setup guide

This guide sets up the whole system: GitHub repo, server, website login, and the phone app.

You need:

- The GitHub account that has your email address.
- A free Cloudflare account (for the server and its database).
- A free VirusTotal account (for the API key).
- The phone (Oppo A6t 5G, ColorOS).

You can do almost everything from the phone browser. The one exception is `wrangler` on a computer; the optional GitHub workflow in step 4 avoids it.

---

## 1. Put the code in a private GitHub repo named MyGuard

If GitHub is connected in Freebuff, use that. If not:

1. On GitHub, tap **+ → New repository**.
2. Name: `MyGuard`. Select **Private**. Do not add a README.
3. Push the code from the project folder:

```bash
git remote add origin https://github.com/<your-name>/MyGuard.git
git push -u origin HEAD:main
```

Check: the repo shows `server/`, `android/`, `docs/` and `.github/`. It is private.

---

## 2. Get a VirusTotal API key

1. Sign in at virustotal.com (free account).
2. Open your profile → **API key** → copy the key.

Keep this key private. It goes on the server only. Never put it in the app or the repo.

---

## 3. Create the Cloudflare database and API token

1. Sign in at dash.cloudflare.com (free plan is enough).
2. **Storage & Databases → D1 → Create database**. Name: `myguard-db`. Create it.
3. Open the database and copy its **Database ID** (a long dash-separated id).
4. Open **My Profile → API Tokens → Create Token**. Use the template **Edit Cloudflare Workers**, and add the permission **Account → D1 → Edit**. Create the token and copy it.
5. Copy your **Account ID** from **Workers & Pages** (right side of the overview page).

---

## 4. Deploy the server

### Option A: from GitHub (no computer needed)

1. In the repo: **Settings → Secrets and variables → Actions → New repository secret**. Add these three:
   - `CLOUDFLARE_API_TOKEN` = the token from step 3
   - `CLOUDFLARE_ACCOUNT_ID` = your account id
   - `D1_DATABASE_ID` = the database id
2. Go to **Actions → Deploy server (optional, Cloudflare Workers) → Run workflow** (branch `main`).
3. When the run is green, open the Cloudflare dashboard → **Workers & Pages → myguard**. The address is `https://myguard.<your-name>.workers.dev`. Write it down.

### Option B: from a computer terminal

```bash
cd server
npm install
npx wrangler login
# paste the Database ID into server/wrangler.toml -> database_id
npx wrangler d1 migrations apply myguard-db --remote
npx wrangler deploy
```

The deploy prints the address `https://myguard.<your-name>.workers.dev`.

---

## 5. Add the server secrets

In the Cloudflare dashboard: **Workers & Pages → myguard → Settings → Variables and Secrets → Add**. Type: **Secret**. Add each one:

| Name | Value |
| --- | --- |
| `ALLOWED_EMAIL` | The email address that may log in. It must be a **verified** email in your GitHub account (GitHub → Settings → Emails). |
| `SESSION_SECRET` | Any long random text, at least 16 characters. For example, run `openssl rand -hex 32`. |
| `VT_API_KEY` | The VirusTotal API key from step 2. |
| `GITHUB_CLIENT_ID` | From step 6. |
| `GITHUB_CLIENT_SECRET` | From step 6. |

(With a terminal you can also use `npx wrangler secret put NAME` in the `server` folder.)

---

## 6. Create the GitHub login (OAuth app)

1. GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Application name: `MyGuard`.
3. Homepage URL: `https://myguard.<your-name>.workers.dev`.
4. Authorization callback URL: `https://myguard.<your-name>.workers.dev/auth/callback`.
5. Register application. Copy the **Client ID**. Tap **Generate a new client secret** and copy it.
6. Add both values as Worker secrets `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` (step 5).

Check: open `https://myguard.<your-name>.workers.dev` on the phone.
- You see **Sign in with GitHub**.
- Sign in with your GitHub account. You reach the MyGuard page.
- A different GitHub account gets "This account is not allowed". There is no other way in.

---

## 7. Create the device key and install the app

1. On the website: **Settings → Device key → Create a device key**. Copy the key now; it is shown one time only. The server keeps only a hash of it.
2. In GitHub: **Actions → Build Android APK**. Open the newest run and download the artifact **MyGuard-debug-apk** (a zip).
3. Unzip it on the phone and open `app-debug.apk`. Allow "Install unknown apps" for the browser or Files app when asked.
4. Open **MyGuard**. Paste the server URL and the device key. Tap **Save and test**.
   - Good: "Saved. The server accepted the key."
   - Wrong key: "Not saved: Device key is wrong."
5. Tap **Scan now**. The first scan can take about a minute. The website then shows the apps.

To change the key later: create a new key on the website, then paste it in the app's **Settings** card. The website also has a **Create a new key (rotate)** button. The old key stops working at once.

---

## 8. Phone settings (Help and permissions)

Open **Help and permissions** in the app and do these:

1. **Exact alarms** (Android 12+): tap **Open exact alarm setting** and allow MyGuard. Without it, MyGuard still sets the alarm, but Android can run it late.
2. **ColorOS background**: tap **Open MyGuard app info**, then allow **Auto-launch** and **Allow background activity** (or "Don't optimize"). On many ColorOS versions: Phone Manager → App management → Auto-launch, or Settings → Battery → More settings → Auto-launch. Names can differ on your ColorOS version.
3. **Notifications**: allow them. Android 13+ also asks with a pop-up.
4. **Battery optimization**: tap **Ask to turn off battery optimization** and allow it.

Come back to the app's main screen. The status card should show "Exact alarms: allowed", "Notifications: allowed" and "Battery optimization: off for MyGuard (good)".

---

## 9. Daily use

- Keep the website open in a browser tab. It updates by itself every 5 seconds.
- **Dangerous** apps send a notification. Tap it to open the uninstall screen (or App info for a system app). Mark an app **Trust** on the website to stop its notifications. It still shows in the list with its label.
- MyGuard scans every 10 minutes. It sends data only when something changed, on the hourly full scan, or when you tap **Scan now**.
- After a phone restart, scans start again after you unlock the phone the first time.

Read [LIMITS.md](LIMITS.md) for what Android does not let MyGuard see.
