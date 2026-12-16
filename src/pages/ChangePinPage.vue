<template>
  <div class="pc-page changepin-page">
    <section class="pc-section-card changepin-card">
      <div class="changepin-steps" aria-hidden="true">
        <span v-for="step in 3" :key="step" class="changepin-step" :class="{ 'is-active': stepIndex >= step }" />
      </div>

      <div class="changepin-icon"><q-icon :name="stageIcon" /></div>
      <h1 class="pc-title">{{ stageTitle }}</h1>
      <p class="pc-subtitle">{{ stageCopy }}</p>

      <PinPad v-model="pin" :disabled="checking" :error-signal="errorSignal" @complete="onComplete" />
      <p v-if="error" class="changepin-error" role="alert">{{ error }}</p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import PinPad from 'src/components/PinPad.vue'
import { useWalletStore } from 'src/stores/wallet'

type Stage = 'current' | 'new' | 'confirm'

const router = useRouter()
const $q = useQuasar()
const store = useWalletStore()

const stage = ref<Stage>('current')
const pin = ref('')
const currentPin = ref('')
const newPin = ref('')
const error = ref('')
const errorSignal = ref(0)
const checking = ref(false)

const stepIndex = computed(() => (stage.value === 'current' ? 1 : stage.value === 'new' ? 2 : 3))

const stageTitle = computed(() => {
  if (stage.value === 'current') return 'Enter your current PIN'
  if (stage.value === 'new') return 'Choose a new PIN'
  return 'Confirm your new PIN'
})

const stageCopy = computed(() => {
  if (stage.value === 'current') return 'Confirm the existing 6-digit PIN before changing it.'
  if (stage.value === 'new') return 'Pick a new 6-digit PIN. The vault key will be re-wrapped with it.'
  return 'Enter the new PIN once more to confirm it.'
})

const stageIcon = computed(() => {
  if (stage.value === 'current') return 'lock_open'
  if (stage.value === 'new') return 'pin'
  return 'check_circle_outline'
})

function fail(message: string): void {
  error.value = message
  pin.value = ''
  errorSignal.value++
}

function backTo(stageName: Stage): void {
  stage.value = stageName
  pin.value = ''
  error.value = ''
}

async function onComplete(value: string): Promise<void> {
  if (checking.value) return
  error.value = ''

  if (stage.value === 'current') {
    checking.value = true
    try {
      const ok = await store.verifyPin(value)
      if (!ok) {
        fail('Current PIN is incorrect')
        return
      }
      currentPin.value = value
      backTo('new')
    } finally {
      checking.value = false
    }
    return
  }

  if (stage.value === 'new') {
    newPin.value = value
    backTo('confirm')
    return
  }

  if (value !== newPin.value) {
    newPin.value = ''
    backTo('new')
    fail('PINs did not match. Choose a new PIN.')
    return
  }

  checking.value = true
  try {
    await store.changePin(currentPin.value, value)
    $q.notify({ type: 'positive', message: 'PIN changed' })
    currentPin.value = ''
    newPin.value = ''
    pin.value = ''
    await router.replace('/settings')
  } catch (e) {
    fail(e instanceof Error ? e.message : 'Unable to change PIN')
  } finally {
    checking.value = false
  }
}
</script>

<style scoped>
.changepin-page {
  padding-top: 18px;
  padding-bottom: calc(30px + var(--pc-safe-bottom));
}

.changepin-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 20px 16px 24px;
  gap: 6px;
}

.changepin-steps {
  display: flex;
  gap: 6px;
  margin-bottom: 8px;
}

.changepin-step {
  width: 26px;
  height: 4px;
  border-radius: 999px;
  background: var(--pc-divider);
  transition: background-color 0.2s ease;
}

.changepin-step.is-active {
  background: var(--pc-gradient);
}

.changepin-icon {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: var(--pc-gradient);
  box-shadow: 0 8px 22px rgba(59, 123, 246, 0.28);
  margin-bottom: 4px;
}

.changepin-icon .q-icon {
  font-size: 27px;
}

.changepin-card .pc-title {
  font-size: 20px;
}

.changepin-card .pc-subtitle {
  margin: 0 0 14px;
  max-width: 320px;
}

.changepin-error {
  margin: 8px 0 0;
  padding: 6px 12px;
  border-radius: 10px;
  background: rgba(229, 72, 77, 0.12);
  color: var(--pc-negative);
  font-size: 12px;
  line-height: 1.4;
}
</style>
