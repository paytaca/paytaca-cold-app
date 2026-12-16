<template>
  <div class="pc-page scan-page">
    <div class="scan-head">
      <span class="pc-badge scan-step-badge">Step 1 of 3 · Scan</span>
      <h1 class="pc-title">Scan the unsigned PSBT</h1>
      <p class="pc-subtitle">
        Point your camera at the animated QR in Paytaca. Keep both devices steady until every fragment is collected.
      </p>
    </div>

    <div v-if="!showPaste" class="scanner-box">
      <video
        v-show="permissionChecked && !cameraError"
        ref="videoRef"
        class="scanner-video"
        muted
        playsinline
        autoplay
      />
      <div v-if="cameraError" class="scanner-placeholder">
        <q-icon name="no_photography" />
        <strong>Camera unavailable</strong>
        <span>{{ cameraError }}</span>
        <button type="button" class="pc-btn pc-btn--on-gradient pc-btn--sm" @click="retryCamera">Try camera again</button>
      </div>
      <div v-else-if="!cameraInitialized" class="scanner-placeholder scanner-placeholder--overlay">
        <q-spinner color="white" size="30px" />
        <span>Starting camera…</span>
      </div>
      <div v-else class="scanner-frame" aria-hidden="true">
        <span class="scanner-corner scanner-corner--tl" />
        <span class="scanner-corner scanner-corner--tr" />
        <span class="scanner-corner scanner-corner--bl" />
        <span class="scanner-corner scanner-corner--br" />
        <span v-if="!paused" class="scanner-line" />
      </div>
    </div>

    <div v-else class="paste-card pc-section-card">
      <div class="pc-title">Paste PSBT payload</div>
      <p class="pc-subtitle">
        Paste the base64 PSBT or a single-frame <span class="mono">ur:crypto-psbt</span> string. Multi-frame animated PSBTs need the camera.
      </p>
      <textarea
        v-model="pasteValue"
        class="pc-input paste-input mono"
        rows="6"
        placeholder="cHNidP8B… or ur:crypto-psbt/…"
        autocapitalize="none"
        autocomplete="off"
        autocorrect="off"
        spellcheck="false"
      />
      <button type="button" class="pc-btn pc-btn--brand pc-btn--block" :disabled="processing" @click="submitPaste">
        <q-icon name="download_done" />
        {{ processing ? 'Reading transaction…' : 'Open transaction' }}
      </button>
    </div>

    <div v-if="progress > 0 && !error && !showPaste" class="scan-progress" aria-live="polite">
      <div class="scan-progress__bar">
        <div class="scan-progress__fill" :style="{ width: `${Math.max(4, progress * 100)}%` }" />
      </div>
      <span>{{ progressLabel }}</span>
    </div>

    <div v-if="error" class="pc-alert pc-alert--error scan-alert" role="alert">
      <q-icon name="error_outline" />
      <div class="pc-grow">
        <div>{{ error }}</div>
        <button v-if="!showPaste" type="button" class="scan-retry" @click="resetScan">Scan again</button>
      </div>
    </div>
    <div v-else-if="notice && !showPaste" class="pc-alert pc-alert--info scan-alert" role="status">
      <q-icon name="info" />
      <span>{{ notice }}</span>
    </div>

    <div class="scan-actions">
      <button type="button" class="pc-btn pc-btn--surface pc-btn--block" @click="togglePaste">
        <q-icon :name="showPaste ? 'qr_code_scanner' : 'content_paste'" />
        {{ showPaste ? 'Use camera instead' : 'Paste PSBT instead' }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { BrowserQRCodeReader, type IScannerControls } from '@zxing/browser'
import { BarcodeFormat, DecodeHintType } from '@zxing/library'
import { Haptics, NotificationType } from '@capacitor/haptics'
import { analyzePsbt } from 'src/core/psbt'
import { PsbtUrCollector, decodeSingleUrFrame } from 'src/core/ur'
import { isNativePlatform } from 'src/core/storage'
import { useWalletStore } from 'src/stores/wallet'

interface DetectedCode {
  rawValue: string;
}

const router = useRouter()
const $q = useQuasar()
const store = useWalletStore()

let collector = new PsbtUrCollector()
const videoRef = ref<HTMLVideoElement | null>(null)
const progress = ref(0)
const paused = ref(false)
const processing = ref(false)
const error = ref('')
const notice = ref('')
const permissionChecked = ref(false)
const cameraInitialized = ref(false)
const cameraError = ref('')
const showPaste = ref(false)
const pasteValue = ref('')

let reader: BrowserQRCodeReader | null = null
let controls: IScannerControls | null = null
let startingCamera = false

const progressLabel = computed(() => {
  const percent = Math.min(100, Math.round(progress.value * 100))
  return percent >= 100 ? 'All fragments collected' : `Collecting QR fragments · ${percent}%`
})

function successHaptic(): void {
  if (!isNativePlatform()) return
  Haptics.notification({ type: NotificationType.Success }).catch(() => undefined)
}

function stopCamera(): void {
  try {
    controls?.stop()
  } catch {
    // stream may already be closed
  }
  controls = null
  cameraInitialized.value = false
  const video = videoRef.value
  if (video) {
    video.srcObject = null
  }
}

async function startCamera(): Promise<void> {
  if (startingCamera || controls || !permissionChecked.value || cameraError.value || showPaste.value) return
  await nextTick()
  const video = videoRef.value
  if (!video) return
  startingCamera = true
  try {
    const hints = new Map<DecodeHintType, unknown>()
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE])
    hints.set(DecodeHintType.TRY_HARDER, true)
    reader = new BrowserQRCodeReader(hints, {
      delayBetweenScanAttempts: 110,
      delayBetweenScanSuccess: 140,
      tryPlayVideoTimeout: 6000
    })
    controls = await reader.decodeFromConstraints(
      { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } } },
      video,
      (result) => {
        if (!result) return
        const text = result.getText()
        if (text) void onDetect([{ rawValue: text }])
      }
    )
    cameraInitialized.value = true
    cameraError.value = ''
  } catch (cameraFailure) {
    controls = null
    cameraInitialized.value = false
    onCameraError(cameraFailure)
  } finally {
    startingCamera = false
  }
}

function retryCamera(): void {
  cameraError.value = ''
  cameraInitialized.value = false
  void startCamera()
}

function onCameraError(cameraFailure: unknown): void {
  cameraInitialized.value = false
  const name = (cameraFailure as { name?: string } | null)?.name ?? ''
  const message = (cameraFailure as { message?: string } | null)?.message ?? ''
  if (name === 'NotAllowedError' || /permission|denied/i.test(message)) {
    cameraError.value = 'Camera access was denied. Allow camera access in settings, or paste the PSBT instead.'
  } else if (name === 'NotFoundError' || /not found|no camera/i.test(message)) {
    cameraError.value = 'No camera was found on this device. Paste the PSBT instead.'
  } else {
    cameraError.value = 'The camera could not be started. Close other camera apps and try again, or paste the PSBT instead.'
  }
}

async function openPsbt(psbtBase64: string): Promise<void> {
  if (processing.value) return
  processing.value = true
  error.value = ''
  notice.value = ''
  try {
    const wallet = store.activeWallet
    const secret = store.activeSecret
    if (!wallet || !secret) throw new Error('No active wallet is available')
    const summary = analyzePsbt(psbtBase64, wallet, secret)
    store.setPendingPsbt(psbtBase64, summary)
    successHaptic()
    await router.push('/review')
  } catch (e) {
    paused.value = true
    error.value = e instanceof Error ? e.message : 'This payload is not a valid PSBT'
  } finally {
    processing.value = false
  }
}

async function onDetect(codes: DetectedCode[]): Promise<void> {
  if (paused.value || processing.value || !codes.length) return
  const raw = String(codes[0]?.rawValue ?? '').trim()
  if (!raw) return
  const normalized = raw.toLowerCase()

  if (!normalized.startsWith('ur:')) {
    notice.value = 'That QR is not a Paytaca transaction. Scan the animated ur:crypto-psbt QR from Paytaca.'
    return
  }
  if (normalized.startsWith('ur:crypto-tx')) {
    notice.value = 'This is a signed transaction QR. Paytaca Cold signs unsigned PSBTs — scan the unsigned QR from Paytaca.'
    return
  }
  if (!normalized.startsWith('ur:crypto-psbt')) {
    notice.value = 'Unsupported QR type. Scan the animated ur:crypto-psbt QR from Paytaca.'
    return
  }

  notice.value = ''
  const result = collector.receive(raw)
  progress.value = result.progress
  if (result.error) {
    paused.value = true
    error.value = 'This QR looks like a PSBT but the payload is damaged. Ask Paytaca to show it again, then scan again.'
    return
  }
  if (result.complete) {
    paused.value = true
    progress.value = 1
    try {
      await openPsbt(collector.resultPsbtBase64())
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Unable to read the PSBT payload'
      paused.value = false
    }
  }
}

function resetScan(): void {
  collector = new PsbtUrCollector()
  progress.value = 0
  error.value = ''
  notice.value = ''
  paused.value = false
}

function togglePaste(): void {
  showPaste.value = !showPaste.value
  error.value = ''
  notice.value = ''
  if (showPaste.value) {
    paused.value = true
  } else {
    resetScan()
  }
}

async function submitPaste(): Promise<void> {
  const value = pasteValue.value.trim()
  if (!value) {
    error.value = 'Paste a PSBT payload first'
    return
  }
  error.value = ''
  try {
    let base64: string
    if (value.toLowerCase().startsWith('ur:')) {
      base64 = decodeSingleUrFrame(value)
    } else {
      base64 = value.replace(/\s+/g, '')
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new Error('That does not look like base64 PSBT data')
    }
    paused.value = false
    await openPsbt(base64)
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Unable to read this PSBT payload'
    $q.notify({ type: 'negative', message: error.value })
  }
}

onMounted(async () => {
  // The scanner's getUserMedia call triggers the OS/browser camera prompt.
  // Native builds declare CAMERA and Capacitor's WebView grants the request.
  permissionChecked.value = true
  await startCamera()
})

watch(showPaste, (showingPaste) => {
  if (showingPaste) stopCamera()
  else void startCamera()
})

onBeforeUnmount(() => {
  stopCamera()
  reader = null
})
</script>

<style scoped>
.scan-page {
  padding-top: 12px;
  padding-bottom: calc(112px + var(--pc-safe-bottom));
}

.scan-head {
  margin-bottom: 14px;
}

.scan-step-badge {
  margin-bottom: 10px;
  color: var(--pc-brand-deep);
  background: color-mix(in srgb, var(--pc-brand) 12%, transparent);
  letter-spacing: 0.06em;
}

.body--dark .scan-step-badge {
  color: #a8dcff;
}

.scan-head .pc-title {
  margin: 0 0 6px;
}

.scan-head .pc-subtitle {
  margin: 0;
}

.scanner-box {
  position: relative;
  width: 100%;
  height: min(56vh, 430px);
  min-height: 260px;
  border-radius: 24px;
  overflow: hidden;
  background: radial-gradient(circle at 50% 40%, #16283b, #070f18);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 16px 38px rgba(4, 20, 40, 0.28);
}

.scanner-video {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  background: #070f18;
}

.scanner-frame {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 64%;
  aspect-ratio: 1 / 1;
  max-width: 250px;
  max-height: 250px;
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.scanner-corner {
  position: absolute;
  width: 30px;
  height: 30px;
  border: 3px solid #7fd0ff;
  filter: drop-shadow(0 0 8px rgba(66, 165, 245, 0.7));
}

.scanner-corner--tl {
  top: 0;
  left: 0;
  border-right: 0;
  border-bottom: 0;
  border-top-left-radius: 12px;
}

.scanner-corner--tr {
  top: 0;
  right: 0;
  border-left: 0;
  border-bottom: 0;
  border-top-right-radius: 12px;
}

.scanner-corner--bl {
  bottom: 0;
  left: 0;
  border-right: 0;
  border-top: 0;
  border-bottom-left-radius: 12px;
}

.scanner-corner--br {
  bottom: 0;
  right: 0;
  border-left: 0;
  border-top: 0;
  border-bottom-right-radius: 12px;
}

.scanner-line {
  position: absolute;
  left: 8%;
  right: 8%;
  height: 2px;
  border-radius: 2px;
  background: linear-gradient(90deg, transparent, #8bd8ff, transparent);
  box-shadow: 0 0 14px rgba(66, 165, 245, 0.8);
  animation: scan-sweep 2.3s ease-in-out infinite;
}

@keyframes scan-sweep {
  0%, 100% { top: 10%; opacity: 0.45; }
  50% { top: 88%; opacity: 1; }
}

.scanner-placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 26px;
  color: #fff;
  text-align: center;
  font-size: 13px;
  line-height: 1.5;
}

.scanner-placeholder .q-icon {
  font-size: 40px;
  opacity: 0.75;
}

.scanner-placeholder strong {
  font-size: 16px;
  font-weight: 500;
}

.scanner-placeholder span {
  max-width: 280px;
  color: rgba(255, 255, 255, 0.72);
}

.scanner-placeholder--overlay {
  background: rgba(7, 15, 24, 0.42);
}

.scan-progress {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
  color: var(--pc-text-muted);
  text-align: center;
}

.scan-progress__bar {
  height: 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--pc-brand) 14%, transparent);
  overflow: hidden;
}

.scan-progress__fill {
  height: 100%;
  border-radius: 999px;
  background: var(--pc-gradient);
  transition: width 0.2s ease;
}

.scan-alert {
  margin-top: 12px;
}

.scan-retry {
  margin-top: 8px;
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid currentColor;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.scan-actions {
  margin-top: 14px;
}

.paste-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.paste-card .pc-title {
  font-size: 19px;
}

.paste-card .pc-subtitle {
  margin-top: -5px;
}

.paste-input {
  min-height: 140px;
  font-size: 12px;
  line-height: 1.55;
}
</style>
