import { defineCapacitorConfig } from '@quasar/app-vite/capacitor'

export default defineCapacitorConfig({
  appId: 'com.paytaca.cold',
  appName: 'Paytaca Cold',
  webDir: 'www',
  loggingBehavior: 'none',
  server: {
    androidScheme: 'https'
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false
  },
  ios: {
    contentInset: 'automatic',
    webContentsDebuggingEnabled: false,
    limitsNavigationsToAppBoundDomains: true
  },
  plugins: {
    Preferences: {
      group: 'PaytacaCold'
    }
  }
})
