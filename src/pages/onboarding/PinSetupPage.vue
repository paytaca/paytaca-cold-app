<template>
  <div class="pc-onboarding-bg">
    <div class="onb-wrap onb-pin">
      <div class="onb-topbar">
        <button type="button" class="onb-back" aria-label="Go back" @click="goBack">
          <q-icon name="arrow_back" />
        </button>
      </div>

      <div class="pin-hero">
        <div class="onb-logo pin-logo">
          <img src="/images/paytaca-cold-logo.png" alt="" />
        </div>
        <h1 class="onb-title">{{ stage === 'new' ? 'Set your PIN' : 'Confirm your PIN' }}</h1>
        <p class="onb-copy">
          {{
            stage === 'new'
              ? 'Choose a 6-digit PIN to encrypt the wallet vault on this device.'
              : 'Enter the same 6-digit PIN once more to confirm it.'
          }}
        </p>
      </div>

      <div class="pin-pad-wrap">
        <PinPad v-model="pin" :disabled="saving" :error-signal="errorSignal" @complete="onComplete" />
        <p v-if="error" class="pin-error" role="alert">{{ error }}</p>
      </div>

      <div v-if="stage === 'new' && store.biometricAvailable" class="pin-bio">
        <button type="button" class="pin-bio__toggle" role="switch" :aria-checked="enableBiometrics" @click="enableBiometrics = !enableBiometrics">
          <span class="pin-bio__icon"><q-icon name="fingerprint" /></span>
          <span class="pc-grow">
            <strong>Enable {{ store.biometricLabel }}</strong>
            <span>Unlock this cold wallet without typing your PIN</span>
          </span>
          <span class="pin-switch" :class="{ 'is-on': enableBiometrics }"><span /></span>
        </button>
      </div>

      <p class="pin-note">
        <q-icon name="info" />
        Your PIN cannot be recovered. If you forget it, the wallet can only be restored from its recovery phrase or key.
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import PinPad from 'src/components/PinPad.vue'
import { useWalletStore } from 'src/stores/wallet'

const router = useRouter()
const $q = useQuasar()
const store = useWalletStore()

const stage = ref<'new' | 'confirm'>('new')
const pin = ref('')
const firstPin = ref('')
const error = ref('')
const errorSignal = ref(0)
const saving = ref(false)
const enableBiometrics = ref(store.biometricAvailable)

onMounted(() => {
  if (!store.session.pendingSetup) void router.replace('/onboarding')
})

async function onComplete(value: string): Promise<void> {
  if (saving.value) return
  error.value = ''
  if (stage.value === 'new') {
    firstPin.value = value
    pin.value = ''
    stage.value = 'confirm'
    return
  }

  if (value !== firstPin.value) {
    error.value = 'PINs did not match. Choose a new PIN.'
    errorSignal.value++
    pin.value = ''
    firstPin.value = ''
    stage.value = 'new'
    return
  }

  const pending = store.session.pendingSetup
  if (!pending) {
    error.value = 'Wallet setup was interrupted. Start again.'
    return
  }

  saving.value = true
  try {
    await store.setupVault(pending, value, enableBiometrics.value)
    $q.notify({ type: 'positive', message: 'Cold wallet is ready' })
    await router.replace('/')
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Unable to create the wallet vault'
    errorSignal.value++
    pin.value = ''
    firstPin.value = ''
    stage.value = 'new'
  } finally {
    saving.value = false
  }
}

function goBack(): void {
  if (stage.value === 'confirm') {
    stage.value = 'new'
    pin.value = ''
    firstPin.value = ''
    error.value = ''
    return
  }
  void router.back()
}
</script>

<style scoped>
.onb-pin {
  color: #fff;
}

.pin-hero {
  text-align: center;
  padding-top: 4px;
}

.pin-logo {
  width: 72px;
  height: 72px;
  padding: 8px;
  border-radius: 22px;
}

.pin-hero .onb-title {
  margin-top: 16px;
}

.pin-hero .onb-copy {
  max-width: 330px;
  margin-left: auto;
  margin-right: auto;
}

.pin-pad-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  margin-top: 26px;
}

.pin-error {
  margin: 0;
  padding: 7px 12px;
  border-radius: 10px;
  background: rgba(110, 10, 20, 0.45);
  border: 1px solid rgba(255, 190, 190, 0.45);
  color: #fff;
  font-size: 12px;
  text-align: center;
}

.pin-bio {
  margin-top: 18px;
}

.pin-bio__toggle {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 12px 14px;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.pin-bio__icon {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.18);
  flex: none;
}

.pin-bio__toggle strong {
  display: block;
  font-size: 13px;
  font-weight: 500;
}

.pin-bio__toggle .pc-grow > span {
  display: block;
  margin-top: 2px;
  font-size: 11px;
  opacity: 0.7;
}

.pin-switch {
  width: 42px;
  height: 24px;
  padding: 3px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.25);
  flex: none;
  transition: background-color 0.18s ease;
}

.pin-switch span {
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  transition: transform 0.18s ease;
}

.pin-switch.is-on {
  background: #21ba45;
}

.pin-switch.is-on span {
  transform: translateX(18px);
}

.pin-note {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 6px;
  margin: 16px auto 0;
  max-width: 360px;
  font-size: 11px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.7);
  text-align: center;
}

.pin-note .q-icon {
  font-size: 15px;
  margin-top: 1px;
  flex: none;
}
</style>
