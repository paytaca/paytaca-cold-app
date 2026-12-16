<template>
  <div class="animated-qr">
    <div class="animated-qr__stage">
      <QrCanvas :value="currentFrame" :size="300" ecl="Q" label="Animated PSBT QR code" />
    </div>

    <div class="animated-qr__progress" aria-live="off">
      <div class="animated-qr__progress-track">
        <div class="animated-qr__progress-fill" :style="{ width: `${Math.max(4, progress * 100)}%` }" />
      </div>
      <div class="animated-qr__progress-label">
        {{ Math.round(progress * 100) }}% of QR fragments shown
      </div>
    </div>

    <div class="animated-qr__controls">
      <div class="animated-qr__control">
        <span class="pc-section-label">Density</span>
        <div class="pc-segmented animated-qr__segmented" role="group" aria-label="QR density">
          <button
            v-for="option in densityOptions"
            :key="option.value"
            type="button"
            :class="{ 'is-active': density === option.value }"
            @click="setDensity(option.value)"
          >
            {{ option.label }}
          </button>
        </div>
      </div>
      <div class="animated-qr__control">
        <span class="pc-section-label">Animation</span>
        <div class="pc-segmented animated-qr__segmented" role="group" aria-label="QR animation speed">
          <button
            v-for="option in speedOptions"
            :key="option.value"
            type="button"
            :class="{ 'is-active': speed === option.value }"
            @click="setSpeed(option.value)"
          >
            {{ option.label }}
          </button>
        </div>
      </div>
    </div>

    <p class="animated-qr__meta">
      {{ fragmentCount }} fragment{{ fragmentCount === 1 ? '' : 's' }} · keep both screens steady
    </p>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import QrCanvas from './QrCanvas.vue'
import { createPsbtUrEncoder, type QrDensity, type QrSpeed, type UrFrameEncoder } from 'src/core/ur'

const props = defineProps<{ psbtBase64: string }>()

const densityOptions: Array<{ label: string; value: QrDensity }> = [
  { label: 'Low', value: 70 },
  { label: 'Medium', value: 150 },
  { label: 'High', value: 250 }
]
const speedOptions: Array<{ label: string; value: QrSpeed }> = [
  { label: 'Slow', value: 450 },
  { label: 'Normal', value: 300 },
  { label: 'Fast', value: 100 }
]

const density = ref<QrDensity>(150)
const speed = ref<QrSpeed>(300)
const currentFrame = ref('')
const progress = ref(0)
const fragmentCount = ref(0)

let encoder: UrFrameEncoder | null = null
let timer: ReturnType<typeof setInterval> | null = null
let frameCounter = 0

function stopTimer(): void {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

function updateFrame(): void {
  if (!encoder || !props.psbtBase64) return
  const part = encoder.nextPart()
  currentFrame.value = part
  const match = part.match(/^ur:[^/]+\/(\d+)-(\d+)/i)
  if (match) {
    const index = Number(match[1])
    const total = Number(match[2])
    progress.value = total > 0 ? Math.min(1, (index + 1) / total) : 1
  } else {
    frameCounter += 1
    progress.value = fragmentCount.value > 0 ? ((frameCounter - 1) % fragmentCount.value + 1) / fragmentCount.value : 1
  }
}

function start(): void {
  stopTimer()
  if (!props.psbtBase64) return
  encoder = createPsbtUrEncoder(props.psbtBase64, density.value)
  fragmentCount.value = encoder.fragmentCount
  frameCounter = 0
  progress.value = 0
  updateFrame()
  timer = setInterval(updateFrame, speed.value)
}

function setDensity(value: QrDensity): void {
  if (density.value === value) return
  density.value = value
  start()
}

function setSpeed(value: QrSpeed): void {
  if (speed.value === value) return
  speed.value = value
  if (timer) {
    stopTimer()
    timer = setInterval(updateFrame, speed.value)
  }
}

onMounted(start)
watch(() => props.psbtBase64, start)
onBeforeUnmount(stopTimer)
</script>

<style scoped>
.animated-qr {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  width: 100%;
}

.animated-qr__stage {
  padding: 14px;
  border-radius: 22px;
  background: #ffffff;
  box-shadow: 0 12px 34px rgba(10, 37, 84, 0.2);
  max-width: 100%;
}

.animated-qr__stage :deep(canvas) {
  width: min(72vw, 300px);
}

.animated-qr__progress {
  width: 100%;
  max-width: 340px;
}

.animated-qr__progress-track {
  height: 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--pc-brand) 14%, transparent);
  overflow: hidden;
}

.animated-qr__progress-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--pc-gradient);
  transition: width 0.2s linear;
}

.animated-qr__progress-label {
  margin-top: 7px;
  text-align: center;
  font-size: 12px;
  color: var(--pc-text-muted);
}

.animated-qr__controls {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
  width: 100%;
  max-width: 380px;
}

.animated-qr__control {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.animated-qr__segmented {
  width: 100%;
  max-width: 300px;
}

.animated-qr__segmented button {
  min-height: 34px;
  font-size: 12px;
}

.animated-qr__meta {
  margin: 0;
  font-size: 12px;
  color: var(--pc-text-muted);
  text-align: center;
}
</style>
