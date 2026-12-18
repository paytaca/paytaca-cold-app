<template>
  <div class="bitjson-qr" role="img" :aria-label="label" :style="{ width: `${size}px` }">
    <svg
      v-if="qrData"
      class="bitjson-qr__svg"
      :viewBox="qrData.viewBox"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <path :d="qrData.positionRingsPath" fill="#0b1420" />
      <path :d="qrData.positionCentersPath" fill="#0b1420" />
      <path :d="qrData.modulesPath" fill="#0b1420" />
    </svg>
    <div v-if="qrData && iconSrc" class="bitjson-qr__icon-layer" aria-hidden="true">
      <img :src="iconSrc" alt="" decoding="async" class="bitjson-qr__icon" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { buildBitjsonQrSvg } from 'src/core/bitjson-qr'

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

const qrData = computed(() => buildBitjsonQrSvg(props.contents, Boolean(props.iconSrc)))
</script>

<style scoped>
.bitjson-qr {
  position: relative;
  max-width: 100%;
  aspect-ratio: 1 / 1;
}

.bitjson-qr__svg {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 1 / 1;
}

.bitjson-qr__icon-layer {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.bitjson-qr__icon {
  display: block;
  width: 18%;
  height: 18%;
  object-fit: contain;
}
</style>
