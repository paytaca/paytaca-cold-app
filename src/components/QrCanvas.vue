<template>
  <canvas ref="canvasRef" class="pc-qr-canvas" :style="{ maxWidth: `${size}px` }" role="img" :aria-label="label" />
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import qrcode from 'qrcode-generator'

const props = withDefaults(
  defineProps<{
    value: string;
    size?: number;
    ecl?: 'L' | 'M' | 'Q' | 'H';
    label?: string;
  }>(),
  {
    size: 280,
    ecl: 'Q',
    label: 'QR code'
  }
)

const canvasRef = ref<HTMLCanvasElement | null>(null)

function draw(): void {
  const canvas = canvasRef.value
  if (!canvas || !props.value) return
  const quiet = 4
  let qr
  try {
    qr = qrcode(0, props.ecl)
    qr.addData(props.value)
    qr.make()
  } catch {
    return
  }
  const count = qr.getModuleCount()
  const totalModules = count + quiet * 2
  const scale = Math.max(2, Math.min(4, Math.round((props.size * 2) / totalModules)))
  const pixelSize = totalModules * scale
  canvas.width = pixelSize
  canvas.height = pixelSize
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, pixelSize, pixelSize)
  ctx.fillStyle = '#0b1220'
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) {
        ctx.fillRect((col + quiet) * scale, (row + quiet) * scale, scale, scale)
      }
    }
  }
}

onMounted(draw)
watch(() => [props.value, props.size, props.ecl], draw)
</script>

<style scoped>
.pc-qr-canvas {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 1 / 1;
  image-rendering: pixelated;
}
</style>
