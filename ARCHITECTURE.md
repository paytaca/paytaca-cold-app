# Paytaca Cold Architecture

System design, security boundaries, Paytaca protocol details, and build invariants for Paytaca Cold. For setup, local commands, and browser testing, see [README.md](README.md).

## Project Layout

```text
src/
  App.vue                app root and bootstrapping
  env.d.ts               Vite/Vue type declarations
  boot/
    i18n.ts              registers vue-i18n on the app
  components/
    AnimatedQr.vue       animated BC-UR QR display
    BitjsonQrCode.vue    @bitjson/qr-code wrapper with center logo slot
    PinPad.vue           6-digit PIN entry pad
    QrCanvas.vue         local canvas QR renderer
    ReceiveAddressPanel.vue  shared receive-address QR panel
    SigningGuide.vue     signing workflow guide
    SlideToSign.vue      slide-to-confirm signing control
  core/
    wallet.ts            BIP39, WIF, BIP38, BIP32/BIP44, CashAddr, BSMS export
    bsms.ts              BSMS 1.0 + BIP380 checksum
    psbt.ts              strict BIP174 codec, analysis, P2PKH signing
    ur.ts                BC-UR encode/decode + minimal CBOR byte-string codec
    vault.ts             AES-GCM vault, per-wallet sealed secrets, scrypt PIN wrapping
    storage.ts           Preferences / secure storage / biometric / hardware-vault adapters
    hardware-security.ts native HardwareVault capability and envelope bridge
    hardware-vault.ts    hardware-wrapper migration decisions
    format.ts            BCH, sats, token and address formatting
    clipboard.ts         local clipboard copy helper
    screen-security.ts   Capacitor screen-protection plugin bridge
    screen-protection.ts route and overlay sensitive-screen state
    node-globals.ts      local Buffer/process polyfills for BC-UR dependencies
  stores/
    index.ts             Quasar/Pinia store factory
    wallet.ts            vault session, wallets, pending/signed PSBT, theme, auth
  layouts/
    MainLayout.vue       header + bottom navigation
  pages/
    ChangePinPage.vue    PIN change flow
    LockPage.vue         lock screen
    SeedBackupPage.vue   recovery phrase / private key backup viewer
    SettingsPage.vue     settings, wallet management, backup, security
    onboarding/
      CreateSeedPage.vue    generate recovery phrase flow
      ImportWalletPage.vue  mnemonic, WIF, BIP38 import flow
      PinSetupPage.vue      PIN setup / confirmation
      WelcomePage.vue       onboarding entry and wallet choices
    signer/
      HomePage.vue         wallet banner, receive panel, signing guide
      ReceivePage.vue      pairing, xpub and receive-address QRs
      ReviewPage.vue       PSBT review and signing
      ScanPage.vue         QR scanner and PSBT paste fallback
      SignedPage.vue       signed PSBT QR return
  css/
    app.scss             Paytaca glassmorphic-blue theme
    fonts.css            locally bundled Rubik fonts
  i18n/
    index.ts             createI18n setup, MessageSchema, naming rules
    README.md            i18n conventions and examples
    en-US/
      index.ts           merges domain modules into the en-US bundle
      common.ts          actions, status, validation (context-free vocabulary)
      home.ts            Home screen copy
      navigation.ts      navigation labels and help copy
      receive.ts         receive/pairing copy
      settings.ts        Settings screen copy
  router/
    index.ts             hash-mode router and route guards
    meta.d.ts            route metadata typings
  vendor/
    qrcode-generator.mjs qrcode-generator, with URL literals removed
src-capacitor/           Capacitor 9 Android + iOS projects (com.paytaca.cold)
  capacitor.config.ts     Capacitor app configuration
  package.json            native shell dependencies and plugin set
  android/                Android project
  ios/                    iOS project
scripts/
  audit-offline.mjs      zero-tolerance offline audit
  build-android.mjs      JDK 21 detection and Android build wrapper
  serve-spa.mjs          local SPA server
  vite-plugin-bitjson-csp.mjs   CSP-safe @bitjson/qr-code transpile patch
  vite-plugin-dev-csp.mjs       development-only HMR WebSocket CSP tweak
  vite-plugin-inert-urls.mjs    neutralizes inert framework URL literals
test/
  core.test.ts           Vitest crypto/PSBT/UR tests
  screen-security.test.ts  screen-protection bridge tests
  screen-protection.test.ts  sensitive-screen state tests
```

Design tokens follow Paytaca's `glassmorphic-blue` theme: runtime primary `#42A5F5`, secondary `#1565C0`, brand gradient `#3b7bf6 → #3681e8 → #318bda → #2c95cc → #279fbe`, dark page `#273746`, light page `#ecf3f3`, glass cards with 12–20px blur, locally bundled Rubik 300–500.

### Capacitor workspace

The Capacitor projects live in `src-capacitor/` and have their own `package.json` with the native plugin set. `quasar build -m capacitor` writes the web bundle to `src-capacitor/www` and syncs native plugins. A web bundle built for Capacitor is also accepted by `audit:offline` when `dist/` is absent.

### Stack

- **UI:** Quasar v2 (`@quasar/app-vite`), Vue 3 `<script setup>`, Pinia, TypeScript, Vite
- **i18n:** `vue-i18n` v11 in Composition API mode (`legacy: false`), typed via `MessageSchema`, with en-US domain modules. Conventions and examples live in [`src/i18n/README.md`](src/i18n/README.md); `src/pages/SettingsPage.vue` is the reference migration.
- **Crypto:** `@bitauth/libauth` 3.0.0 for BIP39, BIP32/BIP44, CashAddr, CashToken decoding and BCH signing serialization/signatures; `@noble/hashes` + `@noble/ciphers` for the encrypted vault; `@asoltys/bip38` for BIP38 decryption
- **QR:** `@ngraveio/bc-ur` 1.1.13 (the version Paytaca uses) with a small in-repo CBOR byte-string codec; local canvas QR rendering for pairing/xpub, `@bitjson/qr-code` web component with centered BCH / CashToken logos for receive-address QRs; `@zxing/browser` + `@zxing/library` for fully bundled camera scanning
- **Mobile:** Capacitor 9 (`com.paytaca.cold`), Preferences, Haptics, biometric auth, secure storage, and a local `HardwareVault` plugin for Android Keystore / iOS Keychain protection

## Security Model & Invariants

### Zero-network architecture

- No HTTP, WebSocket, WalletConnect, Firebase, analytics or remote QR scanner dependencies.
- The QR scanner and zxing wasm are bundled locally; nothing is fetched from a CDN.
- The app has no network libraries, no analytics and no Android network permissions.

### Strict production CSP

`index.html` sets:

```text
default-src 'self'; connect-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:;
```

- `'wasm-unsafe-eval'` is required by libauth 3.0.0, which compiles its embedded secp256k1/hash WebAssembly locally. CSP3 blocks `WebAssembly.instantiate` without it.
- It permits no remote or inline JavaScript; `connect-src 'none'` still blocks all network requests.
- The audit script rejects any other `script-src` source.
- `npm run dev` uses a **development-only** CSP tweak (`scripts/vite-plugin-dev-csp.mjs`, `apply: 'serve'`) that adds `connect-src 'self' ws://localhost:* ws://127.0.0.1:*` loopback WebSocket origins so Vite HMR works without console errors. It never applies to `npm run build` or Capacitor builds; the built SPA and native bundles keep `connect-src 'none'`.

### Platform enforcement

- **Android:** `src-capacitor/android/app/src/main/AndroidManifest.xml` has no `INTERNET` or `ACCESS_NETWORK_STATE` declarations at all (not even `tools:node="remove"` overrides). Only `CAMERA` and `USE_BIOMETRIC` are declared; cleartext traffic and backups are disabled.
- **iOS:** `src-capacitor/ios/App/App/Info.plist` has no ATS exceptions or background modes; camera (`NSCameraUsageDescription`) and Face ID (`NSFaceIDUsageDescription`) usage strings are present. Since iOS cannot revoke the network capability from a third-party app, the CSP and the absence of network code are the enforcement layer.

### Offline audit and build plugins

Run the audit after any dependency, build, or CSP change:

```bash
npm run build
npm run audit:offline
```

`audit:offline` fails on **any** `http://`, `https://`, `ws://` or `wss://` string in emitted JS/CSS/HTML/JSON/SVG, checks the CSP directives, and checks both the source and (when present) merged Android manifests for network permissions. There is no host allowlist. It also enforces the required `CAMERA` and `USE_BIOMETRIC` declarations and rejects cleartext traffic or backups enabled in the source manifest. Every hit is reported with surrounding context.

- `scripts/vite-plugin-inert-urls.mjs` rewrites Vue's inert XML namespace identifiers and documentation prefixes so they are not contiguous URL literals while keeping their runtime values; it does not touch arbitrary endpoints.
- `scripts/vite-plugin-bitjson-csp.mjs` replaces `@bitjson/qr-code`'s `new Function()` HTMLElement subclass with a native class expression, so the QR component runs under the strict CSP without enabling `unsafe-eval`.
- `scripts/vite-plugin-dev-csp.mjs` applies only during `serve` and never touches production or Capacitor output.

### Key storage and memory lifecycle

- Wallet secrets are encrypted individually with AES-256-GCM under a random vault key. Wallet metadata is encrypted separately from the per-wallet secret ciphertexts.
- The vault key is wrapped with a scrypt-derived key from the 6-digit PIN. When biometric unlock is enabled, a second auth-bound copy is stored in native hardware-backed storage; the PIN path remains the authoritative fallback.
- Unlocking decrypts only non-secret metadata; a seed/WIF is decrypted on demand for signing or an explicitly revealed backup, and is never persisted in plaintext or kept in persisted Pinia state.
- The vault key lives in memory only and is not part of Pinia state.
- Legacy v1 vaults are upgraded on unlock: the old payload is opened once, each secret is re-sealed separately, and the v2 vault is saved under the same vault key.
- Decrypted keys, the pending PSBT and the signed PSBT exist only while unlocked / on the signing flow. Locking, backgrounding, or exiting clears them; the signed PSBT is erased when leaving the signed QR screen.
- A revealed backup exists in component memory only while displayed and is cleared on hide, 60-second auto-hide, wallet switch, and unmount.
- PIN retry state (`failedAttempts`, `lockoutUntil`, `lastObservedWallTime`) is persisted in Preferences. Attempts 1–3 retry immediately; attempts 4–9 apply 30 s, 1 min, 5 min, 15 min, and 1 hour lockouts. A valid PIN resets the counter and clears the lockout immediately. Each failed verification persists the incremented counter and lockout before returning an error. Clock rollback (`Date.now() < lastObservedWallTime`) extends any active lockout by the backward delta while keeping `lastObservedWallTime` monotonic, so moving the device clock back cannot unlock early. The 10th failed attempt permanently wipes the encrypted vault, wallet metadata, persisted Preferences, the legacy OS secure-storage biometric key, and the hardware-vault wrapper and Keystore/Keychain key, zeroes transient `Uint8Array` key buffers, clears in-memory state, and returns the app to onboarding.

### Hardware-backed vault wrapper

- `src/core/hardware-security.ts` exposes a platform-neutral `HardwareVault` Capacitor bridge. Web builds return `web_fallback` and never call native code.
- Android registers `HardwareVaultPlugin`:
  - Generates an AES-256-GCM Android Keystore key, trying StrongBox first and falling back to TEE-backed storage.
  - Inspects `KeyInfo.getSecurityLevel()` on API 31+ and `KeyInfo.isInsideSecureHardware()` on older releases to report `strongbox`, `tee`, or `software_keystore`.
  - Stores the wrapped vault key and IV in native SharedPreferences; the key binds to `BiometricPrompt` via `CryptoObject` and requests invalidation on biometric enrollment changes where the platform supports it.
- iOS registers `HardwareVaultPlugin`:
  - Stores the vault key in a device-only Keychain item guarded by `SecAccessControl` (`kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly` with `.userPresence`).
  - Uses `LocalAuthentication` for enrollment confirmation and Keychain unlocking; reports `secure_enclave` when the Secure Enclave is available, otherwise `software_keystore`.
- The hardware wrapper is a real second unlock path for biometric/device-credential unlock. The existing scrypt PIN wrapper is unchanged.
- Existing biometric vaults are migrated on the next successful PIN unlock: the legacy secure-storage copy is verified, wrapped by the hardware plugin, and removed. If hardware protection is unavailable or invalidated, PIN unlock still works and the wrapper is rebuilt.
- The wrapper is created only when biometric unlock is enabled. Disabling biometric unlock, erasing the app, or wiping after failed PIN attempts removes both the wrapper and its native key.
- Settings → Security displays the active tier (`PIN vault`, `StrongBox`, `TEE`, `Secure Enclave`, or software/browser fallback). The indicator is informational and never claims hardware backing when the capability probe reports software-only storage.

### Sensitive screen protection

- Route metadata (`sensitiveScreen: true`) marks only seed, WIF/BIP38, backup, and PIN screens: `/onboarding/create`, `/onboarding/import`, `/onboarding/pin`, `/lock`, `/settings/backup`, and `/settings/pin`.
- `src/core/screen-protection.ts` serializes route and overlay changes so the native state always settles on the latest desired protection state.
- Android registers `ScreenSecurityPlugin`, which sets or clears `FLAG_SECURE` on the activity window. While active this blocks screenshots and screen recording and hides the app-switcher preview. `FLAG_SECURE` is window-wide, so only screens that display or accept secret/PIN material are marked.
- `/receive` is intentionally unprotected so receive addresses and pairing QRs can be screenshotted.
- The SPA/web build is a no-op because browsers cannot block OS screenshots; the existing visibility privacy shield still hides the app when the page is hidden.
- iOS has no native implementation yet. The shared `ScreenSecurity.setScreenProtected` plugin API and route metadata are platform-neutral so an iOS app-switcher overlay or capture warning can be added later without changing screen policy.

## Paytaca Pairing & Signing Protocol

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

The parser also accepts Paytaca's extra `0x00` byte after the input maps and preserves that padding in the signed PSBT for return to Paytaca.

The review screen shows every recipient, all CashToken data available offline (category, fungible amount, NFT capability/commitment), change labelled separately, fee, input/output totals and expandable inputs. Paytaca's proprietary `origin` and `purpose` fields are shown when present.
