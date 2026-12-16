/**
 * Shared vocabulary used across features.
 *
 * Keep this file limited to genuinely context-free vocabulary. If a word has a
 * different meaning in another domain (for example, "open" as an action versus
 * an account status), give it a domain-specific key instead of reusing these.
 */
const common = {
  actions: {
    cancel: 'Cancel',
    close: 'Close',
    confirm: 'Confirm',
    continue: 'Continue',
    copy: 'Copy',
    done: 'Done',
    remove: 'Remove',
    save: 'Save',
    try_again: 'Try again'
  },
  status: {
    active: 'Active',
    enabled: 'Enabled',
    disabled: 'Disabled',
    copied: 'Copied',
    loading: 'Loading…'
  },
  validation: {
    required: 'This field is required.',
    invalid_pin: 'Incorrect PIN.',
    pin_length: 'PIN must be exactly 6 digits.',
    pin_mismatch: 'PINs did not match. Choose a new PIN.',
    generic: 'Something went wrong. Please try again.'
  }
} as const

export default common
