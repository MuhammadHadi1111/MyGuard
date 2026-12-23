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

The deploy applies all database migrations (`0001_init.sql`, `0002_accounts_devices.sql`, `0003_email_admin_alerts.sql`). If the site was already deployed before, run the deploy again after a server update: a push alone does not change the live site.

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
| `ALLOWED_EMAIL` | Admin email 1. Default if not set: `workforme903@gmail.com`. Also the only emails that may set an admin password. |
| `ALLOWED_EMAIL_2` | Admin email 2. Default if not set: `muhammadfha86@gmail.com`. |
| `SESSION_SECRET` | Any long random text, at least 16 characters. For example, run `openssl rand -hex 32`. |
| `VT_API_KEY` | The VirusTotal API key from step 2. |
| `GITHUB_CLIENT_ID` | Optional. Backup admin way in (step 6). |
| `GITHUB_CLIENT_SECRET` | Optional. Backup admin way in (step 6). |
| `GROQ_API_KEY` (optional) | Makes the Help chat use a real model (Groq, free tier). Without it, the fixed guide answers. |
| `GEMINI_API_KEY` (optional) | Same, with Google Gemini. Use one of the two. |

(With a terminal you can also use `npx wrangler secret put NAME` in the `server` folder.)

---

## 6. Sign in as admin (email and password) and the GitHub backup

### First sign in: choose your admin password

1. Open `https://myguard.<your-name>.workers.dev` on the phone.
2. Type one of the two admin emails (`workforme903@gmail.com` or `muhammadfha86@gmail.com`) and any password. Tap **Sign in**.
3. Because that admin email has no password yet, the page opens **Set your password**: type a password with **12 or more characters** twice. Tap **Save password and sign in**.
4. You reach the MyGuard page with an **Admin** badge. From now on, sign in with that email and password like everyone else.

**Do this at once, on both admin emails.** Until an admin email has a password, anyone who types that email on the login page gets the "Set your password" page. If someone else claims it first, you still have the GitHub backup below: a GitHub sign in is always accepted, and from the panel you can refuse the other session and see every sign in in the **Alerts** tab. No other email can set a password or make an account.

### GitHub backup (private link, keep it private)

The login page has no GitHub button. The GitHub sign in is a backup way in and keeps working if you forget your admin password:

1. GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Application name: `MyGuard`.
3. Homepage URL: `https://myguard.<your-name>.workers.dev`.
4. Authorization callback URL: `https://myguard.<your-name>.workers.dev/auth/callback`.
5. Register application. Copy the **Client ID**. Tap **Generate a new client secret** and copy it.
6. Add both values as Worker secrets `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` (step 5).
7. Open `https://myguard.<your-name>.workers.dev/auth/github` directly in the browser (use the address of your own Worker in place of `myguard.muhammadfha86`). Sign in with GitHub from one of the two admin emails.
   - A different GitHub account gets "This account is not allowed".
   - A GitHub sign in is accepted at once and creates an accepted alert with method `github`. It does not change or replace your password.

Check:
- The login page shows only **Email**, **Password**, **Sign in**, and the line "No self sign up. User accounts are made by an admin in the admin panel." There is no GitHub button and no admin link.
- Your admin sign-in link is `https://myguard.muhammadfha86.workers.dev/auth/github`. It is not linked on any page.

---

## 7. Connect your main phone

1. Sign in as admin (step 6).
2. Open the **Devices** tab. No device exists yet: tap **Create the main phone key** (or tap **Make pairing code**).
3. If you made a **device key**: copy it now (it is shown one time only) and keep it for the next step.
4. In GitHub: **Actions → Build Android APK**. Open the newest run and download the artifact **MyGuard-debug-apk** (a zip).
5. Unzip it on the phone and open `app-debug.apk`. Allow "Install unknown apps" for the browser or Files app when asked.
6. Open **MyGuard**. Type the server address and the pairing code (or the device key). Tap **Connect with pairing code** (or **Save device key**).
   - Good: "Connected: …" or "Saved. The server accepted the key."
   - Wrong code: "Not connected: The pairing code is wrong or too old."
7. Tap **Scan now** on the Dashboard. The first scan can take about a minute. The website then shows the apps.

The phone without a linked account uses the app lock with a **PIN** (set it in the app: Settings → App lock → Set PIN).

The main phone (the device with the **Main** badge) also shows a **Sign in alerts** card on the Dashboard and gets a phone notification for every admin sign-in alert (step 9).

---

## 8. Create user accounts and connect other phones (admin)

1. Website → **Users** tab → **Create a user**: the person's email (for example `joshua@example.com`) and a password (8+ characters). Tap **Create user**.
2. Website → **Devices** tab → **Connect a new device**: type a phone name, pick the account by email (for example `joshua@example.com`), tap **Make pairing code**.
3. Copy the code (it works one time, for 15 minutes). Type it in the MyGuard app on that phone with the server address, and tap **Connect with pairing code**.
4. On that phone, the app lock asks for the account password (or a PIN that the user sets). The user can also sign in on the website with the email and password and sees only their own phone.
5. **Reset password** / **Disable** a user: Users tab. Disable stops login and stops that user's phones from sending scans.
6. **Make main** moves the Main badge (and the sign-in alert card and notifications). **Disconnect** stops a device key at once. **New device key** makes a new key for a device (shown one time).
7. The Devices tab also shows each device's health: app version, last check-in, last scan, hidden app count, problems with a short fix hint.

Normal users never see the admin panel. Other emails cannot sign up: only an admin makes accounts.

---

## 9. Sign in alerts and Accept / Refuse

Every sign in to either admin email creates an alert row, with the time, the admin email, the IP address, the country (when Cloudflare knows it), a short device summary, and the result. This includes a wrong password try on an admin email. No email is sent for any alert; results stay in the app and on the site.

- **Admin panel → Alerts tab:** all alerts, newest first, with a red unread count on the dashboard until you open the tab. The **three newest** pending alerts have **Accept** and **Refuse** buttons.
- **Phone (main device only):** a **Sign in alerts** card on the Dashboard, and a phone notification when a new alert arrives. The card names the newest alerts; Accept and Refuse are done on the website.
- **Pending sign in:** the first password sign in of each admin email is accepted at once (so you cannot lock yourself out). Any later sign in with an admin email waits on a page that shows the details with two buttons:
  - **Accept** lets that session continue.
  - **Refuse** signs that session out at once and records it as refused. The person then sees "Wrong email or password." on the login page.
- **Accept or refuse from a trusted session:** in the admin panel Alerts tab, a session you already accepted can accept or refuse the three newest pending alerts. Use this when a new sign in is waiting on another phone or browser.
- **Wrong password tries** are shown in the list and on the phone as a notice; they are not pending and need no button. After 10 failed tries in 15 minutes the email is blocked for 15 minutes, as before.
- **GitHub backup sign in** (`/auth/github`) is always accepted, creates an alert, and can accept or refuse pending alerts.

---

## 10. Phone settings (Device checks)

Open **Device checks** in the app and do these:

1. **Exact alarms** (Android 12+): tap **Open exact alarm setting** and allow MyGuard. Without it, MyGuard still sets the alarm, but Android can run it late.
2. **ColorOS background**: tap **Open MyGuard app info**, then allow **Auto-launch** and **Allow background activity** (or "Don't optimize"). On many ColorOS versions: Phone Manager → App management → Auto-launch, or Settings → Battery → More settings → Auto-launch. Names can differ on your ColorOS version.
3. **Notifications**: allow them. Android 13+ also asks with a pop-up.
4. **Battery optimization**: tap **Ask to turn off battery optimization** and allow it.

Come back to **Device checks**. The screen shows the live state and any problem with a "Fix:" line.

---

## 11. Turn on GitHub secret scanning (recommended)

1. Open the repo on GitHub → **Settings → Code security**.
2. Turn on **Secret scanning** and **Push protection** (free for public repos; private repos need GitHub Secret Protection).
3. If GitHub asks for a plan, you can skip this; the code never stores keys in the repo.

Also on the same page: **Dependabot alerts** can be turned on to get alerts for the weekly Dependabot pull requests.

---

## 12. Daily use

- Keep the website open in a browser tab, or open **Settings → Sign in to server** inside the app.
- **Dangerous** apps send a notification. Tap it to open the uninstall screen (or App info for a system app). Mark an app **Trust** on the website to stop its notifications. It still shows in the list with its label.
- MyGuard scans every 10 minutes. It sends data only when something changed, on the hourly full scan, or when you tap **Scan now**. With no internet, scans wait on the phone and are sent later.
- Hidden apps: app → Settings → Hidden apps. They are still scanned and checked, only not shown.
- Wi-Fi guard: checks the network for a proxy, captive portal, odd DNS and a new network. Manual network scan is a separate button.
- VPN filter: pick apps to block from the internet. Limits are shown in the app.
- After a phone restart, scans start again after you unlock the phone the first time.

Read [LIMITS.md](LIMITS.md) for what Android does not let MyGuard see or do. Read [TESTING.md](TESTING.md) for the test steps.
