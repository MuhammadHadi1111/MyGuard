# MyGuard: lessons (failures and fixes)

This file lists every real failure found while building MyGuard, and what was done about it.

## 1. `git push` failed: no credential in the build machine

- **Symptom:** `fatal: could not read Username for 'https://github.com'`.
- **Cause:** the build machine has no GitHub token.
- **Fix:** files were sent with the GitHub API file tools instead of `git push`. On a computer with a logged-in `git`, `git push` works normally.

## 2. Binary files could not be sent with the file tools

- **Symptom:** `android/gradle/wrapper/gradle-wrapper.jar` (43 KB binary) and `server/package-lock.json` (100 KB) cannot go through the text-only file tools.
- **Fix:** `android.yml` uses `gradle/actions/setup-gradle` + the `gradle` command (no wrapper jar needed). `server-deploy.yml` uses `npm install` instead of `npm ci` (no lockfile needed). Local `./gradlew` still works as before.

## 3. Deploy workflow failed on every server push

- **Symptom:** "Deploy server (optional)" failed at the setup-node npm cache step, then at the missing `D1_DATABASE_ID` secret.
- **Cause:** no lockfile in the repo, and the Cloudflare secrets are not set.
- **Fix:** removed the npm cache and the lockfile requirement. In milestone L the workflow runs only by manual start, and it checks the secrets first and skips with a clear log line when they are missing.

## 4. Hidden apps must not leak through counts or history

- **Symptom (found while designing milestone E):** if only the app list skipped hidden apps, the Dangerous count, alerts and the history entry would still show them.
- **Fix:** hidden apps are filtered in one place (`loadVerdicts`), so counts, alerts, reasons, the app list and scan history all exclude them. The scan stores counts without hidden apps. The admin overview has a separate "hidden count" line.

## 5. Login rate limit must count failures, not successes

- **Symptom (found while designing milestone A):** a simple counter would lock out a correct login after a few good logins from the same network.
- **Fix:** failed attempts are stored with a time stamp; a correct login clears the rows for that key. The check is 10 failures in 15 minutes.

## 6. Password reset must end old sessions

- **Symptom (found while designing milestone A):** a copied session cookie kept working after the admin reset the password.
- **Fix:** each user row has a session version. A password reset (or disable) increases it, and older cookies are rejected.

## 7. PBKDF2 in Cloudflare Workers is limited to 100,000 rounds

- **Cause:** Workers WebCrypto refuses more than 100,000 PBKDF2 rounds.
- **Fix:** passwords use PBKDF2-SHA256 with 100,000 rounds and a random 16-byte salt. The stored value is `pbkdf2$iterations$salt$hash`. Plain passwords are never stored or logged.

## 8. Multiple devices break the one-device tables

- **Symptom (found while designing milestone G):** `apps` was keyed only by package and `device_status` had one row (`id = 1`).
- **Fix:** migration `0002` gives `apps` a `(device_id, package)` key, adds `device_id` to `scans`, moves device facts into the `devices` table, and copies the old main-phone data to device 1 so the existing device key keeps working.

## 9. A VPN filter cannot block apps by "excluding" them

- **Cause:** `addDisallowedApplication` sends an app around the VPN (direct to the network), which is the opposite of blocking.
- **Fix:** the filter adds only the selected apps to the VPN with route `0.0.0.0/0`, and the service drops every packet it reads. Other apps are not in the VPN and work normally. Limits are shown in the app: only one VPN can run (Android shows a key icon), it cannot stop a hacker, cannot see other devices' traffic, and cannot run while another VPN is on.

## 10. Wi-Fi "open network" and Wi-Fi name need location permission

- **Cause:** Android 10+ hides the SSID and the security type from apps that do not ask for location. MyGuard does not ask for location.
- **Fix:** the guard checks what Android allows without location: proxy, captive portal, DNS servers, gateway fingerprint (to spot a new network), and says plainly in the app that the Wi-Fi name and the open/closed state are not readable without location.

## 11. Network change broadcasts are restricted in the background

- **Cause:** since Android 8, `CONNECTIVITY_ACTION` is not sent to manifest receivers.
- **Fix:** the Wi-Fi guard runs on a manifest receiver (where Android still sends it), on a live network callback while the app is open, on each 10-minute scan, and on app open. The app and docs say this instead of promising instant checks in all cases.

## 12. Local network scan cannot list every device

- **Cause:** Android blocks the ARP table for normal apps without root.
- **Fix:** the manual scan shows only the phone's own network info and hosts that answer a short TCP probe. The limits card says so.

## 13. CodeQL, Dependabot and ZAP

- **CodeQL / Dependabot:** workflows added in milestone M. They run on GitHub; results arrive on the Security tab and as pull requests. They could not be run on the build machine.
- **ZAP baseline:** the scan needs a running HTTPS site (the deployed Worker). The workflow runs only by manual start with the site URL, and logs a clear skip line when the URL or the site is not reachable. No findings were available to fix in this round.
- **GitHub secret scanning:** these steps must be done by the repo owner (Settings → Code security). Written in docs/SETUP.md.

## 14. Android build failed: nullable `applicationInfo`

- **Symptom:** `Argument type mismatch: actual type is 'ApplicationInfo?', but 'ApplicationInfo' was expected` in the hidden apps list and the VPN filter app list.
- **Cause:** newer Android SDK types mark `PackageInfo.applicationInfo` as nullable.
- **Fix:** check for null and fall back to the package name as the label.

## 15. Android build failed: `ParcelFileDescriptor.inputStream`

- **Symptom:** `Unresolved reference 'inputStream'` in the VPN filter service.
- **Cause:** `ParcelFileDescriptor` has no `inputStream` property in Kotlin.
- **Fix:** read from `java.io.FileInputStream(fd.fileDescriptor)` and drop every packet read.

## 16. Server tests failed on hidden apps: history app count still included them

- **Symptom:** `history[0].appCount` was 2 while the visible list had 1 app.
- **Cause:** the scan stored `apps.length` (all apps) instead of the non-hidden count.
- **Fix:** store the count of visible apps in the scan row. Hidden apps stay out of the history, the counts and the detail view.

## 17. Test bug: POST on a GET route

- **Symptom:** a test expected 200 from `/api/verdicts` after re-enabling a user, but got 404.
- **Cause:** the test helper sent POST; the route is GET only.
- **Fix:** test sends GET. The app really sends GET.

## 18. Inline page script had no test

- **Cause:** a broken character in the big inline script would only show up in a browser.
- **Fix:** `server/test/page.test.ts` parses the inline script with `new Function` (syntax check only), checks the admin and user tabs, and checks the login page.

## 19. CodeQL on a private repository

- **Cause:** GitHub only uploads code scanning results for private repos with GitHub Advanced Security.
- **Fix:** the CodeQL workflow runs on push, pull request, a weekly schedule and by hand. The analyze step is `continue-on-error: true`, so the run stays green when the upload is not allowed. docs/TESTING.md says what you will see. Nothing else in the repo depends on it.

## 20. ZAP baseline cannot run without a live site

- **Cause:** ZAP needs the deployed Worker URL, and the build machine here has no deployed site and no Docker.
- **Fix:** the workflow runs only by hand, takes the site URL as input, passes it through an env variable (not pasted into the script), checks that the site answers first, and logs "Skipped: …" if not. ZAP runs passive checks only (`fail_action: false`). No findings were available in this round; any future finding goes here.

## 21. GitHub enforces one main device badge

- **Cause:** `Make main` on a second device could leave two devices with `is_main = 1`.
- **Fix:** `setMainDevice` uses a D1 batch that clears the old main flag and sets the new one in one transaction. Tested in api.test.ts.

## 22. A GitHub Release needs `contents: write`

- **Cause:** the workflow had `permissions: contents: read` (top level). Creating a release with `GITHUB_TOKEN` fails with 403 otherwise.
- **Fix:** the build job asks for `permissions: contents: write`. Only a run on `refs/heads/main` publishes. The workflow deletes the old `latest` release and tag first, then creates `latest` at the pushed commit with the APK attached (`MyGuard-<versionName>.apk`), title and notes one line: "MyGuard APK". The artifact upload stays as before.

## 23. A debug APK from CI cannot update the old app

- **Symptom (found while planning round 2):** every GitHub runner creates a fresh debug keystore, so each build had a different signing key. Android then refuses to install the new APK over the old one ("App not installed") and keeps the old app.
- **Fix:** a fixed test key was made once with `keytool` (`CN=MyGuard`, alias `myguard`) and stored as base64 text in `android/keystore.b64` (text, because binary files cannot be pushed with the text-only tools). `android/app/build.gradle.kts` decodes it into the build folder and uses it as the debug signing config, locally and in CI. The APK signature was checked with `apksigner verify --print-certs` (SHA-256 `ea2d74c1…192c044`), the same as the key. The same `applicationId` means an installed update keeps the app data: PIN, server URL, history. `SecureStore` uses the Android Keystore, which also survives app updates. Keystore passwords are the standard debug ones; the key is not a secret and is only for this private sideloaded app.

## 24. `mipmap-anydpi` broke the Android resource link

- **Symptom:** after moving the adaptive icons from `mipmap-anydpi-v26` to `mipmap-anydpi` (lint `ObsoleteSdkInt`), the build failed: `resource mipmap/ic_launcher not found` in the manifest.
- **Cause:** AAPT2 only links `<adaptive-icon>` in a `-v26` folder, even with `minSdk 26`.
- **Fix:** the folder stays `mipmap-anydpi-v26`. `android/app/lint.xml` ignores `ObsoleteSdkInt` for that one folder, with a comment that says why.

## 25. `java.util.Base64` in `build.gradle.kts`

- **Symptom:** `Unresolved reference: util` in the signing config.
- **Cause:** in the Kotlin build script `java` is Gradle's Java extension, not the package.
- **Fix:** `import java.util.Base64` at the top of the file and use `Base64.getMimeDecoder()`.

## 26. The lint fix for `DataExtractionRules` raised a second warning

- **Symptom:** after adding `android:dataExtractionRules`, lint warned that it only applies from Android 12 and `minSdk` is 26.
- **Fix:** add `android:fullBackupContent="false"` next to `allowBackup="false"` (backup stays off for every Android version).

## 27. Security review: two logins in the same second got the same session token

- **Symptom (found by the new test, not by a user):** two logins in the same second returned byte-identical cookies because the token held only role, id and timestamps.
- **Fix:** every token now carries a random 12-byte nonce (`j`). Test: two logins give two different tokens; a tampered token and a token signed with an older secret are rejected.

## 28. Security review: hidden app names leaked through `/api/state`

- **Symptom:** the state API sent `hiddenPackages` (the package names of hidden apps) to the website, while the rule says hidden apps are hidden on the website too.
- **Fix:** removed the field and its query. Only `hiddenCount` is sent. Test updated: `hiddenPackages` is `undefined`.

## 29. Security review: help chat had no CSRF check on cookie auth

- **Symptom:** `POST /api/help` accepted a cookie-authenticated request from any form page (device-key calls were not affected).
- **Fix:** when the session cookie is used, `/api/help` now needs the `x-myguard: web` header and a same-site origin (same guard as the admin POSTs). The page's help script sends the header; page test checks it.

## 30. Security review: login and logout forms could be posted from another site

- **Symptom:** a different site could log the visitor into an account the attacker chose (login CSRF) or log them out.
- **Fix:** `POST /auth/login` and `POST /logout` refuse a request whose `Origin` header belongs to another host (403). Requests without an `Origin` header (old browsers, scripts with no cookie) still follow the normal checks. Test: cross-site origin gets 403 and no cookie; same-origin origin logs in.

## 31. Security review: no size limit on scan uploads

- **Symptom:** the scan route read any JSON body and only checked `apps.length` and text lengths after parsing; a huge body was parsed in memory first.
- **Fix:** `MAX_SCAN_BYTES = 2_000_000`. The route rejects a larger `Content-Length` and also reads the body as text and rejects text over the limit, with 413 and `{"error":"The scan is too large."}`. Test sends a 2.1 MB body and expects 413.

## 32. Security review: error logs could carry request details

- **Symptom:** `console.error('scan failed', err)` and the other handlers logged the whole error object (stack, possibly payload values).
- **Fix:** one helper `logError(what, err)` logs only `what: ErrorName: message` with the message cut to 200 characters. A test spies on `console.log`/`console.error` during a failed login, a bad device key and a bad pairing code and checks that no password, device key or session token appears.

## 33. Security review: headers, and the items checked and kept

- **Added:** `Strict-Transport-Security` on HTTPS only (not on plain http / local tests), `Permissions-Policy: geolocation=(), camera=(), microphone=(), usb=()`. Already present and now covered by tests: CSP with `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.
- **Session cookie:** HttpOnly, SameSite=Lax, Secure on HTTPS, `Max-Age` 30 days; HMAC-signed; expired tokens rejected; secret change ends all sessions. Tested.
- **Login rate limit:** 10 failures per 15 minutes per IP and per username. A test now shows the username limit also blocks across different IP addresses, and that another username from the same IP still works.
- **Password reset:** there is no email reset token at all (so no token to steal or replay). An admin sets the password in the Users tab with the admin session and the CSRF header; the user's session version goes up, so old cookies stop working (covered by existing auth/api tests). Kept as is.
- **Pairing code:** 8 characters from a 32-character alphabet (40 bits), 15 minutes, one use (the hash is cleared on use), 20 tries per 15 minutes per IP. Tested in existing api tests (one-time use, wrong or old code).
- **Device key:** only the SHA-256 hash is stored, compared in constant time, rotation and disconnect stop the old key at once. Tested in existing api tests.
- **Authorization / IDOR:** every admin route checks the admin role; every device route resolves the device from the key, and `/api/state`, `/api/scans/:id`, `/api/trust` check ownership. Existing tests for a user reading another device (403/404) pass unchanged.

## 34. Round 3: the login page must stay quiet about the admin way in

- **Symptom:** the first draft of the new login page added the line "Admins set their password on the first sign in." and the existing tests (and the round-2 rule that `/login` shows no admin hints) failed.
- **Cause:** the page text leaked how admin sign in works to anyone who opens the site.
- **Fix:** the login page keeps the old neutral line ("No self sign up. User accounts are made by an admin in the admin panel."). The **Set your password** page appears only after an admin email is typed on the login form, and `/auth/github` stays unlinked. A test checks that `/login` and the set-password page contain no "github".

## 35. Round 3: a waiting admin sign in must be blocked at the API, not only on the page

- **Symptom (found while designing the Accept / Refuse flow):** a pending admin session could open `/app` and see the Accept page, but the page script would still call `/api/state` and `/api/admin/*` with the pending cookie.
- **Fix:** the session token carries the pending alert id (`p`). One middleware, placed right after the security headers and before every `/api` route, answers 403 for a pending session on all `/api/*`. `currentSession` also returns null when the pending alert is refused or missing, so a refused session cannot come back. Tests: pending session gets 403 on `/api/state` and `/api/admin/overview`, and 401 after Refuse.

## 36. Round 3: one pending alert = one decision, and only the three newest in the panel

- **Cause:** the panel button and the pending page both change the same alert. A pending session that could decide any alert could accept an old one to unlock itself.
- **Fix:** `POST /auth/approve` from a pending session decides only its own alert and only while it is still pending. A trusted session uses `POST /api/admin/alerts/decide`, which accepts only the three newest pending alerts (older ones get 400 "Only the three newest alerts can be accepted or refused here."). Test: the oldest of four pending alerts is refused with 400; a pending session can accept its own alert and gets 400 for another alert id.

## 37. Round 3: email login with old username rows

- **Cause:** `users` had a unique `username` and no `email`. Existing rows must keep working, and new logins are emails.
- **Fix:** migration `0003` adds `email` and a unique index on `lower(email)` (NULL rows are allowed many times). New users get `username = email = lower(email)`. Lookup is `(email IS NOT NULL AND lower(email) = ?) OR (email IS NULL AND lower(username) = ?)`. Device queries use `COALESCE(u.email, u.username) AS user_email`. The API sends `email` (falling back to `username` for old rows), and the app falls back too. Test inserts a row with a NULL email and signs in with the mixed-case username.

## 38. Round 3: the phone must not buzz for old alerts on the first fetch

- **Cause:** the main phone keeps the last alert id it notified about. A fresh install or first check would treat every stored alert as new.
- **Fix:** `RiskNotifier.notifySignInAlerts` sets the baseline on the first non-empty list (no notification) and after that notifies only for ids above the saved one, at most three per check, on the `signin` channel. The card on the Dashboard shows the newest five alerts from a small JSON cache saved by `ScanEngine`.

## 39. Round 3: test helper hid the device summary

- **Symptom:** the approval page test failed: it expected "Chrome on Android" but the alert summary was "Unknown device".
- **Cause:** the `formLogin` test helper sent no `User-Agent` header.
- **Fix:** the helper now sends a real Android Chrome user agent. No product code changed; `summarizeAgent` was already right.

## 40. Round 3: saved account name moved to email

- **Cause:** the app saved the linked account as `account_username`. The server now sends `accountEmail`.
- **Fix:** `Prefs.accountEmail` reads `account_email`; if it is empty it reads the old `account_username`, copies it to `account_email` and removes the old key. `Prefs.setAccountEmail` writes only the new key. `Api` reads `account.email` and falls back to `account.username` (for a server that is not updated yet). No other change to the saved data, so PIN, server URL, history and pairing stay.

## 41. Cleanup audit: dead code and uneven rate limiting

- **Dead code removed:** `USERNAME_RE` (server/src/accounts.ts), `EMAIL_RE` (server/src/signin.ts) and `deleteMeta` (server/src/db.ts) were exported but never used. The duplicate `getMeta`/`setMeta` in accounts.ts was removed; state.ts now reads meta through db.ts.
- **Uneven rate limiting:** `/auth/setup` recorded failures only under the IP key on a bad email, and cleared only the email key on success. It now records and clears both the IP and email keys, and checks both before running, matching `/auth/login`. The disabled-user path in `/auth/login` now records the email key too.
- **Test label:** the test "rate limits by username across different IP addresses" was renamed to "rate limits by email across different IP addresses" to match what it checks.
- **Result:** `npx tsc --noEmit` clean, `npx vitest run` 5 files / 88 tests passed, Android `assembleDebug` + `lintDebug` clean. No test files or helper files were deleted: all five test files and d1.ts are still imported and still matter.

## 42. Logout blocked on old cached pages

- **Cause:** `POST /logout` ran `formPostAllowed(c)`, which refuses the request when the `Origin` header does not match the current host. That happens with an old cached page, a WebView, or a form sent from a slightly different address, so the user saw "Blocked: The request must come from the MyGuard page." and stayed signed in.
- **Fix:** `POST /logout` now always clears the session cookie and redirects to `/login`, whatever the `Origin` header says. A logout is harmless from anywhere, so the Origin check does not apply to it. The other CSRF guards stay as they are. `GET /logout` now does the same, so opening `/logout` in the address bar or a link also signs the person out. Test: a `POST /logout` with a mismatched Origin clears the session and redirects to `/login`, and `GET /logout` does the same.
- **Result:** `npx tsc --noEmit` clean, `npx vitest run` 5 files / 89 tests passed.

## 43. Form posts blocked on mobile privacy browsers (Origin: null)

- **Symptom:** on a phone browser, posting the login form showed "Login blocked. The login form must come from the MyGuard page." `POST /auth/login` with `Origin: null` returned 403. Mobile privacy browsers and Android WebView pages send `Origin: null` on a form post, or no `Origin` at all.
- **Cause:** `formPostAllowed` treated the string `"null"` as a real origin and ran `new URL("null")`, which throws, so it returned false. The same applied to `webPostAllowed` for JSON API calls.
- **Fix:** `formPostAllowed` now allows a missing, empty or `"null"` origin. When a real origin is sent it still checks the host. If the origin is missing or `"null"` but a `Referer` is present, the referer host is checked when it is a real URL; the referer is not required. `webPostAllowed` (the JSON API guard) stays strong: a missing or `"null"` origin is accepted only when the `x-myguard: web` header is present, and a real origin is still host-checked.
- **Applied to:** `/auth/login`, `/auth/setup`, `/auth/approve` (and any other form post using `formPostAllowed`). Logout still skips the check.
- **Tests:** `POST /auth/login` with `Origin: null` reaches the normal login flow; `Origin: https://evil.example` still gets the 403 page. A JSON API call with `x-myguard: web` and `Origin: null` reaches the normal flow.
- **Result:** `npx tsc --noEmit` clean, `npx vitest run` 5 files / 91 tests passed.
