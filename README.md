# Paytaca Cold

A standalone, offline Bitcoin Cash (BCH) cold signer. Generate or import keys locally, pair watch-only wallets with [Paytaca](../paytaca-app) via QR code, inspect transaction and CashToken details, and sign PSBTs over animated QRs—with zero network libraries, zero telemetry, and no network permissions. It signs any PSBTv145 delivered as an animated BC-UR QR code, so it is not limited to Paytaca; it is designed to complement Paytaca's Read-Only Wallet feature.

For system design, security boundaries, BSMS/PSBT protocols, and build invariants, see [`ARCHITECTURE.md`](ARCHITECTURE.md).

## Features

- 🔐 **Offline cold signing** — keys never leave the device and the app makes no network requests.
- 🔑 **Local key generation and import** — create a BIP39 recovery phrase, or import a mnemonic, WIF, or BIP38 key.
- 🔗 **Wallet-agnostic PSBT signing** — sign any PSBT v145 delivered as an animated BC-UR QR code, not just Paytaca's; it pairs naturally with Paytaca's Read-Only Wallet.
- 👁️ **Watch-only pairing** — export a BSMS 1.0 record, xpub, and receive-address QRs for Paytaca's Read-Only Wallet.
- 🧾 **Transaction and CashToken review** — inspect recipients, change, fee, and CashToken details before signing.
- 🧩 **P2SH-Multisig PSBT signing support** — supports signing multisig transaction, auto detects and lets you choose which matching wallets on the device sign the transaction.
- 📷 **Animated QR signing** — ingest unsigned PSBTs and return partially signed PSBTs over BC-UR QRs, interoperable with any BC-UR compatible wallet.
- 🛡️ **Encrypted vault** — PIN- and biometric-protected storage with secrets decrypted only on demand.

## Building and installing on an offline device

You have two options: build the APK yourself from source, or download a prebuilt APK from GitHub. Either way, prepare the APK on a network-connected computer and transfer it to the offline device locally (for example over Bluetooth), then install it there.

### Option A — Build from source

On a network-connected computer:

1. Install the prerequisites: **Node 22+** (Node 22.18+ or 24.11+ avoids engine warnings from some dev tooling), plus **Android SDK** + **JDK 21+** (for Android) or **Xcode** (for iOS). `npm run build:android` automatically uses Android Studio's bundled JDK 21 if the shell's default Java is older.
2. Clone the repository and enter it:
   ```bash
   git clone <repository-url> paytaca-cold
   cd paytaca-cold
   ```
3. Install dependencies:
   ```bash
   npm install
   ```
4. Configure your bundle identifier (required for iOS, optional for Android):
   ```bash
   cp .env.example .env
   ```
   Open `.env` and set `APP_BUNDLE_ID` to your own unique reverse-DNS identifier (for example `com.yourname.paytacacold`) **before** running your first native build:
   - **Why this matters for iOS:** Apple globally locks every Bundle Identifier registered to a developer account (including free Xcode Personal Teams). Using a unique `APP_BUNDLE_ID` ensures `src-capacitor/ios/` initializes with an identifier you can sign in Xcode. If you skip this step and generate `src-capacitor/ios/` with the default placeholder, you will need to update the **Bundle Identifier** manually in Xcode under **App > Signing & Capabilities** (or delete `src-capacitor/ios/` and rebuild after setting `.env`).
5. Build for your target platform:
   - **Android:**
     ```bash
     npm run build:android
     ```
     The unsigned APK is written under `src-capacitor/android/app/build/outputs/apk/`. Sign it with your own keystore using `apksigner` from the Android SDK build-tools:
     ```bash
     ~/Library/Android/sdk/build-tools/35.0.0/apksigner sign \
       --ks ~/.android/testing-key-only.jks \
       --ks-pass pass:12345678 \
       --out app-signed.apk \
       src-capacitor/android/app/build/outputs/apk/release/app-release-unsigned.apk
     ```
     Replace the build-tools version, keystore path, and `--ks-pass` with your own values, then continue with **Transfer and install** below.
   - **iOS:**
     ```bash
     npm run build:ios
     ```
     Open `src-capacitor/ios/App/App.xcworkspace` in Xcode, select your **Team** (such as your Personal Team) under **Signing & Capabilities**, connect your offline iOS device via USB cable, and build/run directly onto the device.

### Option B — Download the APK from GitHub

On a network-connected computer:

1. Open the project's GitHub Releases page in a browser.
2. Download the latest `paytaca-cold-*.apk` release asset.
3. Optionally verify its checksum or signature against the release notes.
4. Continue with **Transfer and install** below.

### Transfer and install

1. Keep the APK on the network-connected computer and make sure its Wi-Fi and mobile data stay on only during this transfer step.
2. Turn off Wi-Fi, mobile data, and any other network connectivity on the target mobile device so it stays offline.
3. Transfer the APK to the offline device over a local, non-network channel — for example **Bluetooth**, or a USB cable or SD card.
4. On the offline device, open the APK from its storage location (for example the Bluetooth received-files folder) and confirm installation.
5. If prompted, allow installation from this source for the file manager or Bluetooth app you are using.
6. Launch **Paytaca Cold** and confirm it runs with no network access.

## Development

Requires Node 22+ (Node 22.18+ or 24.11+ avoids engine warnings from some dev tooling), and the Android SDK / Xcode for native builds. Capacitor 9's Android build needs **JDK 21+**; `npm run build:android` automatically uses Android Studio's bundled JDK 21 if the shell's default Java is older.

```bash
npm install
npm run dev              # SPA dev server with HMR at http://localhost:9000
npm run start            # serve the built SPA from dist/ at http://localhost:4173
npm run preview          # build the SPA, then serve it on :4173
npm test                 # Vitest: BSMS checksum, BIP38 vector, WIF, PSBT fixture, UR round-trip
npm run typecheck
npm run build            # SPA bundle -> dist/
npm run audit:offline    # URL scan + CSP + Android manifest checks
npm run build:android    # quasar build -m capacitor -T android (needs Android SDK)
npm run build:ios        # quasar build -m capacitor -T ios (needs Xcode)
```

## Mandatory Offline Audit

Run the audit after any dependency, build, or CSP change:

```bash
npm run build
npm run audit:offline
```

`audit:offline` fails on any URL literal in the emitted bundle and verifies the CSP and Android manifests. See [ARCHITECTURE.md](ARCHITECTURE.md) for the full rules and build plugins.

## Testing the SPA in a browser

The quickest way to exercise the UI is the built SPA with the strict production CSP:

```bash
npm run preview          # or: npm run build && npm run start
# open http://localhost:4173
```

- `npm run start -- --port 8080` changes the port; `-- --host 0.0.0.0` exposes it on the LAN.
- The local server (`scripts/serve-spa.mjs`) is a tiny zero-dependency Node static server. It sends the same CSP as a header and serves `dist/` without any remote requests.
- A known test mnemonic is `abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon` (use **Import seed or key**). It derives `m/44'/145'/0'` and can be re-imported anywhere for deterministic tests.
- **Pair & Receive** shows the BSMS, xpub and receive-address QRs. Use **Scan → Paste PSBT instead** to review/sign a base64 `ur:crypto-psbt`/PSBT without a second device.
- Browser-mode differences: biometrics are disabled (native only), the vault lives in browser storage (cleared by erasing wallets), and the scanner needs `localhost` or HTTPS for camera access. On plain-HTTP LAN addresses or a desktop without a webcam, use the paste fallback.
- `npm run dev` uses Vite HMR and serves the same app with a dev-only loopback WebSocket CSP exception; `dist/` is not written in dev mode.
