<template>
  <div class="pc-page settings-page">
    <template v-if="activeWallet">
      <section class="pc-section-card settings-hero">
        <div class="settings-hero__top">
          <div class="settings-hero__icon"><q-icon name="account_balance_wallet" /></div>
          <div class="pc-grow">
            <div class="pc-section-label">{{ $t('settings.hero.eyebrow') }}</div>
            <div class="settings-hero__name">{{ activeWallet.name }}</div>
            <div class="settings-hero__meta">{{ sourceLabel(activeWallet.source) }} · <span class="mono">{{ activeWallet.fingerprint }}</span></div>
          </div>
        </div>
        <div class="settings-hero__address mono break-all">{{ activeWallet.firstAddress }}</div>
      </section>

      <section class="pc-section-card settings-card">
        <div class="settings-card__head">
          <span class="pc-section-label">{{ $t('settings.wallets.title') }}</span>
          <span class="review-count">{{ store.wallets.length }}</span>
        </div>

        <div class="wallet-list">
          <div v-for="wallet in store.wallets" :key="wallet.id" class="wallet-row" :class="{ 'wallet-row--active': wallet.id === store.activeWalletId }">
            <button
              type="button"
              class="wallet-row__main"
              :aria-pressed="wallet.id === store.activeWalletId"
              :aria-label="$t('settings.wallets.switch_button_aria', { name: wallet.name })"
              @click="activate(wallet.id)"
            >
              <span class="wallet-row__icon">
                <q-icon :name="wallet.id === store.activeWalletId ? 'check_circle' : 'radio_button_unchecked'" />
              </span>
              <span class="pc-grow">
                <span class="wallet-row__name">{{ wallet.name }}</span>
                <span class="wallet-row__meta">{{ sourceLabel(wallet.source) }} · <span class="mono">{{ wallet.fingerprint }}</span></span>
                <span class="wallet-row__meta mono">{{ wallet.derivationPath }}</span>
              </span>
              <span v-if="wallet.id === store.activeWalletId" class="wallet-row__badge">{{ $t('common.status.active') }}</span>
            </button>
            <button
              v-if="store.wallets.length > 1"
              type="button"
              class="wallet-row__remove"
              :aria-label="$t('settings.wallets.remove_button_aria', { name: wallet.name })"
              @click="confirmRemove(wallet)"
            >
              <q-icon name="delete_outline" />
            </button>
          </div>
        </div>

        <div class="pc-divider" />

        <div class="add-wallet-actions">
          <router-link :to="{ path: '/onboarding/create', query: { add: '1' } }" class="pc-btn pc-btn--ghost pc-btn--sm">
            <q-icon name="add" />
            {{ $t('settings.wallets.create_button') }}
          </router-link>
          <router-link :to="{ path: '/onboarding/import', query: { add: '1' } }" class="pc-btn pc-btn--surface pc-btn--sm">
            <q-icon name="download" />
            {{ $t('settings.wallets.import_button') }}
          </router-link>
        </div>
      </section>

      <section class="pc-section-card settings-card settings-card--list">
        <div class="settings-card__head">
          <span class="pc-section-label">{{ $t('settings.backup.title') }}</span>
        </div>
        <button type="button" class="pc-settings-item" @click="router.push('/settings/backup')">
          <span class="pc-settings-item__icon"><q-icon name="key" /></span>
          <span class="pc-grow">
            <span class="settings-item__title">{{ $t('settings.backup.view_button') }}</span>
            <span class="settings-item__desc">{{ $t('settings.backup.view_description') }}</span>
          </span>
          <q-icon name="chevron_right" class="pc-chevron" />
        </button>
      </section>

      <section class="pc-section-card settings-card settings-card--list">
        <div class="settings-card__head">
          <span class="pc-section-label">{{ $t('settings.security.title') }}</span>
        </div>

        <div class="pc-settings-item settings-item--static">
          <span class="pc-settings-item__icon"><q-icon name="fingerprint" /></span>
          <span class="pc-grow">
            <span class="settings-item__title">{{ $t('settings.security.biometric.title', { biometric: store.biometricLabel }) }}</span>
            <span class="settings-item__desc">
              {{
                store.biometricAvailable
                  ? $t('settings.security.biometric.description_available')
                  : $t('settings.security.biometric.description_unavailable')
              }}
            </span>
          </span>
          <button
            type="button"
            class="pc-switch"
            :class="{ 'is-on': store.biometricEnabled }"
            role="switch"
            :aria-checked="store.biometricEnabled"
            :aria-label="$t('settings.security.biometric.switch_aria', { biometric: store.biometricLabel })"
            :disabled="!store.biometricAvailable || bioBusy"
            @click="toggleBiometrics"
          >
            <span />
          </button>
        </div>

        <button type="button" class="pc-settings-item" @click="router.push('/settings/pin')">
          <span class="pc-settings-item__icon"><q-icon name="password" /></span>
          <span class="pc-grow">
            <span class="settings-item__title">{{ $t('settings.security.change_pin.title') }}</span>
            <span class="settings-item__desc">{{ $t('settings.security.change_pin.description') }}</span>
          </span>
          <q-icon name="chevron_right" class="pc-chevron" />
        </button>

        <button type="button" class="pc-settings-item" @click="lockNow">
          <span class="pc-settings-item__icon"><q-icon name="lock" /></span>
          <span class="pc-grow">
            <span class="settings-item__title">{{ $t('settings.security.lock_now.title') }}</span>
            <span class="settings-item__desc">{{ $t('settings.security.lock_now.description') }}</span>
          </span>
          <q-icon name="chevron_right" class="pc-chevron" />
        </button>

        <div class="pc-settings-item settings-item--static">
          <span class="pc-settings-item__icon"><q-icon name="shield" /></span>
          <span class="pc-grow">
            <span class="settings-item__title">{{ $t('settings.security.vault_protection.title') }}</span>
            <span class="settings-item__desc">
              {{ vaultProtectionLabel }} · {{ vaultProtectionDescription }}
            </span>
          </span>
        </div>
      </section>

      <section class="pc-section-card settings-card">
        <div class="settings-card__head">
          <span class="pc-section-label">{{ $t('settings.appearance.title') }}</span>
        </div>
        <div class="pc-segmented theme-segmented" role="group" :aria-label="$t('settings.appearance.theme_group_aria')">
          <button
            v-for="option in themeOptions"
            :key="option.value"
            type="button"
            :class="{ 'is-active': store.themeMode === option.value }"
            @click="store.setTheme(option.value)"
          >
            <q-icon :name="option.icon" />
            {{ $t(option.labelKey) }}
          </button>
        </div>
      </section>

      <section class="pc-section-card settings-card about-card">
        <div class="pc-row pc-row--between">
          <div class="about-brand">
            <img src="/images/paytaca_cold_logo.png" alt="" class="about-logo" />
            <div>
              <div class="settings-item__title">{{ $t('settings.about.app_name') }}</div>
              <div class="settings-item__desc">{{ $t('settings.about.version', { version: appVersion }) }}</div>
            </div>
          </div>
          <span class="pc-badge pc-badge--change"><q-icon name="wifi_off" /> {{ $t('settings.about.badge') }}</span>
        </div>
        <div class="pc-divider" />
        <p class="about-copy">{{ $t('settings.about.description') }}</p>
      </section>

      <section class="settings-danger">
        <button type="button" class="pc-btn pc-btn--sm settings-erase" @click="confirmWipe">
          <q-icon name="delete_forever" />
          {{ $t('settings.danger.erase_button') }}
        </button>
        <p>{{ $t('settings.danger.erase_description') }}</p>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import { useWalletStore, type ThemeMode } from 'src/stores/wallet'
import type { WalletMetadata, WalletSource } from 'src/core/wallet'
import type { HardwareStorageTier } from 'src/core/hardware-security'

type ThemeLabelKey =
  | 'settings.appearance.themes.light'
  | 'settings.appearance.themes.dark'
  | 'settings.appearance.themes.system'

type WalletSourceLabelKey =
  | 'settings.wallets.source.mnemonic'
  | 'settings.wallets.source.wif'
  | 'settings.wallets.source.bip38'

type VaultProtectionLabelKey =
  | 'settings.security.vault_protection.tiers.pin_only'
  | 'settings.security.vault_protection.tiers.strongbox'
  | 'settings.security.vault_protection.tiers.tee'
  | 'settings.security.vault_protection.tiers.secure_enclave'
  | 'settings.security.vault_protection.tiers.software_keystore'
  | 'settings.security.vault_protection.tiers.web_spa'
  | 'settings.security.vault_protection.tiers.web_fallback'

const router = useRouter()
const $q = useQuasar()
const store = useWalletStore()
const { t } = useI18n()

const appVersion = '0.1.0'
const activeWallet = computed(() => store.activeWallet)
const bioBusy = ref(false)

const vaultProtectionKeys: Record<
  HardwareStorageTier | 'pin_only' | 'web_spa',
  VaultProtectionLabelKey
> = {
  pin_only: 'settings.security.vault_protection.tiers.pin_only',
  strongbox: 'settings.security.vault_protection.tiers.strongbox',
  tee: 'settings.security.vault_protection.tiers.tee',
  secure_enclave: 'settings.security.vault_protection.tiers.secure_enclave',
  software_keystore: 'settings.security.vault_protection.tiers.software_keystore',
  web_spa: 'settings.security.vault_protection.tiers.web_spa',
  web_fallback: 'settings.security.vault_protection.tiers.web_fallback'
}

const vaultProtectionLabel = computed(() => {
  if (store.hardwareSecurity.platform === 'web') return t(vaultProtectionKeys.web_spa)
  if (!store.biometricEnabled) return t(vaultProtectionKeys.pin_only)
  if (store.hardwareVaultActive) return t(vaultProtectionKeys[store.hardwareSecurity.storageTier])
  return t(vaultProtectionKeys.software_keystore)
})

const vaultProtectionDescription = computed(() =>
  store.hardwareSecurity.platform === 'web'
    ? t('settings.security.vault_protection.description_web')
    : t('settings.security.vault_protection.description')
)

// Explicit key maps keep every translation key statically greppable while
// letting labels follow the active locale.
const walletSourceKeys: Record<WalletSource, WalletSourceLabelKey> = {
  mnemonic: 'settings.wallets.source.mnemonic',
  wif: 'settings.wallets.source.wif',
  bip38: 'settings.wallets.source.bip38'
}

const themeOptions: Array<{ value: ThemeMode; labelKey: ThemeLabelKey; icon: string }> = [
  { value: 'light', labelKey: 'settings.appearance.themes.light', icon: 'light_mode' },
  { value: 'dark', labelKey: 'settings.appearance.themes.dark', icon: 'dark_mode' },
  { value: 'system', labelKey: 'settings.appearance.themes.system', icon: 'brightness_auto' }
]

function sourceLabel(source: WalletSource): string {
  return t(walletSourceKeys[source])
}

async function activate(id: string): Promise<void> {
  if (id === store.activeWalletId) return
  try {
    await store.setActiveWallet(id)
    const wallet = store.wallets.find((item) => item.id === id)
    $q.notify({
      type: 'positive',
      message: t('settings.wallets.notifications.switched', {
        name: wallet?.name ?? t('settings.wallets.notifications.fallback_wallet_name')
      })
    })
  } catch (e) {
    $q.notify({
      type: 'negative',
      message: e instanceof Error ? e.message : t('settings.wallets.notifications.switch_failed')
    })
  }
}

function confirmRemove(wallet: WalletMetadata): void {
  $q.dialog({
    title: t('settings.wallets.remove_dialog.title', { name: wallet.name }),
    message: t('settings.wallets.remove_dialog.message'),
    cancel: { label: t('common.actions.cancel'), flat: true, color: 'primary' },
    ok: { label: t('settings.wallets.remove_dialog.confirm_button'), flat: true, color: 'negative' },
    persistent: true
  }).onOk(async () => {
    try {
      await store.removeWallet(wallet.id)
      $q.notify({ type: 'positive', message: t('settings.wallets.notifications.removed') })
    } catch (e) {
      $q.notify({
        type: 'negative',
        message: e instanceof Error ? e.message : t('settings.wallets.notifications.remove_failed')
      })
    }
  })
}

async function toggleBiometrics(): Promise<void> {
  if (bioBusy.value) return
  bioBusy.value = true
  try {
    await store.setBiometricEnabled(!store.biometricEnabled)
    $q.notify({
      type: 'positive',
      message: store.biometricEnabled
        ? t('settings.security.biometric.enabled_notice', { biometric: store.biometricLabel })
        : t('settings.security.biometric.disabled_notice', { biometric: store.biometricLabel })
    })
  } catch (e) {
    const message = e instanceof Error ? e.message : t('settings.security.biometric.update_failed')
    if (!/cancel/i.test(message)) $q.notify({ type: 'negative', message })
  } finally {
    bioBusy.value = false
  }
}

function lockNow(): void {
  store.lock()
  void router.replace('/lock')
}

function confirmWipe(): void {
  $q.dialog({
    title: t('settings.danger.erase_dialog.title'),
    message: t('settings.danger.erase_dialog.message'),
    cancel: { label: t('common.actions.cancel'), flat: true, color: 'primary' },
    ok: { label: t('settings.danger.erase_dialog.confirm_button'), flat: true, color: 'negative' },
    persistent: true
  }).onOk(async () => {
    await store.wipeAll()
    await router.replace('/onboarding')
  })
}
</script>

<style scoped>
.settings-page {
  padding-top: 12px;
}

.settings-hero {
  margin-bottom: 14px;
  padding: 16px;
}

.settings-hero__top {
  display: flex;
  align-items: center;
  gap: 12px;
}

.settings-hero__icon {
  width: 46px;
  height: 46px;
  border-radius: 15px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: var(--pc-gradient);
  flex: none;
}

.settings-hero__icon .q-icon {
  font-size: 25px;
}

.settings-hero__name {
  margin-top: 1px;
  font-size: 18px;
  font-weight: 500;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.settings-hero__meta {
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--pc-text-muted);
}

.settings-hero__address {
  margin-top: 12px;
  padding: 9px 11px;
  border-radius: 11px;
  background: color-mix(in srgb, var(--pc-brand) 7%, transparent);
  font-size: 10.5px;
  line-height: 1.45;
}

.settings-card {
  padding: 14px 12px;
  margin-bottom: 14px;
}

.settings-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 6px 8px;
}

.settings-card--list {
  padding-top: 14px;
}

.review-count {
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 500;
  color: var(--pc-brand-deep);
  background: color-mix(in srgb, var(--pc-brand) 12%, transparent);
}

.body--dark .review-count {
  color: #a8dcff;
}

.wallet-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.wallet-row {
  display: flex;
  align-items: stretch;
  gap: 4px;
  border-radius: 14px;
  border: 1px solid transparent;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.wallet-row--active {
  background: color-mix(in srgb, var(--pc-brand) 8%, transparent);
  border-color: color-mix(in srgb, var(--pc-brand) 28%, transparent);
}

.wallet-row__main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 8px;
  border: 0;
  border-radius: 13px;
  background: transparent;
  color: var(--pc-text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.wallet-row__icon {
  color: var(--pc-brand);
  flex: none;
}

.wallet-row__icon .q-icon {
  font-size: 22px;
}

.wallet-row__main > .pc-grow {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.wallet-row__name {
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wallet-row__meta {
  font-size: 10.5px;
  color: var(--pc-text-muted);
  line-height: 1.35;
}

.wallet-row__badge {
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #0f6b38;
  background: rgba(33, 186, 69, 0.14);
  padding: 3px 7px;
  border-radius: 999px;
  flex: none;
}

.body--dark .wallet-row__badge {
  color: #a7f3c3;
}

.wallet-row__remove {
  width: 40px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: var(--pc-text-soft);
  cursor: pointer;
  flex: none;
}

.wallet-row__remove:hover {
  color: var(--pc-negative);
  background: rgba(229, 72, 77, 0.08);
}

.wallet-row__remove .q-icon {
  font-size: 20px;
}

.add-wallet-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.settings-item--static {
  cursor: default;
}

.settings-item--static:hover {
  background: transparent;
}

.settings-item__title {
  display: block;
  font-size: 14px;
  font-weight: 400;
  line-height: 1.35;
}

.settings-item__desc {
  display: block;
  margin-top: 2px;
  font-size: 11.5px;
  line-height: 1.4;
  color: var(--pc-text-muted);
}

.pc-switch {
  width: 44px;
  height: 26px;
  padding: 3px;
  border: 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--pc-text) 18%, transparent);
  flex: none;
  cursor: pointer;
  transition: background-color 0.18s ease, opacity 0.18s ease;
}

.pc-switch span {
  display: block;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
  transition: transform 0.18s ease;
}

.pc-switch.is-on {
  background: #21ba45;
}

.pc-switch.is-on span {
  transform: translateX(18px);
}

.pc-switch:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.theme-segmented button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 40px;
}

.theme-segmented button .q-icon {
  font-size: 17px;
}

.about-card {
  padding: 16px;
}

.about-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.about-logo {
  width: 42px;
  height: 46px;
  object-fit: contain;
  flex: none;
}

.about-copy {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--pc-text-muted);
}

.settings-danger {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 6px 0 10px;
  text-align: center;
}

.settings-erase {
  color: var(--pc-negative);
  background: transparent;
  border: 1px solid color-mix(in srgb, var(--pc-negative) 35%, transparent);
  box-shadow: none;
}

.settings-danger p {
  margin: 0;
  max-width: 320px;
  font-size: 11px;
  line-height: 1.5;
  color: var(--pc-text-soft);
}
</style>
