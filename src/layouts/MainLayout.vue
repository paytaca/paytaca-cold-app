<template>
  <div class="pc-app-bg">
    <header class="pc-header">
      <div class="pc-header__inner">
        <template v-if="route.meta.back">
          <button type="button" class="pc-back-btn" aria-label="Go back" @click="goBack">
            <q-icon name="arrow_back" />
          </button>
          <div class="pc-header__title">{{ route.meta.title }}</div>
        </template>
        <template v-else>
          <div class="pc-wordmark">
            <span class="pc-wordmark__mark"><img src="/images/paytaca_cold_logo.png" alt="" /></span>
            <span>Paytaca <span class="text-gradient">Cold</span></span>
          </div>
          <div class="pc-grow" />
        </template>
        <div class="pc-header__actions">
          <q-btn
            flat
            round
            unelevated
            padding="0"
            class="pc-header-btn"
            :icon="themeToggleIcon"
            :aria-label="themeToggleLabel"
            :title="themeToggleLabel"
            @click="toggleTheme"
          />
          <q-btn
            flat
            round
            unelevated
            padding="0"
            class="pc-header-btn"
            icon="help_outline"
            :aria-label="$t('navigation.help_aria')"
            :title="$t('navigation.help_aria')"
            @click="helpOpen = true"
          />
          <q-btn
            v-if="route.meta.hideLock !== true"
            flat
            round
            unelevated
            padding="0"
            class="pc-header-btn"
            icon="lock_outline"
            aria-label="Lock wallet"
            title="Lock wallet"
            @click="lockNow"
          />
        </div>
      </div>
    </header>

    <router-view v-slot="{ Component }">
      <transition name="pc-fade" mode="out-in">
        <component :is="Component" />
      </transition>
    </router-view>

    <nav
      v-if="showNav"
      class="pc-bottom-nav"
      :class="{ 'pc-bottom-nav--dimmed': navDimmed && !navHidden, 'pc-bottom-nav--hidden': navHidden }"
      :aria-hidden="navHidden ? 'true' : undefined"
      :aria-label="$t('navigation.main_aria')"
    >
      <div class="pc-bottom-nav__inner">
        <router-link to="/" class="pc-nav-item" :class="{ 'pc-nav-item--active': route.name === 'home' }">
          <q-icon name="mdi-shield-home-outline" />
          <span>{{ $t('navigation.home') }}</span>
        </router-link>
        <router-link to="/scan" class="pc-nav-item" :class="{ 'pc-nav-item--active': route.name === 'scan' }">
          <q-icon name="qr_code_scanner" />
          <span>{{ $t('navigation.scan_tx') }}</span>
        </router-link>
        <router-link to="/settings" class="pc-nav-item" :class="{ 'pc-nav-item--active': route.name === 'settings' }">
          <q-icon name="settings" />
          <span>{{ $t('navigation.settings') }}</span>
        </router-link>
      </div>
    </nav>

    <q-dialog v-model="helpOpen" transition-show="scale" transition-hide="scale">
      <q-card class="pc-dialog help-dialog">
        <q-card-section>
          <SigningGuide />
        </q-card-section>
        <q-card-actions align="right" class="help-dialog__actions">
          <button type="button" class="pc-btn pc-btn--brand pc-btn--sm" @click="helpOpen = false">
            {{ $t('common.actions.close') }}
          </button>
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import SigningGuide from 'src/components/SigningGuide.vue'
import { updateNavScrollState, type NavScrollState } from 'src/core/nav-scroll'
import { useWalletStore } from 'src/stores/wallet'

const route = useRoute()
const router = useRouter()
const store = useWalletStore()
const { t } = useI18n()

const NAV_INACTIVITY_MS = 6000

const showNav = computed(() => route.meta.nav === true)
const navHidden = ref(false)
const navDimmed = ref(false)
const helpOpen = ref(false)
let scrollState: NavScrollState = { hidden: false, anchorY: 0 }
let scrollRaf = 0
let inactivityTimer: ReturnType<typeof setTimeout> | null = null

function clearInactivityTimer(): void {
  if (inactivityTimer !== null) {
    clearTimeout(inactivityTimer)
    inactivityTimer = null
  }
}

function scheduleNavDim(): void {
  clearInactivityTimer()
  if (!showNav.value) return
  inactivityTimer = setTimeout(() => {
    inactivityTimer = null
    if (showNav.value) navDimmed.value = true
  }, NAV_INACTIVITY_MS)
}

function recordNavActivity(): void {
  if (!showNav.value) return
  if (navDimmed.value) navDimmed.value = false
  scheduleNavDim()
}

function currentScrollMetrics(): { scrollY: number; maxScrollY: number } {
  const doc = document.documentElement
  const scrollY = window.scrollY || doc.scrollTop || 0
  const maxScrollY = Math.max(0, doc.scrollHeight - window.innerHeight)
  return { scrollY, maxScrollY }
}

function resetNavScroll(): void {
  if (scrollRaf) {
    window.cancelAnimationFrame(scrollRaf)
    scrollRaf = 0
  }
  const { scrollY, maxScrollY } = currentScrollMetrics()
  scrollState = { hidden: false, anchorY: Math.min(Math.max(0, scrollY), maxScrollY) }
  navHidden.value = false
  navDimmed.value = false
  if (showNav.value) scheduleNavDim()
  else clearInactivityTimer()
}

function syncNavScroll(): void {
  scrollRaf = 0
  if (!showNav.value) return
  const { scrollY, maxScrollY } = currentScrollMetrics()
  scrollState = updateNavScrollState({
    scrollY,
    maxScrollY,
    state: scrollState
  })
  navHidden.value = scrollState.hidden
}

function handleWindowScroll(): void {
  if (!showNav.value) return
  recordNavActivity()
  if (scrollRaf) return
  scrollRaf = window.requestAnimationFrame(syncNavScroll)
}

watch(() => route.fullPath, resetNavScroll)

onMounted(() => {
  resetNavScroll()
  window.addEventListener('scroll', handleWindowScroll, { passive: true })
  window.addEventListener('pointerdown', recordNavActivity, { capture: true, passive: true })
  window.addEventListener('click', recordNavActivity, { capture: true, passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', handleWindowScroll)
  window.removeEventListener('pointerdown', recordNavActivity, { capture: true })
  window.removeEventListener('click', recordNavActivity, { capture: true })
  clearInactivityTimer()
  if (scrollRaf) {
    window.cancelAnimationFrame(scrollRaf)
    scrollRaf = 0
  }
})
const themeToggleIcon = computed(() => (store.effectiveTheme === 'dark' ? 'light_mode' : 'dark_mode'))
const themeToggleLabel = computed(() =>
  store.effectiveTheme === 'dark' ? t('navigation.switch_to_light_aria') : t('navigation.switch_to_dark_aria')
)

function toggleTheme(): void {
  void store.setTheme(store.effectiveTheme === 'dark' ? 'light' : 'dark')
}

function goBack(): void {
  const back = route.meta.back
  if (typeof back === 'string') router.replace(back)
  else router.back()
}

function lockNow(): void {
  store.lock()
  router.replace('/lock')
}
</script>

<style scoped>
.pc-header__actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: none;
}

.pc-header-btn {
  width: 40px;
  height: 40px;
  min-width: 40px;
  min-height: 40px;
  padding: 0;
  color: var(--pc-text);
  font-size: 28px;
  border-radius: 50%;
}

.pc-header-btn :deep(.q-icon) {
  font-size: 28px;
}

.pc-header-btn:hover {
  background: color-mix(in srgb, var(--pc-brand) 12%, transparent);
}

.pc-bottom-nav {
  transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.32s ease;
  will-change: transform, opacity;
}

.pc-bottom-nav--dimmed {
  opacity: 0.24;
}

.pc-bottom-nav--hidden {
  transform: translate3d(0, calc(100% + 24px), 0);
  opacity: 0;
}

.pc-bottom-nav--hidden .pc-bottom-nav__inner {
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .pc-bottom-nav {
    transition: opacity 0.12s ease;
  }

  .pc-bottom-nav--hidden {
    transform: none;
  }
}

.help-dialog {
  width: min(360px, 88vw);
}

.help-dialog__actions {
  padding: 0 20px 18px;
}
</style>
