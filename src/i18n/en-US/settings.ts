/**
 * Settings screen copy. Keys are grouped by screen section first, then by the
 * element's role. Interpolation values are named, and complete sentences live
 * in a single key.
 */
const settings = {
  hero: {
    eyebrow: 'Active wallet'
  },
  wallets: {
    title: 'Wallets',
    switch_button_aria: 'Switch to {name}',
    remove_button_aria: 'Remove {name}',
    create_button: 'Create wallet',
    import_button: 'Import wallet',
    source: {
      mnemonic: 'Recovery phrase',
      wif: 'WIF key',
      bip38: 'BIP38 key'
    },
    notifications: {
      switched: '{name} is now active',
      fallback_wallet_name: 'Wallet',
      switch_failed: 'Unable to switch wallets',
      removed: 'Wallet removed',
      remove_failed: 'Unable to remove wallet'
    },
    remove_dialog: {
      title: 'Remove “{name}”?',
      message:
        'The encrypted wallet and its private key will be deleted from this device. You can only restore it with its recovery phrase or private key.',
      confirm_button: 'Remove wallet'
    }
  },
  backup: {
    title: 'Backup',
    view_button: 'View wallet backup',
    view_description: 'Recovery phrase or private key · requires unlock'
  },
  security: {
    title: 'Security',
    biometric: {
      title: 'Unlock with {biometric}',
      description_available: 'Use device biometrics instead of typing your PIN',
      description_unavailable: 'Available in the Android and iOS app on supported devices',
      switch_aria: 'Unlock with {biometric}',
      enabled_notice: '{biometric} unlock enabled',
      disabled_notice: '{biometric} unlock disabled',
      update_failed: 'Unable to change biometric setting'
    },
    vault_protection: {
      title: 'Vault protection',
      description: 'The encrypted vault key is protected by your PIN and, when available, device hardware.',
      description_web: 'No hardware keystore is available in the browser; the vault is encrypted with your PIN and stored locally.',
      tiers: {
        pin_only: 'PIN vault',
        strongbox: 'Hardware vault · StrongBox',
        tee: 'Hardware vault · TEE',
        secure_enclave: 'Hardware vault · Secure Enclave',
        software_keystore: 'Software vault (fallback)',
        web_spa: 'Web SPA · PIN vault (browser storage)',
        web_fallback: 'Browser vault (fallback)'
      }
    },
    change_pin: {
      title: 'Change PIN',
      description: 'Re-encrypt the vault key with a new 6-digit PIN'
    },
    lock_now: {
      title: 'Lock now',
      description: 'Clear keys from memory and show the lock screen'
    }
  },
  appearance: {
    title: 'Appearance',
    theme_group_aria: 'Theme',
    themes: {
      light: 'Light',
      dark: 'Dark',
      system: 'System'
    }
  },
  about: {
    app_name: 'Paytaca Cold',
    version: 'Version {version} · Airgapped Bitcoin Cash signer',
    badge: 'No network',
    description:
      'This app has no internet permission, no analytics and no remote services. Pairing, signing and export happen entirely through QR codes and the files on this device.'
  },
  danger: {
    erase_button: 'Erase all wallets',
    erase_description: 'Erasing removes every wallet and recovery phrase from this device. It cannot be undone.',
    erase_dialog: {
      title: 'Erase all wallets?',
      message:
        'Every wallet, recovery phrase and private key on this device will be permanently deleted. Make sure your backups are safe first.',
      confirm_button: 'Erase everything'
    }
  }
} as const

export default settings
