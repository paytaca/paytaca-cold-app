<template>
  <div class="pc-page receive-page">
    <template v-if="wallet">
      <div class="pc-segmented receive-tabs" role="tablist" :aria-label="$t('receive.tabs.group_aria')">
        <button type="button" role="tab" :aria-selected="tab === 'pair'" :class="{ 'is-active': tab === 'pair' }" @click="tab = 'pair'">
          {{ $t('receive.tabs.pair') }}
        </button>
        <button type="button" role="tab" :aria-selected="tab === 'xpub'" :class="{ 'is-active': tab === 'xpub' }" @click="tab = 'xpub'">
          {{ $t('receive.tabs.xpub') }}
        </button>
        <button type="button" role="tab" :aria-selected="tab === 'receive'" :class="{ 'is-active': tab === 'receive' }" @click="tab = 'receive'">
          {{ $t('receive.tabs.receive') }}
        </button>
      </div>

      <template v-if="tab === 'pair'">
        <section class="pc-section-card pair-card">
          <div class="pc-title">{{ $t('receive.pair.title') }}</div>
          <p class="pc-subtitle">{{ $t('receive.pair.description') }}</p>

          <div class="pair-qr">
            <div class="pc-qr-frame">
              <QrCanvas :value="wallet.bsms" :size="300" ecl="Q" :label="$t('receive.pair.qr_label')" />
            </div>
          </div>

          <div class="pair-meta">
            <div class="pair-meta__row">
              <span class="pc-section-label">{{ $t('receive.pair.fingerprint') }}</span>
              <span class="mono">{{ wallet.fingerprint }}</span>
            </div>
            <div class="pair-meta__row">
              <span class="pc-section-label">{{ $t('receive.pair.derivation') }}</span>
              <span class="mono">{{ wallet.derivationPath }}</span>
            </div>
            <div class="pair-meta__row">
              <span class="pc-section-label">{{ $t('receive.pair.account') }}</span>
              <span class="mono">{{ $t('receive.pair.account_value') }}</span>
            </div>
          </div>

          <div class="pair-actions">
            <button type="button" class="pc-btn pc-btn--brand pc-btn--block" @click="copy(wallet.bsms, $t('receive.pair.copied_bsms'))">
              <q-icon name="content_copy" />
              {{ $t('receive.pair.copy_bsms_button') }}
            </button>
            <button type="button" class="pc-btn pc-btn--surface pc-btn--block" @click="copy(wallet.xpub, $t('receive.pair.copied_xpub'))">
              <q-icon name="key" />
              {{ $t('receive.pair.copy_xpub_button') }}
            </button>
          </div>

          <details class="pair-details">
            <summary>{{ $t('receive.pair.view_record') }}</summary>
            <pre class="mono break-all">{{ wallet.bsms }}</pre>
          </details>
        </section>
      </template>

      <template v-else-if="tab === 'xpub'">
        <section class="pc-section-card pair-card">
          <div class="pc-title">{{ $t('receive.xpub.title') }}</div>
          <p class="pc-subtitle">{{ $t('receive.xpub.description', { path: wallet.derivationPath }) }}</p>

          <div class="pair-qr">
            <div class="pc-qr-frame">
              <QrCanvas :value="wallet.xpub" :size="280" ecl="Q" :label="$t('receive.xpub.qr_label')" />
            </div>
          </div>

          <div class="xpub-text mono break-all">{{ wallet.xpub }}</div>

          <button type="button" class="pc-btn pc-btn--brand pc-btn--block" @click="copy(wallet.xpub, $t('receive.xpub.copied'))">
            <q-icon name="content_copy" />
            {{ $t('receive.xpub.copy_button') }}
          </button>
        </section>
      </template>

      <template v-else>
        <ReceiveAddressPanel />
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import QrCanvas from 'src/components/QrCanvas.vue'
import ReceiveAddressPanel from 'src/components/ReceiveAddressPanel.vue'
import { copyText } from 'src/core/clipboard'
import { useWalletStore } from 'src/stores/wallet'

type ReceiveTab = 'pair' | 'xpub' | 'receive'

const route = useRoute()
const $q = useQuasar()
const store = useWalletStore()
const { t } = useI18n()
const wallet = computed(() => store.activeWallet)

function tabFromQuery(value: unknown): ReceiveTab {
  return value === 'xpub' || value === 'receive' || value === 'pair' ? value : 'pair'
}

const tab = ref<ReceiveTab>(tabFromQuery(route.query.tab))

watch(
  () => route.query.tab,
  (value) => {
    tab.value = tabFromQuery(value)
  }
)

async function copy(text: string, successMessage: string): Promise<void> {
  const ok = await copyText(text)
  $q.notify({
    type: ok ? 'positive' : 'negative',
    message: ok ? successMessage : t('receive.notifications.clipboard_unavailable')
  })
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

.xpub-text {
  padding: 12px 14px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--pc-brand) 7%, transparent);
  font-size: 12px;
  line-height: 1.55;
}
</style>

