const pin = {
  lockout: {
    countdown: 'Too many attempts. Try again in {time}.'
  },
  warning: {
    attempts_left:
      'Only 1 attempt remaining before local vault wipe | Only {count} attempts remaining before local vault wipe',
    restore_hint:
      'You can restore your wallet anytime using your BIP39 recovery phrase or WIF/BIP38 backup.'
  },
  errors: {
    vault_wiped:
      'Too many incorrect PIN attempts. All wallets on this device have been erased.',
    invalid_pin: 'Incorrect PIN. 1 attempt remaining. | Incorrect PIN. {count} attempts remaining.',
    current_pin_incorrect:
      'Current PIN is incorrect. 1 attempt remaining. | Current PIN is incorrect. {count} attempts remaining.'
  }
} as const

export default pin
