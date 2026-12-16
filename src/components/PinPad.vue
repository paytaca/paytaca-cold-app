<template>
  <div class="pin-pad" :class="{ 'pin-pad--error': shake }">
    <div class="pin-dots" role="status" :aria-label="`${modelValue.length} of ${maxLength} digits entered`">
      <span
        v-for="index in maxLength"
        :key="index"
        class="pin-dot"
        :class="{ 'pin-dot--filled': index <= modelValue.length }"
      />
    </div>

    <div class="pin-keys" :class="{ 'pin-keys--disabled': disabled }">
      <button
        v-for="digit in digits"
        :key="digit"
        type="button"
        class="pin-key"
        :disabled="disabled"
        :aria-label="digit"
        @click="press(digit)"
      >
        {{ digit }}
      </button>
      <span class="pin-key-spacer" aria-hidden="true" />
      <button type="button" class="pin-key" :disabled="disabled" aria-label="0" @click="press('0')">0</button>
      <button type="button" class="pin-key pin-key--ghost" :disabled="disabled || !modelValue.length" aria-label="Delete digit" @click="erase">
        <q-icon name="backspace" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { isNativePlatform } from 'src/core/storage'

const props = withDefaults(
  defineProps<{
    modelValue: string;
    maxLength?: number;
    disabled?: boolean;
    errorSignal?: number;
  }>(),
  {
    maxLength: 6,
    disabled: false,
    errorSignal: 0
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string];
  complete: [value: string];
}>()

const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9']
const shake = ref(false)
let shakeTimer: ReturnType<typeof setTimeout> | null = null

function tapFeedback(): void {
  if (!isNativePlatform()) return
  Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined)
}

function press(digit: string): void {
  if (props.disabled || props.modelValue.length >= props.maxLength) return
  tapFeedback()
  const next = props.modelValue + digit
  emit('update:modelValue', next)
  if (next.length === props.maxLength) emit('complete', next)
}

function erase(): void {
  if (props.disabled || !props.modelValue.length) return
  tapFeedback()
  emit('update:modelValue', props.modelValue.slice(0, -1))
}

watch(
  () => props.errorSignal,
  () => {
    shake.value = false
    if (shakeTimer) clearTimeout(shakeTimer)
    requestAnimationFrame(() => {
      shake.value = true
      shakeTimer = setTimeout(() => (shake.value = false), 450)
    })
  }
)

onBeforeUnmount(() => {
  if (shakeTimer) clearTimeout(shakeTimer)
})
</script>

<style scoped>
.pin-pad {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
  width: 100%;
}

.pin-dots {
  display: flex;
  gap: 14px;
  align-items: center;
  justify-content: center;
  min-height: 22px;
}

.pin-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1.5px solid currentColor;
  opacity: 0.42;
  transition: transform 0.14s ease, opacity 0.14s ease, background-color 0.14s ease;
}

.pin-dot--filled {
  opacity: 1;
  background: currentColor;
  transform: scale(1.08);
}

.pin-keys {
  display: grid;
  grid-template-columns: repeat(3, 72px);
  gap: 12px 18px;
  justify-content: center;
}

.pin-keys--disabled {
  opacity: 0.55;
  pointer-events: none;
}

.pin-key {
  width: 72px;
  height: 72px;
  border-radius: 50%;
  border: 1px solid currentColor;
  border-color: color-mix(in srgb, currentColor 14%, transparent);
  background: color-mix(in srgb, currentColor 6%, transparent);
  color: inherit;
  font-family: inherit;
  font-size: 26px;
  font-weight: 400;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  user-select: none;
  transition: transform 0.1s ease, background-color 0.15s ease;
}

.pin-key:active:not(:disabled) {
  transform: scale(0.93);
  background: color-mix(in srgb, currentColor 14%, transparent);
}

.pin-key:disabled {
  opacity: 0.35;
  cursor: default;
}

.pin-key--ghost {
  border-color: transparent;
  background: transparent;
}

.pin-key--ghost .q-icon {
  font-size: 26px;
}

.pin-key-spacer {
  width: 72px;
  height: 72px;
}

.pin-pad--error .pin-dots {
  animation: pin-shake 0.42s ease;
}

@keyframes pin-shake {
  0%, 100% { transform: translateX(0); }
  20% { transform: translateX(-8px); }
  40% { transform: translateX(7px); }
  60% { transform: translateX(-5px); }
  80% { transform: translateX(3px); }
}

@media (max-height: 680px) {
  .pin-keys {
    grid-template-columns: repeat(3, 62px);
    gap: 9px 16px;
  }

  .pin-key,
  .pin-key-spacer {
    width: 62px;
    height: 62px;
    font-size: 23px;
  }
}
</style>
