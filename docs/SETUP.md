# MyGuard setup guide

This guide sets up the whole system: GitHub repo, server, website login, and the phones.

You need:

- A GitHub account (the repo owner).
- A free Cloudflare account (for the server and its database).
- A free VirusTotal account (for the API key).
- The phone(s), for example the Oppo A6t 5G (ColorOS).

You can do almost everything from the phone browser. The one exception is `wrangler` on a computer; the optional GitHub workflow in step 4 avoids it.

---

## 1. Put the code in a private GitHub repo named MyGuard

1. On GitHub, tap **+ → New repository**.
2. Name: `MyGuard`. Select **Private**. Do not add a README.
3. Push the code from the project folder (or upload it through the GitHub tools you normally use):

```bash
git remote add origin https://github.com/<your-name>/MyGuard.git
git push -u origin HEAD:main
```

Check: the repo shows `server/`, `android/`, `docs/`, `.github/`. It is private.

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

Nothing is deployed for you. Do this when your accounts are ready.

### Option A: from GitHub (no computer needed)

1. In the repo: **Settings → Secrets and variables → Actions → New repository secret**. Add these three:
   - `CLOUDFLARE_API_TOKEN` = the token from step 3
   - `CLOUDFLARE_ACCOUNT_ID` = your account id
   - `D1_DATABASE_ID` = the database id
2. Go to **Actions → Deploy server (optional, Cloudflare Workers) → Run workflow** (branch `main`).
   - The workflow does not run on a normal push. It only runs when you start it.
   - If a secret is missing, the run says "Skipped: the Cloudflare secrets are not set" and stays green.
3. When the run is green, open the Cloudflare dashboard → **Workers & Pages → myguard**. The address is `https://myguard.<your-name>.workers.dev`. Write it down.

The deploy applies both database migrations (`0001_init.sql`, `0002_accounts_devices.sql`).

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
| `ALLOWED_EMAIL` | Admin email 1. Default if not set: `workforme903@gmail.com`. |
| `ALLOWED_EMAIL_2` | Admin email 2. Default if not set: `muhammadfha86@gmail.com`. |
| `SESSION_SECRET` | Any long random text, at least 16 characters. For example, run `openssl rand -hex 32`. |
| `VT_API_KEY` | The VirusTotal API key from step 2. |
| `GITHUB_CLIENT_ID` | From step 6. |
| `GITHUB_CLIENT_SECRET` | From step 6. |
| `GROQ_API_KEY` (optional) | Makes the Help chat use a real model (Groq, free tier). Without it, the fixed guide answers. |
| `GEMINI_API_KEY` (optional) | Same, with Google Gemini. Use one of the two. |

(With a terminal you can also use `npx wrangler secret put NAME` in the `server` folder.)

---

## 6. Create the GitHub login (OAuth app) for the admins

1. GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Application name: `MyGuard`.
3. Homepage URL: `https://myguard.<your-name>.workers.dev`.
4. Authorization callback URL: `https://myguard.<your-name>.workers.dev/auth/callback`.
5. Register application. Copy the **Client ID**. Tap **Generate a new client secret** and copy it.
6. Add both values as Worker secrets `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` (step 5).

Check: open `https://myguard.<your-name>.workers.dev` on the phone.
- You see only a **Username / Password** form and **Sign in**. The login page has no GitHub button and no admin link.
- Your admin sign-in link is `https://myguard.muhammadfha86.workers.dev/auth/github` (use the address of your own Worker in place of `myguard.muhammadfha86`). Open it directly in the browser. Keep this address private: it is not linked on any page.
- Sign in with GitHub from one of the two admin emails. You reach the MyGuard page with an **Admin** badge.
- A different GitHub account gets "This account is not allowed".
- There is no sign-up form. Other users are made in the admin panel (step 8).

---

## 7. Connect your main phone

1. Open your admin sign-in link (step 6) and sign in as admin.
2. Open the **Devices** tab. No device exists yet: tap **Create the main phone key** (or tap **Make pairing code**).
3. If you made a **device key**: copy it now (it is shown one time only) and keep it for the next step.
4. In GitHub: **Actions → Build Android APK**. Open the newest run and download the artifact **MyGuard-debug-apk** (a zip).
5. Unzip it on the phone and open `app-debug.apk`. Allow "Install unknown apps" for the browser or Files app when asked.
6. Open **MyGuard**. Type the server address and the pairing code (or the device key). Tap **Connect with pairing code** (or **Save device key**).
   - Good: "Connected: …" or "Saved. The server accepted the key."
   - Wrong code: "Not connected: The pairing code is wrong or too old."
7. Tap **Scan now** on the Dashboard. The first scan can take about a minute. The website then shows the apps.

The phone without a linked account uses the app lock with a **PIN** (set it in the app: Settings → App lock → Set PIN).

---

## 8. Create user accounts and connect other phones (admin)

1. Website → **Users** tab → **Create a user**: username (for example `joshua`) and a password (8+ characters). Tap **Create user**.
2. Website → **Devices** tab → **Connect a new device**: type a phone name, pick the account (for example `joshua`), tap **Make pairing code**.
3. Copy the code (it works one time, for 15 minutes). Type it in the MyGuard app on that phone with the server address, and tap **Connect with pairing code**.
4. On that phone, the app lock asks for the account password (or a PIN that the user sets). The user can also sign in on the website with the username and password and sees only their own phone.
5. **Reset password** / **Disable** a user: Users tab. Disable stops login and stops that user's phones from sending scans.
6. **Make main** moves the Main badge. **Disconnect** stops a device key at once. **New device key** makes a new key for a device (shown one time).
7. The Devices tab also shows each device's health: app version, last check-in, last scan, hidden app count, problems with a short fix hint.

---

## 9. Phone settings (Device checks)

Open **Device checks** in the app and do these:

1. **Exact alarms** (Android 12+): tap **Open exact alarm setting** and allow MyGuard. Without it, MyGuard still sets the alarm, but Android can run it late.
2. **ColorOS background**: tap **Open MyGuard app info**, then allow **Auto-launch** and **Allow background activity** (or "Don't optimize"). On many ColorOS versions: Phone Manager → App management → Auto-launch, or Settings → Battery → More settings → Auto-launch. Names can differ on your ColorOS version.
3. **Notifications**: allow them. Android 13+ also asks with a pop-up.
4. **Battery optimization**: tap **Ask to turn off battery optimization** and allow it.

Come back to **Device checks**. The screen shows the live state and any problem with a "Fix:" line.

---

## 10. Turn on GitHub secret scanning (recommended)

1. Open the repo on GitHub → **Settings → Code security**.
2. Turn on **Secret scanning** and **Push protection** (free for public repos; private repos need GitHub Secret Protection).
3. If GitHub asks for a plan, you can skip this; the code never stores keys in the repo.

Also on the same page: **Dependabot alerts** can be turned on to get alerts for the weekly Dependabot pull requests.

---

## 11. Daily use

- Keep the website open in a browser tab, or open **Settings → Sign in to server** inside the app.
- **Dangerous** apps send a notification. Tap it to open the uninstall screen (or App info for a system app). Mark an app **Trust** on the website to stop its notifications. It still shows in the list with its label.
- MyGuard scans every 10 minutes. It sends data only when something changed, on the hourly full scan, or when you tap **Scan now**. With no internet, scans wait on the phone and are sent later.
- Hidden apps: app → Settings → Hidden apps. They are still scanned and checked, only not shown.
- Wi-Fi guard: checks the network for a proxy, captive portal, odd DNS and a new network. Manual network scan is a separate button.
- VPN filter: pick apps to block from the internet. Limits are shown in the app.
- After a phone restart, scans start again after you unlock the phone the first time.

Read [LIMITS.md](LIMITS.md) for what Android does not let MyGuard see or do. Read [TESTING.md](TESTING.md) for the test steps.
