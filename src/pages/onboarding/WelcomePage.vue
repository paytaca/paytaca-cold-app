<template>
  <div class="pc-onboarding-bg">
    <div class="onb-wrap">
      <div class="onb-topbar">
        <button v-if="isAdd" type="button" class="onb-back" aria-label="Back to settings" @click="router.push('/settings')">
          <q-icon name="arrow_back" />
        </button>
      </div>

      <div class="welcome-hero">
        <div class="onb-logo welcome-logo">
          <img src="/images/paytaca-cold-logo.png" alt="Paytaca Cold logo" />
        </div>
        <h1 class="onb-title">{{ isAdd ? 'Add a cold wallet' : 'Paytaca Cold' }}</h1>
        <p class="onb-copy">
          {{
            isAdd
              ? 'Create a fresh recovery phrase or import an existing key. The new wallet becomes active as soon as it is added.'
              : 'A standalone, airgapped signer for your Bitcoin Cash. Keys are generated and stored only on this device.'
          }}
        </p>
      </div>

      <div class="welcome-spacer" />

      <div class="welcome-choices">
        <router-link :to="{ path: '/onboarding/create', query: isAdd ? { add: '1' } : {} }" class="onb-choice-btn onb-choice-btn--primary">
          <span class="onb-choice-btn__icon"><q-icon name="auto_awesome" /></span>
          <span class="pc-grow">
            <span class="onb-choice-btn__title">Create new cold wallet</span>
            <span class="onb-choice-btn__desc">Generate a fresh 12 or 24 word recovery phrase</span>
          </span>
          <q-icon name="chevron_right" />
        </router-link>

        <router-link :to="{ path: '/onboarding/import', query: isAdd ? { add: '1' } : {} }" class="onb-choice-btn">
          <span class="onb-choice-btn__icon"><q-icon name="key" /></span>
          <span class="pc-grow">
            <span class="onb-choice-btn__title">Import seed or key</span>
            <span class="onb-choice-btn__desc">Recovery phrase, WIF private key or BIP38</span>
          </span>
          <q-icon name="chevron_right" />
        </router-link>
      </div>

      <div class="welcome-foot">
        <q-icon name="verified_user" />
        <span>BCH mainnet · BIP44 m/44'/145'/0' · Keys never leave this device</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()
const isAdd = computed(() => route.query.add === '1')
</script>

<style scoped>
.welcome-hero {
  padding-top: 6vh;
}

.welcome-logo {
  width: 94px;
  height: 94px;
  padding: 11px;
}

.welcome-hero .onb-title {
  margin-top: 22px;
  font-size: 34px;
}

.welcome-hero .onb-copy {
  max-width: 360px;
  font-size: 15px;
}

.welcome-spacer {
  flex: 1;
  min-height: 32px;
}

.welcome-choices {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 20px;
}

.welcome-foot {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  text-align: center;
  font-size: 11px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.7);
}

.welcome-foot .q-icon {
  font-size: 16px;
  flex: none;
}
</style>
