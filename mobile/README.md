# Android packaging of the field app (PACK-73, ADR-826)

Two prototypes of the same PWA, kept apart from the web app (each folder has its own `package.json`; the web app's dependencies are unchanged).
Neither is published.

| Folder | What | Generate | Build (needs the Android SDK and Google's Maven) |
|---|---|---|---|
| `android-twa/` | **Recommended.** A Trusted Web Activity: the PWA in Chrome, full screen | `cd android-twa && npm ci --ignore-scripts && node generate.mjs --manifest-url https://<host>/manifest.webmanifest --host <host>` (writes `project/`) | `cd project && ./gradlew assembleDebug` |
| `capacitor/` | Capacitor shell: the built PWA as web assets, the site as `server.url` | `npm run build` at the root, then `cd capacitor && npm ci --ignore-scripts && npx cap sync android` | `cd android && ./gradlew assembleDebug` |

Package name `in.example.erp.field` and host `erp-staging.example.in` are placeholders.

For the TWA to open without the browser's address bar:
1. Create the upload key: `keytool -genkeypair -keystore android.keystore -alias erp-field-upload -keyalg RSA -keysize 2048 -validity 10000`. Never commit it.
2. Read its SHA-256: `keytool -list -v -keystore android.keystore`. After the first Play upload, also take the Play app-signing key's SHA-256 from the Play Console.
3. Set `ANDROID_APP_PACKAGE` and `ANDROID_APP_CERT_SHA256` (comma-separated) on the server, then check `https://<host>/.well-known/assetlinks.json`.

Built here: no. The environment's network refuses `dl.google.com` (D-971).
