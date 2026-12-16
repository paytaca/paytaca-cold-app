import { defineConfig } from '#q-app'
import { fileURLToPath } from 'node:url'
import { inertUrlLiterals } from './scripts/vite-plugin-inert-urls.mjs'
import { devOnlyCsp } from './scripts/vite-plugin-dev-csp.mjs'
import { bitjsonQrCodeCspPatch } from './scripts/vite-plugin-bitjson-csp.mjs'

export default defineConfig((ctx) => ({
  boot: ['i18n'],

  css: ['fonts.css', 'app.scss'],

  extras: ['material-icons', 'mdi-v7'],

  build: {
    target: {
      browser: ['es2022', 'chrome115', 'safari15', 'firefox115'],
      node: 'node22'
    },
    vueRouterMode: 'hash',
    distDir: 'dist',
    showProgress: false,
    sourceMap: false,
    extendViteConf(viteConf) {
      viteConf.plugins = [...(viteConf.plugins || []), inertUrlLiterals(), devOnlyCsp(), bitjsonQrCodeCspPatch()]
      viteConf.define = {
        ...(viteConf.define || {}),
        global: 'globalThis'
      }
      // Keep @bitjson/qr-code out of dependency pre-bundling so the CSP-safe
      // Stencil runtime patch runs consistently in dev and production.
      viteConf.optimizeDeps = {
        ...(viteConf.optimizeDeps || {}),
        exclude: [...(viteConf.optimizeDeps?.exclude || []), '@bitjson/qr-code']
      }
      viteConf.resolve = {
        ...(viteConf.resolve || {}),
        alias: {
          ...(viteConf.resolve?.alias || {}),
          src: fileURLToPath(new URL('./src', import.meta.url)),
          'qrcode-generator': fileURLToPath(new URL('./src/vendor/qrcode-generator.mjs', import.meta.url))
        }
      }
    }
  },

  devServer: {
    open: false,
    port: 9000
  },

  framework: {
    config: {
      dark: false,
      notify: {
        position: 'top',
        timeout: 2400,
        group: true
      }
    },
    lang: 'en-US',
    plugins: ['Dialog', 'Notify', 'LocalStorage'],
    cssAddon: true
  },

  animations: 'all',

  capacitor: {
    hideSplashscreen: true,
    backButtonExit: '/'
  }
}))
