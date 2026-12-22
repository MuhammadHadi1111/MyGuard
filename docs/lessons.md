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
