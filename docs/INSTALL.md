# MyGuard: install on a phone (no computer)

You need only the phone and the internet.

1. Open this link on the phone:
   https://github.com/MuhammadHadi1111/MyGuard/releases/latest
2. Under "Assets", tap **MyGuard-1.2.apk**.
   (If the page shows "MyGuard APK" as the title, the file is right below it.)
3. The browser downloads the file.
   If the browser asks "Download anyway?", tap **Download anyway**.
4. Open the downloaded file.
   In Chrome: tap the download arrow or the file name in the Downloads list.
5. Android says: "For your security, your phone is not allowed to install unknown apps from this source."
   Tap **Settings**.
6. Turn on **Allow from this source**.
7. Tap the back arrow.
8. Tap **Install**.
9. If Play Protect says "Unsafe app blocked", tap **More details** and then **Install anyway**.
   (MyGuard is not on the Play Store. That message is normal for a private app.)
10. Tap **Open**. The MyGuard icon also appears on the home screen.
11. Type the server URL (for example `https://myguard.xxxx.workers.dev`).
12. Type the pairing code from the website (Devices → Connect a new device → Make pairing code).
13. Tap **Connect with pairing code**.
    (Or tap **Save device key** if the website gave you a device key.)
14. Open **Device checks** in the app and do the three steps: exact alarms, background activity, notifications.
15. Go to **Settings → App lock → Set PIN**. Pick 4 to 12 digits. Tap **Save PIN**.
    (If the admin linked your email to this phone, the lock can also take your account password.)
16. Tap **Scan now** on the Dashboard.

## Sign in on the website (email and password)

The MyGuard page asks for **Email** and **Password**. There is no GitHub button and no sign-up form.

- **Admin (the two owner emails):** the first time you sign in, the page asks you to set your password (12+ characters, typed twice). After that, sign in with that email and password. A later sign in shows a page with **Accept** and **Refuse**.
- **Everyone else:** the admin makes your account with your email and a password. Sign in with those. You see only your own phone.
- The owner has a private backup link (`/auth/github`). It is not shown anywhere in the app or on the site.
- The main phone shows a **Sign in alerts** card on the Dashboard and notifies you about sign ins to the admin email.

## Update to a newer version

1. Open the same link: https://github.com/MuhammadHadi1111/MyGuard/releases/latest
2. Tap the new APK file (for example `MyGuard-1.3.apk`).
3. Tap **Install** (or **Update**).
4. Do NOT uninstall the old app first.
   A normal install over the old one keeps the PIN, the server address and the history.
   Uninstalling deletes them.

## If Android says "App not installed"

- The old app was installed from an older build with a different signing key.
  Uninstall the old MyGuard once, then install again.
  This is needed only once, after version 1.1.
- Or the download was cut off. Delete the file and download it again.

## No computer needed

- Nothing here needs a computer, ADB, or a cable.
- On iPhone: MyGuard is an Android app. It does not install on iPhone.
