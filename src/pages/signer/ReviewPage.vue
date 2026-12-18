<template>
  <div v-if="summary" class="pc-page review-page">
    <section class="review-hero">
      <div class="review-hero__eyebrow">You are signing</div>
      <div class="review-hero__amount">
        {{ formatBch(recipientTotal) }} <span>BCH</span>
      </div>
      <div class="review-hero__meta">
        {{ summary.recipients.length }} recipient{{ summary.recipients.length === 1 ? '' : 's' }}
        <template v-if="summary.changeOutputs.length"> · {{ summary.changeOutputs.length }} change</template>
        · {{ summary.inputs.length }} input{{ summary.inputs.length === 1 ? '' : 's' }}
      </div>
      <div class="review-hero__tags">
        <span class="review-pill"><q-icon name="lan" /> Bitcoin Cash</span>
        <!-- <span v-if="purposeLabel" class="review-pill"><q-icon name="receipt_long" /> {{ purposeLabel }}</span> -->
      </div>
    </section>

    <div v-if="summary.blockers.length" class="pc-alert pc-alert--error review-alert" role="alert">
      <q-icon name="block" />
      <div class="pc-grow">
        <strong>This transaction cannot be signed.</strong>
        <ul class="review-alert__list">
          <li v-for="blocker in summary.blockers" :key="blocker">{{ blocker }}</li>
        </ul>
      </div>
    </div>

    <div v-for="warning in summary.warnings" :key="warning" class="pc-alert pc-alert--warn review-alert" role="status">
      <q-icon name="warning_amber" />
      <span>{{ warning }}</span>
    </div>

    <section class="pc-section-card purpose-card">
      <span class="pc-section-label">Purpose</span>
      <span class="purpose-value">{{ purposeLabel || 'Not Specified' }}</span>
    </section>

    <section class="review-section">
      <div class="review-section__head">
        <span class="pc-section-label">Recipients</span>
        <span class="review-count">{{ summary.recipients.length }}</span>
      </div>

      <div v-if="!summary.recipients.length" class="pc-section-card review-empty">
        No recipient outputs. Every output returns to this wallet.
      </div>

      <article v-for="output in summary.recipients" :key="output.index" class="pc-section-card output-card">
        <div class="output-card__top">
          <div class="pc-grow">
            <span class="pc-section-label">Output #{{ output.index + 1 }}</span>
            <div v-if="output.unverifiedChange" class="unverified-change">
              <span class="pc-badge pc-badge--warn">
                <q-icon name="warning_amber" />
                Change
              </span>
              <div class="unverified-change__subtext">Unverified, Inferred from PSBT derivation metadata only</div>
              <div v-if="output.purpose" class="output-path mono">Tag: {{ output.purpose }}</div>
              <div v-if="output.derivationPaths.length" class="output-path mono">{{ output.derivationPaths[0] }}</div>
            </div>
            <template v-if="output.address">
              <div class="output-address">
                <span class="output-address__prefix">{{ splitAddress(output.address).prefix }}</span>
                <span class="mono break-all">{{ splitAddress(output.address).payload }}</span>
              </div>
            </template>
            <div v-else class="output-nonstandard">
              <q-icon name="warning_amber" />
              {{ output.scriptLabel }}
            </div>
          </div>
        </div>

        <div class="output-card__amount">
          <template v-if="output.token">
            <span class="pc-badge pc-badge--token"><q-icon name="token" /> CashToken</span>
            <span class="output-amount mono">{{ formatTokenAmount(output.token.amount) }}</span>
          </template>
          <template v-else>
            <span class="output-amount mono">{{ formatBch(output.valueSatoshis, { minFractionDigits: 2 }) }} <small>BCH</small></span>
            <span class="output-sats mono">{{ formatSats(output.valueSatoshis) }}</span>
          </template>
        </div>
        <div v-if="output.token" class="output-sats mono">{{ formatBch(output.valueSatoshis) }} BCH carried · {{ formatSats(output.valueSatoshis) }}</div>

        <div v-if="output.token" class="token-box">
          <div class="token-row">
            <span class="pc-section-label">Category</span>
            <span class="mono break-all token-value">{{ output.token.category }}</span>
          </div>
          <div class="token-row">
            <span class="pc-section-label">Fungible amount</span>
            <span class="mono token-value">{{ formatTokenAmount(output.token.amount) }} base units</span>
          </div>
          <template v-if="output.token.nft">
            <div class="token-row">
              <span class="pc-section-label">NFT capability</span>
              <span class="mono token-value">{{ output.token.nft.capability }}</span>
            </div>
            <div class="token-row">
              <span class="pc-section-label">NFT commitment</span>
              <span class="mono break-all token-value">{{ output.token.nft.commitment || 'empty' }}</span>
            </div>
          </template>
        </div>
      </article>
    </section>

    <section v-if="summary.changeOutputs.length" class="review-section">
      <div class="review-section__head">
        <span class="pc-section-label">Change</span>
        <span class="review-count">{{ summary.changeOutputs.length }}</span>
      </div>

      <article v-for="output in summary.changeOutputs" :key="output.index" class="pc-section-card output-card output-card--change">
        <div class="output-card__top">
          <div class="pc-grow">
            <span class="pc-badge pc-badge--change"><q-icon name="undo" /> Change · returns to this wallet</span>
            <template v-if="output.address">
              <div class="output-address">
                <span class="output-address__prefix">{{ splitAddress(output.address).prefix }}</span>
                <span class="mono break-all">{{ splitAddress(output.address).payload }}</span>
              </div>
            </template>
            <div v-else class="output-nonstandard">{{ output.scriptLabel }}</div>
            <div v-if="output.derivationPaths.length" class="output-path mono">{{ output.derivationPaths[0] }}</div>
          </div>
        </div>

        <div class="output-card__amount">
          <span class="output-amount mono">{{ formatBch(output.valueSatoshis, { minFractionDigits: 2 }) }} <small>BCH</small></span>
          <span class="output-sats mono">{{ formatSats(output.valueSatoshis) }}</span>
        </div>
        <div v-if="output.token" class="token-box">
          <div class="token-row">
            <span class="pc-section-label">Token category</span>
            <span class="mono break-all token-value">{{ output.token.category }}</span>
          </div>
          <div class="token-row">
            <span class="pc-section-label">Fungible amount</span>
            <span class="mono token-value">{{ formatTokenAmount(output.token.amount) }} base units</span>
          </div>
          <template v-if="output.token.nft">
            <div class="token-row">
              <span class="pc-section-label">NFT</span>
              <span class="mono break-all token-value">{{ output.token.nft.capability }} · {{ output.token.nft.commitment || 'empty' }}</span>
            </div>
          </template>
        </div>
      </article>
    </section>

    <section v-if="metadataEntries.length" class="pc-section-card metadata-card">
      <span class="pc-section-label">Metadata</span>
      <div v-for="item in metadataEntries" :key="item.key" class="metadata-row">
        <span class="pc-section-label">{{ item.label }}</span>
        <span class="mono metadata-value break-all">{{ item.value }}</span>
      </div>
    </section>

    <section class="pc-section-card fee-card">
      <div class="fee-row">
        <span class="pc-section-label">Network fee</span>
        <div class="fee-value">
          <span class="mono">{{ summary.feeSatoshis === null ? 'Unavailable' : `${formatBch(summary.feeSatoshis)} BCH` }}</span>
          <small v-if="summary.feeSatoshis !== null" class="mono">{{ formatSats(summary.feeSatoshis) }}</small>
        </div>
      </div>
      <div class="pc-divider" />
      <div class="fee-grid">
        <div>
          <span class="pc-section-label">Inputs total</span>
          <span class="mono">{{ summary.totalInputSatoshis === null ? '—' : `${formatBch(summary.totalInputSatoshis)} BCH` }}</span>
        </div>
        <div>
          <span class="pc-section-label">Outputs total</span>
          <span class="mono">{{ formatBch(summary.totalOutputSatoshis) }} BCH</span>
        </div>
      </div>

      <details class="review-details">
        <summary>Inputs ({{ summary.inputs.length }})</summary>
        <div v-for="input in summary.inputs" :key="input.index" class="input-row">
          <div class="pc-grow">
            <span class="mono input-row__outpoint">{{ shortenMiddle(input.txid, 10, 8) }}:{{ input.vout }}</span>
            <span v-if="input.multisig" class="pc-badge input-row__badge">{{ input.multisig.m }}-of-{{ input.multisig.n }} multisig</span>
            <span v-if="input.signingPath" class="mono input-row__path">{{ input.signingPath }}</span>
            <span v-if="input.reason" class="input-row__reason">{{ input.reason }}</span>
          </div>
          <span class="mono input-row__amount">{{ input.valueSatoshis === null ? '—' : `${formatBch(input.valueSatoshis)} BCH` }}</span>
        </div>
      </details>
    </section>

    <section class="signer-note">
      <q-icon name="verified_user" />
      <span v-if="selectedWallets.length">
        Signing with <strong>{{ selectedSignersLabel }}</strong>
        <template v-if="selectedWallets.length === 1"> · fingerprint <span class="mono">{{ selectedWallets[0]?.fingerprint }}</span></template>
      </span>
      <span v-else>Choose which wallets on this device should sign this transaction.</span>
      <button
        v-if="matchedWallets.length > 1"
        type="button"
        class="signer-note__change"
        @click="openSignerDialog"
      >
        {{ selectedWallets.length ? 'Change' : 'Choose wallets' }}
      </button>
    </section>

    <div class="review-spacer" />

    <div class="review-sign-bar">
      <div class="review-sign-bar__inner">
        <SlideToSign :disabled="!canSubmitSignature" :label="signButtonLabel" @confirm="onSign" />
        <span class="review-sign-hint">Your signature is created locally. Nothing is broadcast from this device.</span>
      </div>
    </div>

    <q-dialog v-model="signerDialogOpen" transition-show="scale" transition-hide="scale">
      <q-card class="pc-dialog signer-dialog">
        <q-card-section>
          <div class="signer-dialog__head">
            <div class="signer-dialog__title">
              {{ matchedWallets.length }} wallets on this device can sign this transaction
            </div>
            <q-checkbox
              v-model="allSelected"
              :indeterminate="someSelected"
              label="Select All Options"
              dense
              class="signer-dialog__all"
            />
          </div>
          <div class="signer-dialog__list">
            <div v-for="matched in matchedWallets" :key="matched.id" class="signer-dialog__option">
              <q-checkbox
                v-model="dialogSelection"
                :val="matched.id"
                :label="`Sign as ${matched.name}`"
                dense
              />
              <span class="signer-dialog__fingerprint mono">{{ matched.fingerprint }}</span>
            </div>
          </div>
        </q-card-section>
        <q-card-actions align="right" class="signer-dialog__actions">
          <button type="button" class="pc-btn pc-btn--ghost pc-btn--sm" @click="signerDialogOpen = false">
            Cancel
          </button>
          <button
            type="button"
            class="pc-btn pc-btn--brand pc-btn--sm"
            :disabled="dialogSelection.length === 0"
            @click="confirmSignerSelection"
          >
            Confirm
          </button>
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import SlideToSign from 'src/components/SlideToSign.vue'
import { chunkAddress, formatBch, formatSats, formatTokenAmount, shortenMiddle } from 'src/core/format'
import type { WalletMetadata } from 'src/core/wallet'
import { useWalletStore } from 'src/stores/wallet'

const router = useRouter()
const $q = useQuasar()
const store = useWalletStore()

const summary = computed(() => store.session.pendingSummary)
const processing = ref(false)
const signerDialogOpen = ref(false)
const dialogSelection = ref<string[]>([])

const matchedWallets = computed<WalletMetadata[]>(() => {
  const current = summary.value
  if (!current) return []
  const matched: WalletMetadata[] = []
  for (const id of current.signingWalletIds) {
    const found = store.wallets.find((wallet) => wallet.id === id)
    if (found) matched.push(found)
  }
  return matched
})

const selectedWallets = computed(() => {
  const selected = store.session.selectedSigningWalletIds
  return matchedWallets.value.filter((wallet) => selected.includes(wallet.id))
})

const selectedSignersLabel = computed(() => selectedWallets.value.map((wallet) => wallet.name).join(', '))

const allSelected = computed({
  get: () => matchedWallets.value.length > 0 && dialogSelection.value.length === matchedWallets.value.length,
  set: (value: boolean) => {
    dialogSelection.value = value ? matchedWallets.value.map((wallet) => wallet.id) : []
  }
})
const someSelected = computed(
  () => dialogSelection.value.length > 0 && dialogSelection.value.length < matchedWallets.value.length
)

const canSubmitSignature = computed(
  () => Boolean(summary.value?.canSign) && !processing.value && selectedWallets.value.length > 0
)

const signButtonLabel = computed(() => {
  if (!summary.value?.canSign) return 'Cannot sign this transaction'
  if (selectedWallets.value.length === 0) return 'Choose wallets to sign'
  return 'Slide to sign'
})

function openSignerDialog(): void {
  const current = new Set(store.session.selectedSigningWalletIds)
  dialogSelection.value = current.size
    ? matchedWallets.value.filter((wallet) => current.has(wallet.id)).map((wallet) => wallet.id)
    : matchedWallets.value.map((wallet) => wallet.id)
  signerDialogOpen.value = true
}

function confirmSignerSelection(): void {
  if (dialogSelection.value.length === 0) return
  store.setSelectedSigningWalletIds(dialogSelection.value)
  signerDialogOpen.value = false
}

onMounted(() => {
  if (matchedWallets.value.length > 1) openSignerDialog()
})

const recipientTotal = computed(() => (summary.value ? summary.value.recipients.reduce((sum, output) => sum + output.valueSatoshis, 0n) : 0n))

const purposeLabel = computed(() => {
  const purpose = summary.value?.purpose
  if (!purpose) return ''
  const labels: Record<string, string> = {
    'send-bch': 'Send BCH',
    'send-fungible-assets': 'Send CashTokens',
    'send-non-fungible-assets': 'Send NFT'
    // 'nft genesis': 'NFT genesis'
  }
  return labels[purpose.toLowerCase()] ?? purpose
})

const metadataLabels: Record<string, string> = {
  origin: 'Origin',
  creator: 'Creator',
  network: 'Network',
  walletHash: 'Wallet Hash'
}

const metadataEntries = computed(() => {
  const metadata = summary.value?.metadata ?? {}
  return Object.entries(metadata).map(([key, value]) => {
    const fallback = key.replace(/([a-z])([A-Z])/g, '$1 $2')
    return {
      key,
      label: metadataLabels[key] ?? `${fallback.charAt(0).toUpperCase()}${fallback.slice(1)}`,
      value
    }
  })
})

function splitAddress(address: string): { prefix: string; payload: string } {
  const split = chunkAddress(address)
  return { prefix: split.prefix ? `${split.prefix}:` : '', payload: split.payload }
}

async function onSign(): Promise<void> {
  if (processing.value) return
  const selectedIds = selectedWallets.value.map((wallet) => wallet.id)
  if (selectedIds.length === 0) {
    $q.notify({ type: 'negative', message: 'Select at least one wallet to sign with' })
    return
  }
  processing.value = true
  try {
    store.signPendingPsbt(selectedIds)
    await router.replace('/signed')
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : 'Signing failed' })
    processing.value = false
  }
}
</script>

<style scoped>
.review-page {
  padding-top: 12px;
  padding-bottom: calc(126px + var(--pc-safe-bottom));
}

.review-hero {
  position: relative;
  overflow: hidden;
  padding: 20px;
  border-radius: 22px;
  color: #fff;
  background: var(--pc-gradient);
  border: 1px solid rgba(255, 255, 255, 0.22);
  box-shadow: 0 16px 38px rgba(31, 76, 160, 0.28);
  margin-bottom: 14px;
}

.review-hero::after {
  content: '';
  position: absolute;
  width: 200px;
  height: 200px;
  right: -70px;
  top: -90px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 255, 255, 0.24), transparent 68%);
  pointer-events: none;
}

.review-hero__eyebrow {
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.74);
}

.review-hero__amount {
  margin-top: 8px;
  font-size: 32px;
  line-height: 1.15;
  font-weight: 500;
  letter-spacing: -0.02em;
}

.review-hero__amount span {
  font-size: 15px;
  font-weight: 400;
  opacity: 0.82;
  margin-left: 3px;
}

.review-hero__meta {
  margin-top: 5px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.8);
}

.review-hero__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 14px;
}

.review-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.22);
  font-size: 11px;
  font-weight: 400;
}

.review-pill .q-icon {
  font-size: 14px;
}

.review-alert {
  margin-bottom: 12px;
}

.review-alert__list {
  margin: 5px 0 0;
  padding-left: 18px;
}

.review-alert__list li {
  margin-bottom: 3px;
}

.review-section {
  margin-bottom: 16px;
}

.review-section__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 4px 8px;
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

.review-empty {
  padding: 16px;
  font-size: 13px;
  color: var(--pc-text-muted);
}

.output-card {
  padding: 16px;
  margin-bottom: 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.output-card--change {
  border-color: color-mix(in srgb, #21ba45 28%, var(--pc-card-border));
}

.output-card__top {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.output-address {
  margin-top: 5px;
  font-size: 12px;
  line-height: 1.5;
  word-break: break-all;
}

.output-address__prefix {
  display: inline-block;
  margin-right: 3px;
  padding: 1px 5px;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--pc-brand-deep);
  background: color-mix(in srgb, var(--pc-brand) 12%, transparent);
  vertical-align: 1px;
}

.body--dark .output-address__prefix {
  color: #a8dcff;
}

.output-nonstandard {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  font-size: 12.5px;
  color: var(--pc-warning);
}

.output-card__amount {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
}

.output-amount {
  font-size: 21px;
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: -0.01em;
}

.output-amount small {
  font-size: 12px;
  font-weight: 400;
  opacity: 0.62;
  letter-spacing: 0.02em;
}

.output-sats {
  font-size: 11.5px;
  color: var(--pc-text-muted);
}

.output-path {
  margin-top: 6px;
  font-size: 10.5px;
  color: var(--pc-text-muted);
}

.unverified-change {
  margin-top: 6px;
}

.unverified-change__subtext {
  margin-top: 4px;
  font-size: 11px;
  line-height: 1.35;
  color: var(--pc-text-muted);
}

.purpose-card {
  padding: 14px 16px;
  margin-bottom: 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.purpose-value {
  font-size: 14px;
  font-weight: 500;
}

.metadata-card {
  padding: 14px 16px;
  margin-bottom: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.metadata-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.metadata-value {
  font-size: 12px;
  line-height: 1.45;
  color: var(--pc-text);
}

.token-box {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 11px 12px;
  border-radius: 12px;
  background: rgba(156, 39, 176, 0.07);
  border: 1px solid rgba(156, 39, 176, 0.16);
}

.token-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.token-value {
  font-size: 11.5px;
  line-height: 1.45;
  color: var(--pc-text);
}

.fee-card {
  padding: 16px;
}

.fee-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.fee-value {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-size: 17px;
  font-weight: 500;
}

.fee-value small {
  font-size: 11px;
  font-weight: 400;
  color: var(--pc-text-muted);
}

.fee-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.fee-grid > div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12.5px;
}

.review-details {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--pc-divider);
  font-size: 12px;
}

.review-details summary {
  cursor: pointer;
  color: var(--pc-text-muted);
  user-select: none;
}

.input-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 0 0;
}

.input-row .pc-grow {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.input-row__outpoint {
  font-size: 11.5px;
}

.input-row__path {
  font-size: 10px;
  color: var(--pc-text-muted);
  word-break: break-all;
}

.input-row__reason {
  font-size: 11px;
  color: var(--pc-negative);
}

.input-row__amount {
  font-size: 11.5px;
  white-space: nowrap;
}

.signer-note {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--pc-text-muted);
  text-align: center;
}

.signer-note .q-icon {
  font-size: 16px;
  flex: none;
}

.signer-note strong {
  color: var(--pc-text);
  font-weight: 500;
}

.signer-note__change {
  border: 0;
  padding: 0;
  background: none;
  font: inherit;
  font-weight: 500;
  color: var(--pc-brand-deep);
  text-decoration: underline;
  cursor: pointer;
}

.body--dark .signer-note__change {
  color: #9dd4ff;
}

.input-row__badge {
  margin-left: 6px;
  font-size: 10px;
}

.signer-dialog {
  width: min(440px, calc(100vw - 32px));
  max-width: 440px;
}

.signer-dialog__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.signer-dialog__title {
  font-size: 15px;
  font-weight: 500;
  line-height: 1.35;
}

.signer-dialog__all {
  flex: none;
  font-size: 12px;
  color: var(--pc-text-muted);
}

.signer-dialog__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 16px;
}

.signer-dialog__option {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--pc-card-border);
  background: var(--pc-surface);
}

.signer-dialog__fingerprint {
  margin-left: 30px;
  font-size: 10.5px;
  color: var(--pc-text-muted);
  word-break: break-all;
}

.signer-dialog__actions {
  padding: 0 20px 18px;
  gap: 8px;
}

.review-spacer {
  height: 6px;
}

.review-sign-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 50;
  padding: 10px 18px calc(12px + var(--pc-safe-bottom));
  background: var(--pc-header-bg);
  border-top: 1px solid var(--pc-divider);
  backdrop-filter: blur(18px) saturate(150%);
  -webkit-backdrop-filter: blur(18px) saturate(150%);
}

.review-sign-bar__inner {
  max-width: 484px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.review-sign-hint {
  text-align: center;
  font-size: 10.5px;
  color: var(--pc-text-muted);
}
</style>
