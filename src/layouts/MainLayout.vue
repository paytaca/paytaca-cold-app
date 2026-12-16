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
            <span class="pc-wordmark__mark"><img src="/images/paytaca-cold-logo.png" alt="" /></span>
            <span>Paytaca <span class="text-gradient">Cold</span></span>
          </div>
          <div class="pc-grow" />
        </template>
        <button
          v-if="route.meta.hideLock !== true"
          type="button"
          class="pc-icon-btn"
          aria-label="Lock wallet"
          title="Lock wallet"
          @click="lockNow"
        >
          <q-icon name="lock_outline" />
        </button>
      </div>
    </header>

    <router-view v-slot="{ Component }">
      <transition name="pc-fade" mode="out-in">
        <component :is="Component" />
      </transition>
    </router-view>

    <nav v-if="showNav" class="pc-bottom-nav" :aria-label="$t('navigation.main_aria')">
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
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useWalletStore } from 'src/stores/wallet'

const route = useRoute()
const router = useRouter()
const store = useWalletStore()

const showNav = computed(() => route.meta.nav === true)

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
