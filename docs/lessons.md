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