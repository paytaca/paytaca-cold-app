<template>
  <router-view />
  <div v-if="privacyShield" class="privacy-shield" aria-hidden="true">
    <div class="pc-wordmark privacy-shield__mark">
      <span class="pc-wordmark__mark"><img src="/images/paytaca-cold-logo.png" alt="" /></span>
      <span>Paytaca Cold</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useWalletStore } from 'src/stores/wallet'

const store = useWalletStore()
const router = useRouter()
const privacyShield = ref(false)

let mediaQuery: MediaQueryList | null = null

function handleVisibility(): void {
  if (document.hidden) {
    privacyShield.value = true
    if (store.hasVault && !store.locked) {
      store.lock()
      void router.replace('/lock')
    }
  } else {
    privacyShield.value = false
  }
}

function handleSystemTheme(): void {
  if (store.themeMode === 'system') store.applyTheme()
}

onMounted(async () => {
  await store.initialize()
  document.addEventListener('visibilitychange', handleVisibility)
  mediaQuery = globalThis.matchMedia?.('(prefers-color-scheme: dark)') ?? null
  mediaQuery?.addEventListener('change', handleSystemTheme)
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', handleVisibility)
  mediaQuery?.removeEventListener('change', handleSystemTheme)
})
</script>

<style scoped>
.privacy-shield {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--pc-gradient);
  color: #fff;
}

.privacy-shield__mark {
  font-size: 20px;
  gap: 12px;
}

.privacy-shield__mark .pc-wordmark__mark {
  width: 46px;
  height: 48px;
  border-radius: 14px;
  padding: 4px;
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 10px 24px rgba(10, 37, 84, 0.22);
}
</style>
