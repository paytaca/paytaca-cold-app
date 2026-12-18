import { defineCapacitorConfig } from '@quasar/app-vite/capacitor'
// Load root .env natively in Node 20.6+ if not already loaded by Quasar
try {
  process.loadEnvFile?.('../.env');
} catch {
  // Ignore if .env doesn't exist (uses fallback below)
}
export default defineCapacitorConfig({
  appId: process.env.APP_BUNDLE_ID || 'com.example.yourapp',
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
