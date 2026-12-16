# Paytaca Cold

A standalone, airgapped Bitcoin Cash cold signer for [Paytaca](../paytaca-app). It creates or imports keys on-device, pairs with Paytaca as a watch-only wallet by QR, signs unsigned PSBTs from an animated QR, and returns the signed PSBT as an animated QR. It has no network libraries, no analytics and no Android network permissions.

## Stack

- **UI:** Quasar v2 (`@quasar/app-vite`), Vue 3 `<script setup>`, Pinia, TypeScript, Vite
- **i18n:** `vue-i18n` v11 in Composition API mode (`legacy: false`), typed via `MessageSchema`, with en-US domain modules. Conventions and examples live in [`src/i18n/README.md`](src/i18n/README.md); `src/pages/SettingsPage.vue` is the reference migration.
- **Crypto:** `@bitauth/libauth` 3.0.0 for BIP39, BIP32/BIP44, CashAddr, CashToken decoding and BCH signing serialization/signatures; `@noble/hashes` + `@noble/ciphers` for the encrypted vault; `@asoltys/bip38` for BIP38 decryption
- **QR:** `@ngraveio/bc-ur` 1.1.13 (the version Paytaca uses) with a small in-repo CBOR byte-string codec; local canvas QR rendering for pairing/xpub, `@bitjson/qr-code` web component with centered BCH / CashToken logos for receive-address QRs; `@zxing/browser` + `@zxing/library` for fully bundled camera scanning
- **Mobile:** Capacitor 9 (`com.paytaca.cold`), Preferences, Haptics, biometric auth, secure storage

## Security model

- **Zero network at the app layer:** no HTTP, WebSocket, WalletConnect, Firebase, analytics or remote QR scanner dependencies. The QR scanner and zxing wasm are bundled locally; nothing is fetched from a CDN.
- **Strict CSP:** `index.html` sets `default-src 'self'; connect-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:;`.
  - `'wasm-unsafe-eval'` is required by libauth 3.0.0, which compiles its embedded secp256k1/hash WebAssembly locally. CSP3 blocks `WebAssembly.instantiate` without it. It permits no remote or inline JavaScript; `connect-src 'none'` still blocks all network requests. The audit script rejects any other `script-src` source.
  - `npm run dev` uses a **development-only** CSP tweak (`scripts/vite-plugin-dev-csp.mjs`, `apply: 'serve'`) that adds loopback WebSocket origins so Vite HMR works without console errors. It never applies to `npm run build` or Capacitor builds; the built SPA and native bundles keep `connect-src 'none'`.
- **Android:** `src-capacitor/android/app/src/main/AndroidManifest.xml` has no `INTERNET` or `ACCESS_NETWORK_STATE` declarations at all (not even `tools:node="remove"` overrides). Only `CAMERA` and `USE_BIOMETRIC` are declared; cleartext traffic and backups are disabled.
- **iOS:** no ATS exceptions or background modes; camera and Face ID usage strings are present. Since iOS cannot revoke the network capability from a third-party app, the CSP and the absence of network code are the enforcement layer.
- **Keys at rest:** wallet secrets are encrypted with AES-256-GCM under a random vault key. The vault key is wrapped with a scrypt-derived key from the 6-digit PIN, and optionally kept in OS secure storage for biometric unlock. The seed/WIF is never persisted in plaintext or kept in persisted Pinia state.
- **In memory only:** decrypted keys, the pending PSBT and the signed PSBT exist only while unlocked / on the signing flow. Locking or backgrounding clears them; the signed PSBT is erased when leaving the signed QR screen.

Run the audit after any dependency or build change:

```bash
npm run build
npm run audit:offline
```

`audit:offline` fails on **any** `http://`, `https://`, `ws://` or `wss://` string in emitted JS/CSS/HTML/JSON/SVG, checks the CSP directives, and checks both the source and (when present) merged Android manifests for network permissions. There is no host allowlist. A small build plugin (`scripts/vite-plugin-inert-urls.mjs`) rewrites Vue's inert XML namespace identifiers and documentation prefixes so they are not contiguous URL literals while keeping their runtime values; it does not touch arbitrary endpoints. `scripts/vite-plugin-bitjson-csp.mjs` replaces `@bitjson/qr-code`'s `new Function()` HTMLElement subclass with a native class expression, so the QR component runs under the strict CSP without enabling `unsafe-eval`.

## Paytaca pairing protocol

### Watch-only pairing

The **Pair with Paytaca** tab shows an unencrypted BSMS 1.0 record, which Paytaca's read-only wallet importer detects automatically:

```text
BSMS 1.0
pkh([<masterFingerprint>/44'/145'/0']<xpub>/0/*)#<bip380-checksum>
/0/*,/1/*
<first receive address>
```

- Mainnet `xpub`, BIP44 `m/44'/145'/0'`, receive `0/i`, change `1/i`
- Fresh wallets use the standard BIP39 → BIP32 seed pipeline
- The raw xpub and first ten receive addresses are also available as static QR codes
- Paytaca rejects non-mainnet xpubs for read-only import, so pairing is mainnet-only

### WIF and BIP38 wallets

A WIF/BIP38 key has no BIP32 chain code. To satisfy the chosen pairing model, the 32 key bytes are used as a deterministic BIP32 seed (`deriveHdPrivateNodeFromSeed`) and the account is derived at `m/44'/145'/0'` from it. The resulting account xpub, master fingerprint and BSMS record pair with Paytaca exactly like a mnemonic wallet. Restoring the same WIF or BIP38 key (with its passphrase) recovers the same account and signing paths. This is **not** a single-address sweep of the WIF key, and the import/backup UI says so.

### Unsigned PSBT in

Paytaca sends single-sig PSBTs as `ur:crypto-psbt`:

- BC-UR where the CBOR payload is a byte string of the raw PSBT bytes
- Fragment sizes 70 / 150 / 250 bytes (default 150)
- Frame intervals 450 / 300 / 100 ms (default 300)
- ECC Q QR codes

The scanner accepts single- or multi-fragment UR, ignores non-PSBT QR codes, shows fragment progress, and offers a paste fallback for a base64 PSBT or single-frame UR.

### Signed PSBT out

The signed payload is the same `ur:crypto-psbt` format, with the same density/speed controls as Paytaca. The signer preserves the unsigned transaction and every existing PSBT field byte-for-byte and only adds `PSBT_IN_PARTIAL_SIG` entries (DER signature + sighash `0x61`, all outputs + all UTXOs + fork ID). It does **not** finalize; Paytaca verifies partial signatures on import and finalizes/broadcasts online.

Supported PSBT shape is deliberately narrow and fail-closed:

- BIP174 layout with a global unsigned transaction (including Paytaca's global PSBT version `145`)
- Every input must have a `nonWitnessUtxo` whose hash matches the outpoint
- Every input must be P2PKH, owned by the active wallet, with a matching BIP32 derivation under `m/44'/145'/0'/`
- Only sighash `0x61` (or unset, which defaults to `0x61`) is accepted
- Any missing previous transaction, non-P2PKH input, unowned input, already-finalized input, negative fee, or unsupported PSBT/version blocks signing

The review screen shows every recipient, all CashToken data available offline (category, fungible amount, NFT capability/commitment), change labelled separately, fee, input/output totals and expandable inputs. Paytaca's proprietary `origin` and `purpose` fields are shown when present.

## Project layout

```text
src/
  core/
    wallet.ts        BIP39, WIF, BIP38, BIP32/BIP44, CashAddr, BSMS export
    bsms.ts          BSMS 1.0 + BIP380 checksum
    psbt.ts          strict BIP174 codec, analysis, P2PKH signing
    ur.ts            BC-UR encode/decode + minimal CBOR byte-string codec
    vault.ts         AES-GCM vault, scrypt PIN wrapping
    storage.ts       Preferences / secure storage / biometric adapters
    format.ts        BCH, sats, token and address formatting
    clipboard.ts     local clipboard copy helper
  stores/
    index.ts         Quasar/Pinia store factory
    wallet.ts        vault session, wallets, pending/signed PSBT, theme, auth
  components/        BitjsonQrCode, QrCanvas, AnimatedQr, PinPad, SlideToSign
  layouts/           MainLayout (header + bottom navigation)
  pages/             onboarding, lock, signer, settings, backup, PIN change
  css/               Paytaca glassmorphic-blue theme, local Rubik
  boot/i18n.ts       registers vue-i18n on the app
  i18n/              createI18n setup, MessageSchema, naming rules, en-US modules
    en-US/           common.ts, home.ts, navigation.ts, receive.ts, settings.ts, merged in index.ts
src-capacitor/       Capacitor 9 Android + iOS projects (com.paytaca.cold)
src/vendor/          qrcode-generator, with URL literals removed
scripts/             offline audit, local SPA server, build/dev Vite plugins
test/                Vitest crypto/PSBT/UR tests
```

Design tokens follow Paytaca's `glassmorphic-blue` theme: runtime primary `#42A5F5`, secondary `#1565C0`, brand gradient `#3b7bf6 → #3681e8 → #318bda → #2c95cc → #279fbe`, dark page `#273746`, light page `#ecf3f3`, glass cards with 12–20px blur, locally bundled Rubik 300–500.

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

### Testing the SPA in a browser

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

The Capacitor projects live in `src-capacitor/` and have their own `package.json` with the native plugin set. `quasar build -m capacitor` writes the web bundle to `src-capacitor/www` and syncs native plugins. A web bundle built for Capacitor is also accepted by `audit:offline` when `dist/` is absent.
