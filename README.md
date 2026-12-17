# Paytaca Cold

A standalone, offline Bitcoin Cash (BCH) cold signer. Generate or import keys locally, pair watch-only wallets with [Paytaca](../paytaca-app) via QR code, inspect transaction and CashToken details, and sign PSBTs over animated QRs—with zero network libraries, zero telemetry, and no network permissions. It signs any PSBT delivered as an animated BC-UR QR code, so it is not limited to Paytaca; it is designed to complement Paytaca's Read-Only Wallet feature.

For system design, security boundaries, BSMS/PSBT protocols, and build invariants, see [`ARCHITECTURE.md`](ARCHITECTURE.md).

## Features

- 🔐 **Offline cold signing** — keys never leave the device and the app makes no network requests.
- 🔑 **Local key generation and import** — create a BIP39 recovery phrase, or import a mnemonic, WIF, or BIP38 key.
- 🔗 **Wallet-agnostic PSBT signing** — sign any PSBT delivered as an animated BC-UR QR code, not just Paytaca's; it pairs naturally with Paytaca's Read-Only Wallet.
- 👁️ **Watch-only pairing** — export a BSMS 1.0 record, xpub, and receive-address QRs for Paytaca's Read-Only Wallet.
- 🧾 **Transaction and CashToken review** — inspect recipients, change, fee, and CashToken details before signing.
- 🧩 **P2SH-Multisig PSBT signing support** — inspect and sign compressed-key m-of-n P2SH multisig transactions, including Paytaca multisig wallets, with cosigner selection on one device.
- 📷 **Animated QR signing** — ingest unsigned PSBTs and return partially signed PSBTs over BC-UR QRs, interoperable with any BC-UR compatible wallet.
- 🛡️ **Encrypted vault** — PIN- and biometric-protected storage with secrets decrypted only on demand.

### P2SH-Multisig PSBT signing support

Paytaca Cold signs standard compressed-key P2SH m-of-n multisig inputs in addition to single-signature P2PKH inputs:

- Reads each input's redeem script, verifies it against the P2SH locking script, and reports the multisig threshold and public keys.
- Matches BIP32 derivations against every wallet stored on the device using fingerprint, derivation path, and derived public key, rather than only the active wallet.
- Signs P2SH multisig inputs with Schnorr (`BCH_SIGHASH_ALL_FORKID`), matching Paytaca's multisig PSBTs, while preserving existing maps and partial signatures so the PSBT can continue through multi-device signing rounds.
- Lets you choose which matching wallets on the device sign the transaction: one matching wallet is selected automatically, while multiple matches open a signer selection dialog.
- Shows multisig inputs, recipient and change addresses, derivation paths, Paytaca purpose tags, and other PSBT metadata on the review screen. Outputs tagged as internal change without a redeem script stay under Recipients with an unverified-change notice based only on the tag and derivation path.

## Building and installing on an offline device

You have two options: build the APK yourself from source, or download a prebuilt APK from GitHub. Either way, prepare the APK on a network-connected computer and transfer it to the offline device locally (for example over Bluetooth), then install it there.

### Option A — Build the APK from source

On a network-connected computer:

1. Install the prerequisites: **Node 22+** (Node 22.18+ or 24.11+ avoids engine warnings from some dev tooling), the **Android SDK**, and **JDK 21+**. `npm run build:android` automatically uses Android Studio's bundled JDK 21 if the shell's default Java is older.
2. Clone the repository and enter it:
   ```bash
   git clone <repository-url> paytaca-cold
   cd paytaca-cold
   ```
3. Install dependencies:
   ```bash
   npm install
   ```
4. Build the Android APK:
   ```bash
   npm run build:android
   ```
   The unsigned APK is written under `src-capacitor/android/app/build/outputs/apk/`.
5. Sign the unsigned APK with your own keystore (Android). For example, using `apksigner` from the Android SDK build-tools:
   ```bash
   ~/Library/Android/sdk/build-tools/35.0.0/apksigner sign \
     --ks ~/.android/testing-key-only.jks \
     --ks-pass pass:12345678 \
     --out app-signed.apk \
     src-capacitor/android/app/build/outputs/apk/release/app-release-unsigned.apk
   ```
   Replace the build-tools version, keystore path, and `--ks-pass` with your own values.
6. Continue with **Transfer and install** below.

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
