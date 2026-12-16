<template>
  <div class="pc-onboarding-bg">
    <div class="onb-wrap lock-wrap">
      <div class="lock-hero">
        <div class="onb-logo lock-logo">
          <img src="/images/paytaca-cold-logo.png" alt="" />
        </div>
        <h1 class="onb-title">Welcome back</h1>
        <p class="onb-copy">Enter your PIN to unlock your airgapped cold signer.</p>
      </div>

      <div class="lock-pad">
        <PinPad v-model="pin" :disabled="submitting || lockSeconds > 0" :error-signal="errorSignal" @complete="onComplete" />
        <p v-if="error" class="lock-error" role="alert">{{ error }}</p>
        <p v-else-if="lockSeconds > 0" class="lock-error" role="alert">Too many attempts. Try again in {{ lockSeconds }}s.</p>
      </div>

      <div class="lock-actions">
        <button v-if="store.biometricEnabled" type="button" class="pc-btn pc-btn--on-gradient pc-btn--block" :disabled="submitting" @click="useBiometrics">
          <q-icon name="fingerprint" />
          Unlock with {{ store.biometricLabel }}
        </button>
        <button type="button" class="lock-forgot" @click="confirmReset">Forgot PIN? Reset this device</button>
      </div>

      <p class="lock-note">
        Resetting erases every wallet on this device. A wallet can only be restored with its recovery phrase or private key.
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import PinPad from 'src/components/PinPad.vue'
import { useWalletStore } from 'src/stores/wallet'

const router = useRouter()
const $q = useQuasar()
const store = useWalletStore()

const pin = ref('')
const error = ref('')
const errorSignal = ref(0)
const submitting = ref(false)
const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | null = null

const lockSeconds = computed(() => Math.max(0, Math.ceil((store.pinLockUntil - now.value) / 1000)))

function resetPad(): void {
  pin.value = ''
  errorSignal.value++
}

async function onComplete(value: string): Promise<void> {
  if (submitting.value) return
  if (lockSeconds.value > 0) {
    resetPad()
    return
  }
  submitting.value = true
  error.value = ''
  try {
    await store.unlockWithPin(value)
    await router.replace('/')
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Unable to unlock'
    resetPad()
  } finally {
    submitting.value = false
  }
}

async function useBiometrics(): Promise<void> {
  if (submitting.value) return
  submitting.value = true
  error.value = ''
  try {
    await store.unlockWithBiometrics()
    await router.replace('/')
  } catch (e) {
    const message = e instanceof Error ? e.message : ''
    error.value = /cancel|use pin/i.test(message) ? 'Use your PIN to unlock.' : message || `Unable to use ${store.biometricLabel}`
    resetPad()
  } finally {
    submitting.value = false
  }
}

function confirmReset(): void {
  $q.dialog({
    title: 'Reset Paytaca Cold?',
    message: 'This permanently erases every wallet, seed and setting stored on this device. Make sure you have your recovery phrase before continuing.',
    cancel: { label: 'Cancel', flat: true, color: 'primary' },
    ok: { label: 'Erase everything', flat: true, color: 'negative' },
    persistent: true
  }).onOk(async () => {
    await store.wipeAll()
    await router.replace('/onboarding')
  })
}

onMounted(() => {
  if (!store.hasVault) {
    void router.replace('/onboarding')
    return
  }
  clock = setInterval(() => {
    now.value = Date.now()
  }, 500)
})

onBeforeUnmount(() => {
  if (clock) clearInterval(clock)
})
</script>

<style scoped>
.lock-wrap {
  color: #fff;
  align-items: center;
  text-align: center;
}

.lock-hero {
  padding-top: 8vh;
}

.lock-logo {
  width: 78px;
  height: 78px;
  padding: 9px;
  border-radius: 23px;
}

.lock-hero .onb-title {
  margin-top: 18px;
}

.lock-hero .onb-copy {
  max-width: 300px;
  margin-left: auto;
  margin-right: auto;
}

.lock-pad {
  width: 100%;
  margin-top: 26px;
}

.lock-error {
  margin: 12px auto 0;
  max-width: 320px;
  padding: 8px 12px;
  border-radius: 10px;
  background: rgba(110, 10, 20, 0.45);
  border: 1px solid rgba(255, 190, 190, 0.45);
  font-size: 12px;
  line-height: 1.4;
}

.lock-actions {
  width: 100%;
  max-width: 320px;
  margin-top: 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lock-forgot {
  border: 0;
  background: transparent;
  color: rgba(255, 255, 255, 0.72);
  font-family: inherit;
  font-size: 12px;
  padding: 10px;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.lock-note {
  margin: 4px auto 0;
  max-width: 330px;
  font-size: 11px;
  line-height: 1.55;
  color: rgba(255, 255, 255, 0.58);
}
</style>
