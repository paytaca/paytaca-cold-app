/**
 * Signer Home screen copy. Keys are grouped by wallet card, export action,
 * signing guide and footer note.
 */
const home = {
  wallet_card: {
    aria_label: 'Active cold wallet',
    eyebrow: 'Active wallet',
    source: {
      mnemonic: 'Recovery phrase',
      wif: 'WIF key · BIP32 seed',
      bip38: 'BIP38 key · BIP32 seed'
    },
    source_line: '{source} · Mainnet',
    switcher_aria: 'Switch active wallet',
    previous_wallet_aria: 'Switch to previous wallet',
    next_wallet_aria: 'Switch to next wallet',
    master_fingerprint: 'Master fingerprint',
    derivation: 'Derivation'
  },
  actions: {
    export_wallet_button: 'Export Wallet'
  },
  guide: {
    title: 'How signing works',
    step_scan: 'Scan the unsigned transaction QR from Paytaca.',
    step_review: 'Review every recipient, token, change output and the fee.',
    step_sign: 'Sign and show the signed PSBT QR back to Paytaca to verify and broadcast.'
  },
  footer: {
    note: 'Airgapped by design — no internet permission, no network requests'
  }
} as const

export default home
