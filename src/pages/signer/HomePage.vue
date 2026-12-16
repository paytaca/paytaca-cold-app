<template>
  <div class="pc-page home-page">
    <template v-if="wallet">
      <section class="wallet-card" aria-label="Active cold wallet">
        <div class="wallet-card__glow wallet-card__glow--one" />
        <div class="wallet-card__glow wallet-card__glow--two" />

        <div class="wallet-card__top">
          <span class="wallet-card__eyebrow">Active wallet</span>
          <span class="pc-badge pc-badge--airgapped">
            <q-icon name="shield" />
            Airgapped
          </span>
        </div>

        <div class="wallet-card__main">
          <div class="wallet-card__icon">
            <q-icon name="currency_bitcoin" />
          </div>
          <div class="pc-grow">
            <div class="wallet-card__name">{{ wallet.name }}</div>
            <div class="wallet-card__source">{{ sourceLabel }} · Mainnet</div>
          </div>
        </div>

        <div class="wallet-card__divider" />

        <div class="wallet-card__meta">
          <div>
            <span class="wallet-card__meta-label">Master fingerprint</span>
            <span class="wallet-card__meta-value mono">{{ wallet.fingerprint }}</span>
          </div>
          <div class="wallet-card__meta-right">
            <span class="wallet-card__meta-label">Derivation</span>
            <span class="wallet-card__meta-value mono">m/44'/145'/0'</span>
          </div>
        </div>

        <div class="wallet-card__address">
          <span class="wallet-card__meta-label">First receive address</span>
          <span class="wallet-card__address-value mono">{{ wallet.firstAddress }}</span>
        </div>
      </section>

      <div class="home-actions">
        <button type="button" class="scan-btn" @click="router.push('/scan')">
          <span class="scan-btn__icon"><q-icon name="qr_code_scanner" /></span>
          <span class="pc-grow">
            <span class="scan-btn__title">Scan Unsigned PSBT</span>
            <span class="scan-btn__hint">Scan the animated QR shown in Paytaca</span>
          </span>
          <q-icon name="arrow_forward" class="scan-btn__arrow" />
        </button>

        <button type="button" class="pc-btn pc-btn--ghost pc-btn--block" @click="router.push('/receive')">
          <q-icon name="qr_code_2" />
          Show xPub / Receive QR
        </button>
      </div>

      <section class="pc-section-card how-card">
        <div class="pc-section-label">How signing works</div>
        <ol class="how-list">
          <li>
            <span class="how-step">1</span>
            <span><strong>Scan</strong> the unsigned transaction QR from Paytaca.</span>
          </li>
          <li>
            <span class="how-step">2</span>
            <span><strong>Review</strong> every recipient, token, change output and the fee.</span>
          </li>
          <li>
            <span class="how-step">3</span>
            <span><strong>Sign</strong> and show the signed PSBT QR back to Paytaca to verify and broadcast.</span>
          </li>
        </ol>
      </section>

      <div class="home-foot">
        <q-icon name="wifi_off" />
        <span>Airgapped by design — no internet permission, no network requests</span>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useWalletStore } from 'src/stores/wallet'

const router = useRouter()
const store = useWalletStore()
const wallet = computed(() => store.activeWallet)

const sourceLabel = computed(() => {
  switch (wallet.value?.source) {
    case 'wif':
      return 'WIF key · BIP32 seed'
    case 'bip38':
      return 'BIP38 key · BIP32 seed'
    default:
      return 'Recovery phrase'
  }
})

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

.wallet-card__address {
  margin-top: 13px;
}

.wallet-card__address-value {
  display: block;
  margin-top: 3px;
  font-size: 11.5px;
  line-height: 1.45;
  color: #fff;
  word-break: break-all;
}

.home-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 16px;
}

.scan-btn {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  padding: 16px;
  border: 0;
  border-radius: 20px;
  color: #fff;
  background: var(--pc-gradient);
  box-shadow: 0 14px 30px rgba(59, 123, 246, 0.32);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: transform 0.14s ease, box-shadow 0.2s ease;
}

.scan-btn:active {
  transform: scale(0.985);
}

.scan-btn__icon {
  width: 48px;
  height: 48px;
  border-radius: 15px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.24);
  flex: none;
}

.scan-btn__icon .q-icon {
  font-size: 27px;
}

.scan-btn__title {
  display: block;
  font-size: 17px;
  font-weight: 500;
  line-height: 1.3;
}

.scan-btn__hint {
  display: block;
  margin-top: 2px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.78);
}

.scan-btn__arrow {
  font-size: 22px;
  opacity: 0.9;
  flex: none;
}

.how-card {
  margin-top: 16px;
  padding: 16px 18px;
}

.how-list {
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.how-list li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--pc-text-muted);
}

.how-list strong {
  color: var(--pc-text);
  font-weight: 500;
}

.how-step {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 500;
  color: #fff;
  background: var(--pc-gradient);
  flex: none;
  margin-top: 0;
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
