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
        <section class="pc-section-card pair-card">
          <div class="pc-title">{{ $t('receive.addresses.title') }}</div>
          <p class="pc-subtitle">{{ $t('receive.addresses.description') }}</p>

          <div class="pc-segmented address-format-toggle" role="tablist" :aria-label="$t('receive.addresses.format_group_aria')">
            <button
              type="button"
              role="tab"
              :aria-selected="addressFormat === 'bch'"
              :class="{ 'is-active': addressFormat === 'bch' }"
              @click="addressFormat = 'bch'"
            >
              <img src="/images/bch-logo.png" alt="" class="address-format-logo" />
              {{ $t('receive.addresses.format_bch') }}
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="addressFormat === 'token'"
              :class="{ 'is-active': addressFormat === 'token' }"
              @click="addressFormat = 'token'"
            >
              <img src="/images/ct-logo.png" alt="" class="address-format-logo" />
              {{ $t('receive.addresses.format_token') }}
            </button>
          </div>

          <div class="receive-qr-nav">
            <button
              type="button"
              class="receive-qr-nav__btn"
              :disabled="isFirstAddress"
              :aria-label="$t('receive.addresses.previous_address_aria')"
              @click="stepAddress(-1)"
            >
              <q-icon name="chevron_left" />
            </button>
            <div class="pc-qr-frame receive-qr-frame">
              <BitjsonQrCode
                :contents="selectedDisplayAddress"
                :icon-src="selectedQrIcon"
                :size="210"
                :label="$t('receive.addresses.qr_label')"
              />
            </div>
            <button
              type="button"
              class="receive-qr-nav__btn"
              :aria-label="$t('receive.addresses.next_address_aria')"
              @click="stepAddress(1)"
            >
              <q-icon name="chevron_right" />
            </button>
          </div>

          <div class="receive-address">
            <span class="pc-section-label">{{ $t('receive.addresses.selected_label', { path: selectedAddress.path }) }}</span>
            <span class="mono break-all">{{ selectedDisplayAddress }}</span>
          </div>

          <button
            type="button"
            class="pc-btn pc-btn--brand pc-btn--block"
            @click="copy(selectedDisplayAddress, addressFormat === 'bch' ? $t('receive.addresses.copied_bch') : $t('receive.addresses.copied_token'))"
          >
            <q-icon name="content_copy" />
            {{ $t('receive.addresses.copy_button') }}
          </button>

          <div class="pc-divider" />

          <div class="receive-list-head">
            <div>
              <div class="pc-section-label">{{ $t('receive.addresses.list_title') }}</div>
              <div class="receive-list-range">{{ pageRangeLabel }}</div>
            </div>
            <div class="receive-pager" role="group" :aria-label="$t('receive.pagination.group_aria')">
              <button
                type="button"
                class="receive-pager__btn"
                :disabled="page === 0"
                :aria-label="$t('receive.pagination.previous_aria')"
                @click="changePage(page - 1)"
              >
                <q-icon name="chevron_left" />
              </button>
              <span class="receive-pager__page">{{ $t('receive.pagination.page_indicator', { page: page + 1 }) }}</span>
              <button
                type="button"
                class="receive-pager__btn"
                :aria-label="$t('receive.pagination.next_aria')"
                @click="changePage(page + 1)"
              >
                <q-icon name="chevron_right" />
              </button>
            </div>
          </div>

          <div class="receive-list">
            <button
              v-for="(item, index) in receiveAddresses"
              :key="item.path"
              type="button"
              class="receive-item"
              :class="{ 'is-selected': selectedIndex === index }"
              @click="selectedIndex = index"
            >
              <span class="receive-item__index">{{ pageStart + index }}</span>
              <span class="receive-item__address mono">{{ formatAddress(item.address) }}</span>
              <q-icon :name="selectedIndex === index ? 'qr_code_2' : 'chevron_right'" />
            </button>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import BitjsonQrCode from 'src/components/BitjsonQrCode.vue'
import QrCanvas from 'src/components/QrCanvas.vue'
import { copyText } from 'src/core/clipboard'
import { deriveReceiveAddresses, toTokenAwareAddress } from 'src/core/wallet'
import { useWalletStore } from 'src/stores/wallet'

type ReceiveTab = 'pair' | 'xpub' | 'receive'
type AddressFormat = 'bch' | 'token'

const PAGE_SIZE = 10

const BCH_LOGO = '/images/bch-logo.png'
const TOKEN_LOGO = '/images/ct-logo.png'

const route = useRoute()
const $q = useQuasar()
const store = useWalletStore()
const { t } = useI18n()
const wallet = computed(() => store.activeWallet)

function tabFromQuery(value: unknown): ReceiveTab {
  return value === 'xpub' || value === 'receive' || value === 'pair' ? value : 'pair'
}

const tab = ref<ReceiveTab>(tabFromQuery(route.query.tab))
const addressFormat = ref<AddressFormat>('bch')
const page = ref(0)
const selectedIndex = ref(0)

watch(
  () => route.query.tab,
  (value) => {
    tab.value = tabFromQuery(value)
  }
)

const pageStart = computed(() => page.value * PAGE_SIZE)
const receiveAddresses = computed(() =>
  wallet.value ? deriveReceiveAddresses(wallet.value.xpub, 0, PAGE_SIZE, pageStart.value) : []
)
const selectedAddress = computed(
  () =>
    receiveAddresses.value[selectedIndex.value] ?? {
      path: `0/${pageStart.value}`,
      address: wallet.value?.firstAddress ?? ''
    }
)
const selectedDisplayAddress = computed(() => formatAddress(selectedAddress.value.address))
const selectedQrIcon = computed(() => (addressFormat.value === 'token' ? TOKEN_LOGO : BCH_LOGO))
const isFirstAddress = computed(() => page.value === 0 && selectedIndex.value === 0)

function formatAddress(address: string): string {
  if (!address) return ''
  return addressFormat.value === 'token' ? toTokenAwareAddress(address) : address
}

function stepAddress(direction: -1 | 1): void {
  const count = receiveAddresses.value.length
  if (direction === 1) {
    if (selectedIndex.value < count - 1) {
      selectedIndex.value += 1
    } else {
      page.value += 1
      selectedIndex.value = 0
    }
    return
  }
  if (selectedIndex.value > 0) {
    selectedIndex.value -= 1
  } else if (page.value > 0) {
    page.value -= 1
    selectedIndex.value = Math.max(receiveAddresses.value.length - 1, 0)
  }
}
const pageRangeLabel = computed(() => {
  const start = pageStart.value
  const end = start + Math.max(receiveAddresses.value.length - 1, 0)
  return t('receive.addresses.page_range', { start, end })
})

function changePage(nextPage: number): void {
  if (nextPage < 0) return
  page.value = nextPage
  selectedIndex.value = 0
}

watch(
  () => wallet.value?.id,
  () => {
    page.value = 0
    selectedIndex.value = 0
    addressFormat.value = 'bch'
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

.address-format-toggle {
  width: 100%;
}

.address-format-toggle button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 42px;
  padding: 6px 8px;
  font-size: 13px;
}

.address-format-logo {
  width: 21px;
  height: 21px;
  border-radius: 50%;
  object-fit: contain;
  flex: none;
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

.receive-qr-nav {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding: 6px 0 2px;
}

.receive-qr-nav .receive-qr-frame {
  padding: 10px;
  flex: 0 1 auto;
  min-width: 0;
  max-width: calc(100% - 88px);
}

.receive-qr-nav__btn {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--pc-brand) 24%, transparent);
  background: color-mix(in srgb, var(--pc-brand) 9%, transparent);
  color: var(--pc-brand-deep);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  padding: 0;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease, opacity 0.16s ease, transform 0.12s ease;
}

.receive-qr-nav__btn:hover:not(:disabled) {
  background: var(--pc-gradient);
  border-color: transparent;
  color: #fff;
}

.receive-qr-nav__btn:active:not(:disabled) {
  transform: scale(0.93);
}

.receive-qr-nav__btn:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--pc-brand) 60%, transparent);
  outline-offset: 2px;
}

.receive-qr-nav__btn:disabled {
  opacity: 0.35;
  cursor: default;
}

.receive-qr-nav__btn .q-icon {
  font-size: 24px;
}

.body--dark .receive-qr-nav__btn {
  color: #9dd4ff;
  background: rgba(66, 165, 245, 0.14);
  border-color: rgba(66, 165, 245, 0.3);
}

.body--dark .receive-qr-nav__btn:hover:not(:disabled) {
  background: var(--pc-gradient);
  border-color: transparent;
  color: #fff;
}

@media (max-width: 360px) {
  .receive-qr-nav {
    gap: 6px;
  }

  .receive-qr-nav .receive-qr-frame {
    max-width: calc(100% - 72px);
  }

  .receive-qr-nav__btn {
    width: 30px;
    height: 30px;
  }

  .receive-qr-nav__btn .q-icon {
    font-size: 21px;
  }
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

.receive-list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 2px;
}

.receive-list-range {
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--pc-text-muted);
}

.receive-pager {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px;
  border-radius: 13px;
  background: color-mix(in srgb, var(--pc-brand) 8%, transparent);
  flex: none;
}

.receive-pager__btn {
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  color: var(--pc-text);
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease, opacity 0.16s ease;
}

.receive-pager__btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--pc-brand) 14%, transparent);
  color: var(--pc-brand-deep);
}

.body--dark .receive-pager__btn:hover:not(:disabled) {
  color: #9dd4ff;
}

.receive-pager__btn:disabled {
  opacity: 0.3;
  cursor: default;
}

.receive-pager__btn .q-icon {
  font-size: 21px;
}

.receive-pager__page {
  min-width: 46px;
  padding: 0 2px;
  text-align: center;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--pc-text-muted);
  white-space: nowrap;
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
  min-width: 24px;
  height: 24px;
  padding: 0 5px;
  border-radius: 999px;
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
