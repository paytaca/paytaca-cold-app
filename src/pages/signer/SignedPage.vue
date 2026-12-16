<template>
  <div class="pc-page signed-page">
    <div class="signed-head">
      <div class="signed-check">
        <q-icon name="check" />
      </div>
      <span class="pc-badge signed-badge"><q-icon name="verified" /> Signed locally</span>
      <h1 class="pc-title">Signed PSBT ready</h1>
      <p class="pc-subtitle">
        In Paytaca, choose to scan a signed transaction and point the camera at this animated QR. Paytaca verifies the
        signatures before broadcasting.
      </p>
    </div>

    <div class="signed-card pc-section-card">
      <AnimatedQr v-if="signedPsbt" :psbt-base64="signedPsbt" />
    </div>

    <div v-if="summary" class="signed-summary glass-card">
      <div class="signed-summary__row">
        <span class="pc-section-label">Signed inputs</span>
        <span class="mono">{{ summary.inputs.length }}</span>
      </div>
      <div class="signed-summary__row">
        <span class="pc-section-label">Recipients</span>
        <span class="mono">{{ summary.recipients.length }} · {{ formatBch(recipientTotal) }} BCH</span>
      </div>
      <div class="signed-summary__row">
        <span class="pc-section-label">Fee</span>
        <span class="mono">{{ summary.feeSatoshis === null ? '—' : `${formatBch(summary.feeSatoshis)} BCH` }}</span>
      </div>
      <div class="signed-summary__row">
        <span class="pc-section-label">Payload</span>
        <span class="mono">ur:crypto-psbt</span>
      </div>
    </div>

    <div class="pc-alert pc-alert--info signed-note">
      <q-icon name="info" />
      <span>
        Keep this screen open until Paytaca collects every fragment. The signed PSBT is held in memory only and is
        erased when you leave this screen.
      </span>
    </div>

    <div class="signed-actions">
      <button type="button" class="pc-btn pc-btn--brand pc-btn--block" @click="finish">
        <q-icon name="check" />
        Done
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import AnimatedQr from 'src/components/AnimatedQr.vue'
import { formatBch } from 'src/core/format'
import { useWalletStore } from 'src/stores/wallet'

const router = useRouter()
const store = useWalletStore()

const signedPsbt = computed(() => store.session.signedPsbtBase64)
const summary = computed(() => store.session.signedSummary)
const recipientTotal = computed(() => (summary.value ? summary.value.recipients.reduce((sum, output) => sum + output.valueSatoshis, 0n) : 0n))

function finish(): void {
  store.clearSignedPsbt()
  void router.replace('/')
}

onBeforeUnmount(() => {
  store.clearSignedPsbt()
})
</script>

<style scoped>
.signed-page {
  padding-top: 10px;
  padding-bottom: calc(28px + var(--pc-safe-bottom));
}

.signed-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  margin-bottom: 14px;
}

.signed-check {
  width: 54px;
  height: 54px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: linear-gradient(135deg, #27c46b, #159957);
  box-shadow: 0 10px 26px rgba(33, 186, 69, 0.3);
  margin-bottom: 10px;
}

.signed-check .q-icon {
  font-size: 30px;
}

.signed-badge {
  margin-bottom: 8px;
  color: #0f6b38;
  background: rgba(33, 186, 69, 0.14);
  letter-spacing: 0.06em;
}

.body--dark .signed-badge {
  color: #a7f3c3;
}

.signed-head .pc-title {
  margin: 0 0 6px;
}

.signed-head .pc-subtitle {
  margin: 0;
  max-width: 380px;
}

.signed-card {
  padding: 16px 12px;
  margin-bottom: 12px;
}

.signed-summary {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  margin-bottom: 12px;
}

.signed-summary__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  font-size: 12.5px;
}

.signed-summary__row .mono {
  text-align: right;
  word-break: break-word;
}

.signed-note {
  margin-bottom: 14px;
}

.signed-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>
