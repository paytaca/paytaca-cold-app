<template>
  <div
    ref="trackRef"
    class="slide-track"
    :class="{ 'slide-track--disabled': disabled, 'slide-track--dragging': dragging }"
    role="slider"
    :tabindex="disabled ? -1 : 0"
    :aria-disabled="disabled"
    aria-label="Slide to sign transaction"
    :aria-valuenow="Math.round(progress * 100)"
    aria-valuemin="0"
    aria-valuemax="100"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @keydown.enter.prevent="confirmFromKeyboard"
    @keydown.space.prevent="confirmFromKeyboard"
  >
    <div class="slide-track__fill" :style="{ width: `${Math.max(0.12, progress) * 100}%` }" />
    <span class="slide-track__label" :style="{ opacity: String(Math.max(0.25, 1 - progress * 1.15)) }">
      {{ label }}
    </span>
    <div class="slide-thumb" :style="{ transform: `translateX(${offset}px)` }">
      <q-icon name="arrow_forward" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    label?: string;
    disabled?: boolean;
  }>(),
  {
    label: 'Slide to sign',
    disabled: false
  }
)

const emit = defineEmits<{ confirm: [] }>()

const trackRef = ref<HTMLDivElement | null>(null)
const offset = ref(0)
const maxOffset = ref(0)
const progress = ref(0)
const dragging = ref(false)
let startX = 0
let startOffset = 0

function measure(): void {
  const track = trackRef.value
  if (!track) return
  maxOffset.value = Math.max(0, track.clientWidth - 56 - 8)
}

function onPointerDown(event: PointerEvent): void {
  if (props.disabled) return
  measure()
  dragging.value = true
  startX = event.clientX
  startOffset = offset.value
  trackRef.value?.setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  if (!dragging.value) return
  const next = Math.min(maxOffset.value, Math.max(0, startOffset + (event.clientX - startX)))
  offset.value = next
  progress.value = maxOffset.value > 0 ? next / maxOffset.value : 0
}

function finish(pointerId?: number): void {
  if (!dragging.value) return
  dragging.value = false
  if (pointerId !== undefined) {
    try {
      trackRef.value?.releasePointerCapture(pointerId)
    } catch {
      // pointer capture may already be released
    }
  }
  if (progress.value >= 0.82) {
    offset.value = maxOffset.value
    progress.value = 1
    emit('confirm')
  } else {
    reset()
  }
}

function onPointerUp(event: PointerEvent): void {
  finish(event.pointerId)
}

function onPointerCancel(event: PointerEvent): void {
  dragging.value = false
  try {
    trackRef.value?.releasePointerCapture(event.pointerId)
  } catch {
    // ignore
  }
  reset()
}

function reset(): void {
  offset.value = 0
  progress.value = 0
}

function confirmFromKeyboard(): void {
  if (props.disabled) return
  measure()
  offset.value = maxOffset.value
  progress.value = 1
  emit('confirm')
}

defineExpose({ reset })
</script>

<style scoped>
.slide-track {
  position: relative;
  height: 64px;
  border-radius: 32px;
  overflow: hidden;
  background: color-mix(in srgb, var(--pc-brand) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--pc-brand) 28%, transparent);
  touch-action: none;
  user-select: none;
  cursor: grab;
  outline: none;
}

.slide-track:focus-visible {
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--pc-brand) 35%, transparent);
}

.slide-track--dragging {
  cursor: grabbing;
}

.slide-track--disabled {
  opacity: 0.45;
  pointer-events: none;
}

.slide-track__fill {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: 32px;
  background: var(--pc-gradient);
  opacity: 0.92;
  transition: width 0.12s linear;
}

.slide-track__label {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding-left: 36px;
  color: var(--pc-brand-deep);
  font-size: 15px;
  font-weight: 500;
  letter-spacing: 0.02em;
  pointer-events: none;
}

.body--dark .slide-track__label {
  color: #d9efff;
}

.slide-track--dragging .slide-track__label {
  color: #fff;
  opacity: 0.9 !important;
}

.slide-thumb {
  position: absolute;
  top: 4px;
  left: 4px;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: var(--pc-gradient);
  box-shadow: 0 6px 18px rgba(59, 123, 246, 0.4);
  pointer-events: none;
}

.slide-thumb .q-icon {
  font-size: 26px;
}

.slide-track--dragging .slide-thumb {
  transition: none;
}
</style>
