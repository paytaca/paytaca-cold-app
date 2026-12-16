/**
 * Pair & Receive screen copy. Keys are grouped by tab/section first, then by
 * the element's role. Pagination labels live under their own sub-namespace.
 */
const receive = {
  tabs: {
    group_aria: 'Pairing options',
    pair: 'Pair with Paytaca',
    xpub: 'xPub',
    receive: 'Receive'
  },
  pair: {
    title: 'Pair a watch-only wallet',
    description:
      'In Paytaca, open Accounts → Import read-only wallet and scan this QR. It contains the xpub, master fingerprint and derivation path, protected by a BSMS checksum.',
    qr_label: 'BSMS watch-only pairing QR code',
    fingerprint: 'Fingerprint',
    derivation: 'Derivation',
    account: 'Account',
    account_value: 'Receive 0/* · Change 1/*',
    copy_bsms_button: 'Copy BSMS record',
    copy_xpub_button: 'Copy xPub',
    copied_bsms: 'BSMS record copied',
    copied_xpub: 'xPub copied',
    view_record: 'View BSMS record text'
  },
  xpub: {
    title: 'Account xPub',
    description:
      "Mainnet extended public key for {path}. The BSMS QR on the pairing tab is preferred because it also carries the fingerprint and path.",
    qr_label: 'Account xpub QR code',
    copy_button: 'Copy xPub',
    copied: 'xPub copied'
  },
  addresses: {
    title: 'Receive Bitcoin Cash',
    description:
      'Scan address to receive BCH',
    qr_label: 'Receive address QR code',
    previous_address_aria: 'Show previous address',
    next_address_aria: 'Show next address',
    format_group_aria: 'Address format',
    format_bch: 'Bitcoin Cash',
    format_token: 'Token Address',
    selected_label: 'Address · {path}',
    copy_button: 'Copy address',
    copied_bch: 'Bitcoin Cash address copied',
    copied_token: 'Token address copied',
    list_title: 'Receive addresses',
    page_range: 'Addresses {start}–{end}'
  },
  pagination: {
    group_aria: 'Address pages',
    previous_aria: 'Show previous addresses',
    next_aria: 'Show next addresses',
    page_indicator: 'Page {page}'
  },
  notifications: {
    clipboard_unavailable: 'Clipboard is unavailable'
  }
} as const

export default receive
