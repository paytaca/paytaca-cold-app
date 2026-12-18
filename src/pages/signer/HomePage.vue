<template>
  <div class="pc-page home-page">
    <template v-if="wallet">
      <section class="wallet-card" :aria-label="$t('home.wallet_card.aria_label')">
        <div class="wallet-card__glow wallet-card__glow--one" />
        <div class="wallet-card__glow wallet-card__glow--two" />

        <div class="wallet-card__top">
          <span class="wallet-card__eyebrow">{{ $t('home.wallet_card.eyebrow') }} </span>
          <div class="wallet-card__switcher" role="group" :aria-label="$t('home.wallet_card.switcher_aria')">
            <button
              type="button"
              class="wallet-card__switch"
              :disabled="!canSwitchWallet"
              :aria-label="$t('home.wallet_card.previous_wallet_aria')"
              @click="switchWallet(-1)"
            >
              <q-icon name="chevron_left" />
            </button>
            <button
              type="button"
              class="wallet-card__switch"
              :disabled="!canSwitchWallet"
              :aria-label="$t('home.wallet_card.next_wallet_aria')"
              @click="switchWallet(1)"
            >
              <q-icon name="chevron_right" />
            </button>
          </div>
        </div>

        <div class="wallet-card__main">
          <div class="wallet-card__icon">
            <q-icon name="wallet" />
          </div>
          <div class="pc-grow">
            <div class="wallet-card__name">{{ wallet.name }}</div>
            <div class="wallet-card__source">{{ $t('home.wallet_card.source_line', { source: sourceLabel }) }} · m/44'/145'/0' · {{ wallet.fingerprint }} </div>
          </div>
        </div>

        <div class="wallet-card__divider" />

        <!-- <div class="wallet-card__meta">
          <div>
            <span class="wallet-card__meta-label">{{ $t('home.wallet_card.master_fingerprint') }}</span>
            <span class="wallet-card__meta-value mono">{{ wallet.fingerprint }}</span>
          </div>
          <div class="wallet-card__meta-right">
            <span class="wallet-card__meta-label">{{ $t('home.wallet_card.derivation') }}</span>
            <span class="wallet-card__meta-value mono">m/44'/145'/0'</span>
          </div>
        </div> -->

        <div class="wallet-card__export-row">
          <router-link :to="{ path: '/receive' }" class="wallet-card__export">
            <q-icon name="qr_code_2" />
            {{ $t('home.actions.export_wallet_button') }}
          </router-link>
        </div>
      </section>

      <ReceiveAddressPanel class="home-receive-panel pc-gradient-border" />

      <section id="help-section" class="pc-section-card how-card pc-gradient-border">
        <SigningGuide />
      </section>

      <div class="home-foot">
        <q-icon name="wifi_off" />
        <span>{{ $t('home.footer.note') }}</span>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import ReceiveAddressPanel from 'src/components/ReceiveAddressPanel.vue'
import SigningGuide from 'src/components/SigningGuide.vue'
import { useWalletStore } from 'src/stores/wallet'
import type { WalletSource } from 'src/core/wallet'

type HomeSourceKey =
  | 'home.wallet_card.source.mnemonic'
  | 'home.wallet_card.source.wif'
  | 'home.wallet_card.source.bip38'

const store = useWalletStore()
const { t } = useI18n()
const wallet = computed(() => store.activeWallet)
const canSwitchWallet = computed(() => store.wallets.length > 1)

async function switchWallet(step: -1 | 1): Promise<void> {
  const wallets = store.wallets
  if (wallets.length < 2) return
  const currentIndex = wallets.findIndex((item) => item.id === store.activeWalletId)
  if (currentIndex < 0) return
  const nextIndex = (currentIndex + step + wallets.length) % wallets.length
  await store.setActiveWallet(wallets[nextIndex]!.id)
}

const sourceKeys: Record<WalletSource, HomeSourceKey> = {
  mnemonic: 'home.wallet_card.source.mnemonic',
  wif: 'home.wallet_card.source.wif',
  bip38: 'home.wallet_card.source.bip38'
}

const sourceLabel = computed(() => t(sourceKeys[wallet.value?.source ?? 'mnemonic']))

onMounted(() => {
  store.clearSignedPsbt()
  store.clearPendingPsbt()
})
</script>

<style scoped>
.home-page {
  padding-top: 10px;
}

.wallet-card {
  position: relative;
  overflow: hidden;
  padding: 20px 20px 18px;
  border-radius: 22px;
  color: #fff;
  background: var(--pc-gradient);
  border: 1px solid rgba(255, 255, 255, 0.22);
  box-shadow: 0 18px 42px rgba(31, 76, 160, 0.3);
  isolation: isolate;
}

.wallet-card__glow {
  position: absolute;
  border-radius: 50%;
  pointer-events: none;
  z-index: -1;
}

.wallet-card__glow--one {
  width: 200px;
  height: 200px;
  top: -90px;
  right: -50px;
  background: radial-gradient(circle, rgba(255, 255, 255, 0.24), transparent 68%);
}

.wallet-card__glow--two {
  width: 220px;
  height: 220px;
  bottom: -130px;
  left: -80px;
  background: radial-gradient(circle, rgba(10, 40, 110, 0.35), transparent 70%);
}

.wallet-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.wallet-card__eyebrow {
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.72);
}

.wallet-card__switcher {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
  background: rgba(10, 37, 84, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.22);
  flex: none;
}

.wallet-card__switch {
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  color: #fff;
  cursor: pointer;
  transition: background-color 0.16s ease, transform 0.12s ease, opacity 0.16s ease;
}

.wallet-card__switch:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.2);
}

.wallet-card__switch:active:not(:disabled) {
  transform: scale(0.92);
}

.wallet-card__switch:focus-visible {
  outline: 2px solid rgba(255, 255, 255, 0.85);
  outline-offset: 1px;
}

.wallet-card__switch:disabled {
  opacity: 0.45;
  cursor: default;
}

.wallet-card__switch .q-icon {
  font-size: 21px;
}

.wallet-card__main {
  display: flex;
  align-items: center;
  gap: 13px;
  margin-top: 20px;
}

.wallet-card__icon {
  width: 46px;
  height: 46px;
  border-radius: 15px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.24);
  flex: none;
}

.wallet-card__icon .q-icon {
  font-size: 28px;
}

.wallet-card__name {
  font-size: 23px;
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: -0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wallet-card__source {
  margin-top: 3px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.76);
}

.wallet-card__divider {
  height: 1px;
  margin: 18px 0 14px;
  background: rgba(255, 255, 255, 0.18);
}

.wallet-card__meta {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.wallet-card__meta > div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.wallet-card__meta-right {
  text-align: right;
}

.wallet-card__meta-label {
  display: block;
  font-size: 10px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.65);
}

.wallet-card__meta-value {
  font-size: 13px;
  color: #fff;
}

.wallet-card__export-row {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

.wallet-card__export {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 10px 15px;
  border-radius: 12px;
  color: #fff;
  text-decoration: none;
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.2;
  background: rgba(255, 255, 255, 0.17);
  border: 1px solid rgba(255, 255, 255, 0.28);
  box-shadow: 0 6px 16px rgba(10, 37, 84, 0.16);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  transition: background-color 0.16s ease, transform 0.12s ease;
}

.wallet-card__export:hover {
  background: rgba(255, 255, 255, 0.25);
}

.wallet-card__export:active {
  transform: scale(0.97);
}

.wallet-card__export:focus-visible {
  outline: 2px solid rgba(255, 255, 255, 0.9);
  outline-offset: 2px;
}

.wallet-card__export .q-icon {
  font-size: 20px;
}

.home-receive-panel {
  margin-top: 16px;
}

.how-card {
  margin-top: 16px;
  padding: 16px 18px;
}

.home-foot {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 14px;
  font-size: 11px;
  color: var(--pc-text-soft);
  text-align: center;
}

.home-foot .q-icon {
  font-size: 15px;
}
</style>
