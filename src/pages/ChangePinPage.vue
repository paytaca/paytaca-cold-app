<template>
  <div class="pc-page changepin-page">
    <section class="pc-section-card changepin-card">
      <div class="changepin-steps" aria-hidden="true">
        <span v-for="step in 3" :key="step" class="changepin-step" :class="{ 'is-active': stepIndex >= step }" />
      </div>

      <div class="changepin-icon"><q-icon :name="stageIcon" /></div>
      <h1 class="pc-title">{{ stageTitle }}</h1>
      <p class="pc-subtitle">{{ stageCopy }}</p>

      <div v-if="store.failedAttempts >= 7" class="changepin-warning" role="alert">
        <q-icon name="warning_amber" />
        <div>
          <p class="changepin-warning__title">{{ warningAttemptsText }}</p>
          <p class="changepin-warning__hint">{{ $t('pin.warning.restore_hint') }}</p>
        </div>
      </div>

      <PinPad
        v-model="pin"
        :disabled="checking || store.isLockedOut"
        :error-signal="errorSignal"
        @complete="onComplete"
      />
      <p v-if="store.isLockedOut" class="changepin-error" role="alert">
        {{ $t('pin.lockout.countdown', { time: lockoutTime }) }}
      </p>
      <p v-if="error" class="changepin-error" role="alert">{{ error }}</p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { useI18n } from 'vue-i18n'
import PinPad from 'src/components/PinPad.vue'
import { formatCountdown } from 'src/core/format'
import { PinAttemptError, useWalletStore } from 'src/stores/wallet'

type Stage = 'current' | 'new' | 'confirm'

const router = useRouter()
const $q = useQuasar()
const { t } = useI18n()
const store = useWalletStore()

const stage = ref<Stage>('current')
const pin = ref('')
const currentPin = ref('')
const newPin = ref('')
const error = ref('')
const errorSignal = ref(0)
const checking = ref(false)
const lockoutTime = computed(() => formatCountdown(store.lockoutRemainingMs))
const warningAttemptsText = computed(() =>
  t('pin.warning.attempts_left', { count: store.remainingAttempts }, store.remainingAttempts)
)
const currentPinIncorrectText = computed(() =>
  t('pin.errors.current_pin_incorrect', { count: store.remainingAttempts }, store.remainingAttempts)
)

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
  if (store.isLockedOut) {
    fail('')
    return
  }
  error.value = ''

  if (stage.value === 'current') {
    checking.value = true
    try {
      const ok = await store.verifyPin(value)
      if (!ok) {
        fail(currentPinIncorrectText.value)
        return
      }
      currentPin.value = value
      backTo('new')
    } catch (e) {
      if (!store.hasVault) {
        $q.notify({ type: 'negative', message: t('pin.errors.vault_wiped'), timeout: 5000 })
        await router.replace('/onboarding')
        return
      }
      if (e instanceof PinAttemptError && e.reason === 'locked_out') {
        fail('')
      } else {
        fail(e instanceof Error ? e.message : t('common.validation.generic'))
      }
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
    fail(t('common.validation.pin_mismatch'))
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
    if (!store.hasVault) {
      $q.notify({ type: 'negative', message: t('pin.errors.vault_wiped'), timeout: 5000 })
      await router.replace('/onboarding')
      return
    }
    if (e instanceof PinAttemptError && e.reason === 'locked_out') {
      fail('')
    } else if (e instanceof PinAttemptError && e.reason === 'invalid_pin') {
      fail(currentPinIncorrectText.value)
    } else if (e instanceof Error && e.message === 'Current PIN is incorrect') {
      fail(currentPinIncorrectText.value)
    } else {
      fail(e instanceof Error ? e.message : 'Unable to change PIN')
    }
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

.changepin-warning {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  max-width: 320px;
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(229, 72, 77, 0.12);
  border: 1px solid rgba(229, 72, 77, 0.35);
  text-align: left;
  font-size: 12px;
  line-height: 1.45;
}

.changepin-warning .q-icon {
  flex: none;
  margin-top: 1px;
  font-size: 18px;
  color: var(--pc-negative);
}

.changepin-warning__title {
  margin: 0;
  font-weight: 600;
}

.changepin-warning__hint {
  margin: 4px 0 0;
  color: var(--pc-text-muted);
}
</style>
