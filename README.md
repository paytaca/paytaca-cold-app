# Paytaca Cold

A standalone, Bitcoin Cash signer for [Paytaca](../paytaca-app). It creates or imports keys on-device, pairs with Paytaca as a watch-only wallet by QR, signs unsigned PSBTs from an animated QR, and returns the signed PSBT as an animated QR. It has no network libraries, no analytics and no Android network permissions.

For system design, security boundaries, Paytaca protocols, and build invariants, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Stack

- **UI:** Quasar v2 (`@quasar/app-vite`), Vue 3 `<script setup>`, Pinia, TypeScript, Vite
- **i18n:** `vue-i18n` v11 in Composition API mode (`legacy: false`), typed via `MessageSchema`, with en-US domain modules. Conventions and examples live in [`src/i18n/README.md`](src/i18n/README.md); `src/pages/SettingsPage.vue` is the reference migration.
- **Crypto:** `@bitauth/libauth` 3.0.0 for BIP39, BIP32/BIP44, CashAddr, CashToken decoding and BCH signing serialization/signatures; `@noble/hashes` + `@noble/ciphers` for the encrypted vault; `@asoltys/bip38` for BIP38 decryption
- **QR:** `@ngraveio/bc-ur` 1.1.13 (the version Paytaca uses) with a small in-repo CBOR byte-string codec; local canvas QR rendering for pairing/xpub, `@bitjson/qr-code` web component with centered BCH / CashToken logos for receive-address QRs; `@zxing/browser` + `@zxing/library` for fully bundled camera scanning
- **Mobile:** Capacitor 9 (`com.paytaca.cold`), Preferences, Haptics, biometric auth, secure storage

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
- A known test mnemonic is `abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about` (use **Import seed or key**). It derives `m/44'/145'/0'` and can be re-imported anywhere for deterministic tests.
- **Pair & Receive** shows the BSMS, xpub and receive-address QRs. Use **Scan → Paste PSBT instead** to review/sign a base64 `ur:crypto-psbt`/PSBT without a second device.
- Browser-mode differences: biometrics are disabled (native only), the vault lives in browser storage (cleared by erasing wallets), and the scanner needs `localhost` or HTTPS for camera access. On plain-HTTP LAN addresses or a desktop without a webcam, use the paste fallback.
- `npm run dev` uses Vite HMR and serves the same app with a dev-only loopback WebSocket CSP exception; `dist/` is not written in dev mode.
