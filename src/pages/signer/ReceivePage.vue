<template>
  <div class="pc-page receive-page">
    <template v-if="wallet">
      <div class="pc-segmented receive-tabs" role="tablist" aria-label="Pairing options">
        <button type="button" role="tab" :aria-selected="tab === 'pair'" :class="{ 'is-active': tab === 'pair' }" @click="tab = 'pair'">
          Pair with Paytaca
        </button>
        <button type="button" role="tab" :aria-selected="tab === 'xpub'" :class="{ 'is-active': tab === 'xpub' }" @click="tab = 'xpub'">
          xPub
        </button>
        <button type="button" role="tab" :aria-selected="tab === 'receive'" :class="{ 'is-active': tab === 'receive' }" @click="tab = 'receive'">
          Receive
        </button>
      </div>

      <template v-if="tab === 'pair'">
        <section class="pc-section-card pair-card">
          <div class="pc-title">Pair a watch-only wallet</div>
          <p class="pc-subtitle">
            In Paytaca, open <strong>Accounts → Import read-only wallet</strong> and scan this QR. It contains the xpub,
            master fingerprint and derivation path, protected by a BSMS checksum.
          </p>

          <div class="pair-qr">
            <div class="pc-qr-frame">
              <QrCanvas :value="wallet.bsms" :size="300" ecl="Q" label="BSMS watch-only pairing QR code" />
            </div>
          </div>

          <div class="pair-meta">
            <div class="pair-meta__row">
              <span class="pc-section-label">Fingerprint</span>
              <span class="mono">{{ wallet.fingerprint }}</span>
            </div>
            <div class="pair-meta__row">
              <span class="pc-section-label">Derivation</span>
              <span class="mono">{{ wallet.derivationPath }}</span>
            </div>
            <div class="pair-meta__row">
              <span class="pc-section-label">Account</span>
              <span class="mono">Receive 0/* · Change 1/*</span>
            </div>
          </div>

          <div class="pair-actions">
            <button type="button" class="pc-btn pc-btn--brand pc-btn--block" @click="copy(wallet.bsms, 'BSMS record copied')">
              <q-icon name="content_copy" />
              Copy BSMS record
            </button>
            <button type="button" class="pc-btn pc-btn--surface pc-btn--block" @click="copy(wallet.xpub, 'xPub copied')">
              <q-icon name="key" />
              Copy xPub
            </button>
          </div>

          <details class="pair-details">
            <summary>View BSMS record text</summary>
            <pre class="mono break-all">{{ wallet.bsms }}</pre>
          </details>
        </section>
      </template>

      <template v-else-if="tab === 'xpub'">
        <section class="pc-section-card pair-card">
          <div class="pc-title">Account xPub</div>
          <p class="pc-subtitle">
            Mainnet extended public key for <span class="mono">m/44'/145'/0'</span>. The BSMS QR on the pairing tab is
            preferred because it also carries the fingerprint and path.
          </p>

          <div class="pair-qr">
            <div class="pc-qr-frame">
              <QrCanvas :value="wallet.xpub" :size="280" ecl="Q" label="Account xpub QR code" />
            </div>
          </div>

          <div class="xpub-text mono break-all">{{ wallet.xpub }}</div>

          <button type="button" class="pc-btn pc-btn--brand pc-btn--block" @click="copy(wallet.xpub, 'xPub copied')">
            <q-icon name="content_copy" />
            Copy xPub
          </button>
        </section>
      </template>

      <template v-else>
        <section class="pc-section-card pair-card">
          <div class="pc-title">Receive Bitcoin Cash</div>
          <p class="pc-subtitle">Share this address from your watch-only wallet. Only receive funds to addresses derived from this account.</p>

          <div class="pair-qr">
            <div class="pc-qr-frame">
              <QrCanvas :value="selectedAddress.address" :size="280" ecl="Q" label="Receive address QR code" />
            </div>
          </div>

          <div class="receive-address">
            <span class="pc-section-label">Address · {{ selectedAddress.path }}</span>
            <span class="mono break-all">{{ selectedAddress.address }}</span>
          </div>

          <button type="button" class="pc-btn pc-btn--brand pc-btn--block" @click="copy(selectedAddress.address, 'Address copied')">
            <q-icon name="content_copy" />
            Copy address
          </button>

          <div class="pc-divider" />

          <div class="pc-section-label receive-list-label">Receive addresses</div>
          <div class="receive-list">
            <button
              v-for="(item, index) in receiveAddresses"
              :key="item.path"
              type="button"
              class="receive-item"
              :class="{ 'is-selected': selectedIndex === index }"
              @click="selectedIndex = index"
            >
              <span class="receive-item__index">{{ index }}</span>
              <span class="receive-item__address mono">{{ item.address }}</span>
              <q-icon :name="selectedIndex === index ? 'qr_code_2' : 'chevron_right'" />
            </button>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useQuasar } from 'quasar'
import QrCanvas from 'src/components/QrCanvas.vue'
import { copyText } from 'src/core/clipboard'
import { deriveReceiveAddresses } from 'src/core/wallet'
import { useWalletStore } from 'src/stores/wallet'

const $q = useQuasar()
const store = useWalletStore()
const wallet = computed(() => store.activeWallet)
const tab = ref<'pair' | 'xpub' | 'receive'>('pair')
const selectedIndex = ref(0)

const receiveAddresses = computed(() => (wallet.value ? deriveReceiveAddresses(wallet.value.xpub, 0, 10) : []))
const selectedAddress = computed(() => receiveAddresses.value[selectedIndex.value] ?? { path: '0/0', address: wallet.value?.firstAddress ?? '' })

async function copy(text: string, message: string): Promise<void> {
  const ok = await copyText(text)
  $q.notify({ type: ok ? 'positive' : 'negative', message: ok ? message : 'Clipboard is unavailable' })
}
</script>

<style scoped>
.receive-page {
  padding-top: 12px;
}

.receive-tabs {
  margin-bottom: 14px;
}

.receive-tabs button {
  min-height: 42px;
  font-size: 12.5px;
  padding: 6px 4px;
}

.pair-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px 18px;
}

.pair-card .pc-title {
  font-size: 19px;
}

.pair-card .pc-subtitle {
  margin-top: -8px;
}

.pair-card .pc-subtitle strong {
  color: var(--pc-text);
  font-weight: 500;
}

.pair-qr {
  display: flex;
  justify-content: center;
  padding: 6px 0 2px;
}

.pair-qr .pc-qr-frame {
  padding: 12px;
}

.pair-meta {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--pc-brand) 7%, transparent);
  font-size: 13px;
}

.pair-meta__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.pair-meta__row .mono {
  font-size: 12px;
  text-align: right;
  word-break: break-all;
}

.pair-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pair-details {
  border-radius: 12px;
  background: color-mix(in srgb, var(--pc-brand) 6%, transparent);
  padding: 10px 12px;
  font-size: 12px;
  color: var(--pc-text-muted);
}

.pair-details summary {
  cursor: pointer;
  user-select: none;
  font-weight: 400;
  color: var(--pc-text);
}

.pair-details pre {
  margin: 10px 0 0;
  padding: 10px;
  border-radius: 9px;
  background: var(--pc-surface);
  color: var(--pc-text);
  font-size: 11px;
  line-height: 1.55;
  white-space: pre-wrap;
}

.xpub-text,
.receive-address {
  padding: 12px 14px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--pc-brand) 7%, transparent);
  font-size: 12px;
  line-height: 1.55;
}

.receive-address {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12.5px;
}

.receive-list-label {
  margin-bottom: -4px;
}

.receive-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.receive-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 10px;
  border-radius: 12px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--pc-text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.receive-item:hover {
  background: color-mix(in srgb, var(--pc-brand) 6%, transparent);
}

.receive-item.is-selected {
  background: color-mix(in srgb, var(--pc-brand) 10%, transparent);
  border-color: color-mix(in srgb, var(--pc-brand) 30%, transparent);
}

.receive-item__index {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  color: var(--pc-brand-deep);
  background: color-mix(in srgb, var(--pc-brand) 12%, transparent);
  flex: none;
}

.body--dark .receive-item__index {
  color: #9dd4ff;
}

.receive-item__address {
  flex: 1;
  min-width: 0;
  font-size: 10.5px;
  line-height: 1.4;
  word-break: break-all;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.receive-item .q-icon {
  font-size: 19px;
  color: var(--pc-text-soft);
  flex: none;
}
</style>
