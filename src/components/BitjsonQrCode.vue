<template>
  <div ref="hostRef" class="bitjson-qr" role="img" :aria-label="label" :style="{ width: `${size}px` }" />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { defineCustomElements } from '@bitjson/qr-code'

const props = withDefaults(
  defineProps<{
    contents: string;
    iconSrc: string;
    size?: number;
    label?: string;
  }>(),
  {
    size: 256,
    label: 'QR code'
  }
)

const hostRef = ref<HTMLDivElement | null>(null)
let defined = false
let qrElement: HTMLElement | null = null
let iconElement: HTMLImageElement | null = null

function ensureQrCodeDefined(): void {
  if (defined || typeof window === 'undefined' || typeof customElements === 'undefined') return
  if (!customElements.get('qr-code')) defineCustomElements(window)
  defined = true
}

function mountQr(): void {
  ensureQrCodeDefined()
  const host = hostRef.value
  if (!host) return
  host.replaceChildren()

  const qr = document.createElement('qr-code')
  qr.setAttribute('contents', props.contents)
  qr.setAttribute('module-color', '#0b1420')
  qr.setAttribute('position-ring-color', '#0b1420')
  qr.setAttribute('position-center-color', '#0b1420')
  qr.setAttribute('mask-x-to-y-ratio', '1')
  qr.style.display = 'block'
  qr.style.width = '100%'
  qr.style.height = '100%'
  qr.style.background = 'transparent'

  const icon = document.createElement('img')
  icon.setAttribute('slot', 'icon')
  icon.alt = ''
  icon.decoding = 'async'
  icon.src = props.iconSrc
  icon.style.display = 'block'
  icon.style.width = '100%'
  icon.style.height = '100%'
  icon.style.objectFit = 'contain'

  qr.appendChild(icon)
  host.appendChild(qr)
  qrElement = qr
  iconElement = icon
}

onMounted(mountQr)

onBeforeUnmount(() => {
  hostRef.value?.replaceChildren()
  qrElement = null
  iconElement = null
})

watch(
  () => [props.contents, props.iconSrc],
  () => {
    if (!qrElement || !iconElement) {
      mountQr()
      return
    }
    if (qrElement.getAttribute('contents') !== props.contents) {
      qrElement.setAttribute('contents', props.contents)
    }
    if (iconElement.getAttribute('src') !== props.iconSrc) {
      iconElement.src = props.iconSrc
    }
  },
  { flush: 'post' }
)
</script>

<style scoped>
.bitjson-qr {
  max-width: 100%;
  aspect-ratio: 1 / 1;
}

.bitjson-qr :deep(qr-code) {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
