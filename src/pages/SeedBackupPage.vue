<template>
  <div class="pc-page backup-page">
    <section v-if="!revealed" class="pc-section-card backup-gate">
      <div class="backup-gate__icon"><q-icon name="shield" /></div>
      <div class="pc-title">Unlock to view backup</div>
      <p class="pc-subtitle">
        Re-enter your PIN{{ store.biometricEnabled ? ` or use ${store.biometricLabel}` : '' }} to reveal
        {{ wallet?.source === 'mnemonic' ? 'the recovery phrase' : 'the private key' }} for
        <strong>{{ wallet?.name }}</strong>.
      </p>

      <button
        v-if="store.biometricEnabled"
        type="button"
        class="pc-btn pc-btn--brand pc-btn--block backup-bio"
        :disabled="checking"
        @click="unlockBiometric"
      >
        <q-icon name="fingerprint" />
        Use {{ store.biometricLabel }}
      </button>

      <div class="backup-or"><span>or enter PIN</span></div>

      <div v-if="store.failedAttempts >= 7" class="backup-lock-warning" role="alert">
        <q-icon name="warning_amber" />
        <div>
          <p class="backup-lock-warning__title">{{ warningAttemptsText }}</p>
          <p class="backup-lock-warning__hint">{{ $t('pin.warning.restore_hint') }}</p>
        </div>
      </div>

      <PinPad
        v-model="pin"
        :disabled="checking || store.isLockedOut"
        :error-signal="errorSignal"
        @complete="unlockPin"
      />
      <p v-if="store.isLockedOut" class="backup-error" role="alert">
        {{ $t('pin.lockout.countdown', { time: lockoutTime }) }}
      </p>
      <p v-if="error" class="backup-error" role="alert">{{ error }}</p>
    </section>

    <template v-else-if="wallet && secret">
      <div class="pc-alert pc-alert--warn backup-warning" role="status">
        <q-icon name="warning_amber" />
        <span>
          Anyone who has this {{ secret.kind === 'mnemonic' ? 'recovery phrase' : 'private key' }} controls the wallet.
          Never share it, photograph it or type it into another app.
        </span>
      </div>

      <section class="pc-section-card backup-view">
        <div class="backup-view__head">
          <div>
            <div class="pc-section-label">{{ secret.kind === 'mnemonic' ? 'Recovery phrase' : 'Private key (WIF)' }}</div>
            <div class="backup-view__name">{{ wallet.name }}</div>
          </div>
          <span class="backup-fingerprint mono">{{ wallet.fingerprint }}</span>
        </div>

        <template v-if="secret.kind === 'mnemonic'">
          <div class="backup-word-grid">
            <div v-for="(word, index) in mnemonicWords" :key="index" class="backup-word">
              <span class="backup-word__num">{{ index + 1 }}</span>
              <span class="backup-word__text">{{ word }}</span>
            </div>
          </div>
          <p class="backup-note">Write the words down in this exact order. This is a {{ mnemonicWords.length }}-word BIP39 phrase.</p>
        </template>

        <template v-else>
          <div class="backup-wif mono break-all">{{ secret.value }}</div>
          <p class="backup-note">
            This imported key is used as a deterministic BIP32 seed to derive the account
            <span class="mono">m/44'/145'/0'</span>, so it can pair with Paytaca through an xpub.
          </p>
        </template>
      </section>

      <button type="button" class="pc-btn pc-btn--surface pc-btn--block" @click="hideBackup">
        <q-icon name="visibility_off" />
        Hide backup
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import PinPad from 'src/components/PinPad.vue'
import { formatCountdown } from 'src/core/format'
import { authenticateBiometric } from 'src/core/storage'
import type { WalletSecret } from 'src/core/wallet'
import { PinAttemptError, useWalletStore } from 'src/stores/wallet'

const router = useRouter()
const $q = useQuasar()
const { t } = useI18n()
const store = useWalletStore()

const wallet = computed(() => store.activeWallet)
const secret = ref<WalletSecret | null>(null)
const mnemonicWords = computed(() => (secret.value?.kind === 'mnemonic' ? secret.value.value.split(' ') : []))

const revealed = ref(false)
const pin = ref('')
const checking = ref(false)
const error = ref('')
const errorSignal = ref(0)
const lockoutTime = computed(() => formatCountdown(store.lockoutRemainingMs))
const warningAttemptsText = computed(() =>
  t('pin.warning.attempts_left', { count: store.remainingAttempts }, store.remainingAttempts)
)
const invalidPinText = computed(() =>
  t('pin.errors.invalid_pin', { count: store.remainingAttempts }, store.remainingAttempts)
)
let autoHideTimer: ReturnType<typeof setTimeout> | null = null

function resetPad(): void {
  pin.value = ''
  errorSignal.value++
}

async function unlockPin(value: string): Promise<void> {
  if (checking.value) return
  if (store.isLockedOut) {
    resetPad()
    return
  }
  checking.value = true
  error.value = ''
  try {
    const ok = await store.verifyPin(value)
    if (!ok) {
      error.value = invalidPinText.value
      resetPad()
      return
    }
    showBackup()
  } catch (e) {
    if (!store.hasVault) {
      $q.notify({ type: 'negative', message: t('pin.errors.vault_wiped'), timeout: 5000 })
      await router.replace('/onboarding')
      return
    }
    if (e instanceof PinAttemptError && e.reason === 'locked_out') {
      error.value = ''
    } else if (e instanceof PinAttemptError && e.reason === 'invalid_pin') {
      error.value = invalidPinText.value
    } else {
      error.value = e instanceof Error ? e.message : t('common.validation.generic')
    }
    resetPad()
  } finally {
    checking.value = false
  }
}

async function unlockBiometric(): Promise<void> {
  if (checking.value) return
  checking.value = true
  error.value = ''
  try {
    await authenticateBiometric('View wallet backup')
    showBackup()
  } catch (e) {
    const message = e instanceof Error ? e.message : ''
    error.value = /cancel|use pin/i.test(message) ? 'Use your PIN to view the backup.' : message || 'Biometric authentication failed'
  } finally {
    checking.value = false
  }
}

function showBackup(): void {
  let loaded: WalletSecret
  try {
    loaded = store.getActiveSecret()
  } catch (e) {
    secret.value = null
    revealed.value = false
    error.value = e instanceof Error ? e.message : 'No backup is available for this wallet'
    return
  }
  secret.value = loaded
  revealed.value = true
  pin.value = ''
  error.value = ''
  if (autoHideTimer) clearTimeout(autoHideTimer)
  autoHideTimer = setTimeout(() => hideBackup(), 60_000)
}

function hideBackup(): void {
  revealed.value = false
  secret.value = null
  pin.value = ''
  error.value = ''
  if (autoHideTimer) {
    clearTimeout(autoHideTimer)
    autoHideTimer = null
  }
}

watch(
  () => store.activeWalletId,
  () => hideBackup()
)

onBeforeUnmount(() => {
  if (autoHideTimer) clearTimeout(autoHideTimer)
  pin.value = ''
  secret.value = null
})
</script>

<style scoped>
.backup-page {
  padding-top: 14px;
  padding-bottom: calc(30px + var(--pc-safe-bottom));
}

.backup-gate {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 22px 18px;
  gap: 8px;
}

.backup-gate__icon {
  width: 54px;
  height: 54px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: var(--pc-gradient);
  box-shadow: 0 8px 22px rgba(59, 123, 246, 0.28);
  margin-bottom: 4px;
}

.backup-gate__icon .q-icon {
  font-size: 28px;
}

.backup-gate .pc-title {
  font-size: 20px;
}

.backup-gate .pc-subtitle {
  margin: 0;
  max-width: 320px;
}

.backup-gate .pc-subtitle strong {
  color: var(--pc-text);
  font-weight: 500;
}

.backup-bio {
  margin-top: 10px;
  max-width: 300px;
}

.backup-or {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  max-width: 280px;
  margin: 4px 0;
  font-size: 11px;
  color: var(--pc-text-soft);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.backup-or::before,
.backup-or::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--pc-divider);
}

.backup-gate :deep(.pin-pad) {
  margin-top: 4px;
}

.backup-error {
  margin: 4px 0 0;
  padding: 6px 12px;
  border-radius: 10px;
  background: rgba(229, 72, 77, 0.12);
  color: var(--pc-negative);
  font-size: 12px;
}

.backup-lock-warning {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  max-width: 300px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(229, 72, 77, 0.12);
  border: 1px solid rgba(229, 72, 77, 0.35);
  text-align: left;
  font-size: 12px;
  line-height: 1.45;
}

.backup-lock-warning .q-icon {
  flex: none;
  margin-top: 1px;
  font-size: 18px;
  color: var(--pc-negative);
}

.backup-lock-warning__title {
  margin: 0;
  font-weight: 600;
}

.backup-lock-warning__hint {
  margin: 4px 0 0;
  color: var(--pc-text-muted);
}

.backup-warning {
  margin-bottom: 12px;
}

.backup-view {
  padding: 18px;
  margin-bottom: 12px;
}

.backup-view__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.backup-view__name {
  margin-top: 2px;
  font-size: 17px;
  font-weight: 500;
}

.backup-fingerprint {
  font-size: 11px;
  color: var(--pc-text-muted);
  padding: 3px 7px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--pc-brand) 8%, transparent);
}

.backup-word-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.backup-word {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 8px;
  border-radius: 11px;
  background: color-mix(in srgb, var(--pc-brand) 7%, transparent);
  border: 1px solid color-mix(in srgb, var(--pc-brand) 14%, transparent);
  min-width: 0;
}

.backup-word__num {
  font-size: 10.5px;
  color: var(--pc-text-soft);
  min-width: 16px;
  text-align: right;
  flex: none;
}

.backup-word__text {
  font-size: 14px;
  font-weight: 400;
  overflow: hidden;
  text-overflow: ellipsis;
}

.backup-wif {
  padding: 14px;
  border-radius: 13px;
  background: color-mix(in srgb, var(--pc-brand) 7%, transparent);
  border: 1px solid color-mix(in srgb, var(--pc-brand) 14%, transparent);
  font-size: 13px;
  line-height: 1.65;
}

.backup-note {
  margin: 12px 0 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--pc-text-muted);
}

@media (max-width: 360px) {
  .backup-word-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
