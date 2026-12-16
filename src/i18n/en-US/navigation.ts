/**
 * Persistent footer navigation labels. Keep route destinations in
 * MainLayout.vue beside these keys so labels stay greppable and typed.
 */
const navigation = {
  main_aria: 'Main navigation',
  signer: 'Signer',
  home: 'Home',
  scan_tx: 'Scan Tx',
  switch_to_light_aria: 'Switch to light mode',
  switch_to_dark_aria: 'Switch to dark mode',
  help_aria: 'Show signing help',
  settings: 'Settings'
} as const

export default navigation
