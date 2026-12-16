<template>
  <div class="pc-onboarding-bg">
    <div class="onb-wrap">
      <div class="onb-topbar">
        <button type="button" class="onb-back" aria-label="Go back" @click="goBack">
          <q-icon name="arrow_back" />
        </button>
      </div>

      <template v-if="stage === 'choose'">
        <h1 class="onb-title">Create a recovery phrase</h1>
        <p class="onb-copy">This phrase is the only backup of your wallet. Write it down on paper and keep it somewhere private.</p>

        <div class="onb-card create-card">
          <label class="pc-section-label create-label" for="wallet-name">Wallet name</label>
          <input id="wallet-name" v-model="walletName" class="onb-input" maxlength="32" placeholder="My Cold Wallet" autocomplete="off" />

          <div class="create-count">
            <span class="pc-section-label">Phrase length</span>
            <div class="create-count__options" role="group" aria-label="Phrase length">
              <button
                v-for="option in wordCounts"
                :key="option.value"
                type="button"
                class="create-count__option"
                :class="{ 'is-active': wordCount === option.value }"
                @click="wordCount = option.value"
              >
                <strong>{{ option.value }} words</strong>
                <span>{{ option.description }}</span>
              </button>
            </div>
          </div>
        </div>

        <div class="onb-footer">
          <button type="button" class="pc-btn pc-btn--on-gradient pc-btn--block" @click="generate">
            <q-icon name="auto_awesome" />
            Generate recovery phrase
          </button>
        </div>
      </template>

      <template v-else-if="stage === 'reveal' && pending">
        <h1 class="onb-title">Write down your recovery phrase</h1>
        <p class="onb-copy">Store these {{ words.length }} words in order. Anyone who has them controls this wallet.</p>

        <div class="onb-card reveal-card">
          <div class="reveal-head">
            <span class="pc-section-label">Recovery phrase</span>
            <button type="button" class="reveal-toggle" @click="revealed = !revealed">
              <q-icon :name="revealed ? 'visibility_off' : 'visibility'" />
              {{ revealed ? 'Hide' : 'Tap to reveal' }}
            </button>
          </div>
          <div class="onb-word-grid" :class="{ 'onb-blurred': !revealed }" :aria-hidden="!revealed">
            <div v-for="(word, index) in words" :key="index" class="onb-word">
              <span class="onb-word__num">{{ index + 1 }}</span>
              <span class="onb-word__text">{{ revealed ? word : '••••••' }}</span>
            </div>
          </div>
          <div v-if="!revealed" class="reveal-cover">
            <button type="button" class="pc-btn pc-btn--on-gradient pc-btn--sm" @click="revealed = true">
              <q-icon name="visibility" />
              Tap to reveal phrase
            </button>
          </div>
        </div>

        <div class="onb-footer">
          <button type="button" class="pc-btn pc-btn--on-gradient pc-btn--block" :disabled="!revealed" @click="startConfirm">
            <q-icon name="edit_note" />
            I have written it down
          </button>
        </div>
      </template>

      <template v-else-if="stage === 'confirm' && pending">
        <h1 class="onb-title">Confirm your backup</h1>
        <p class="onb-copy">Enter the words at the requested positions to make sure your written backup is correct.</p>

        <div class="onb-card confirm-card">
          <div v-for="(check, index) in checks" :key="check.position" class="confirm-field">
            <label class="pc-section-label" :for="`confirm-word-${index}`">Word #{{ check.position + 1 }}</label>
            <input
              :id="`confirm-word-${index}`"
              v-model="confirmation[index]"
              class="onb-input"
              type="text"
              autocapitalize="none"
              autocomplete="off"
              autocorrect="off"
              spellcheck="false"
              placeholder="Type the word"
              @keyup.enter="confirmBackup"
            />
          </div>
          <div v-if="error" class="onb-error" role="alert">
            <q-icon name="error_outline" />
            <span>{{ error }}</span>
          </div>
        </div>

        <div class="onb-footer">
          <button type="button" class="pc-btn pc-btn--on-gradient pc-btn--block" :disabled="saving" @click="confirmBackup">
            <q-icon name="check" />
            {{ saving ? 'Saving…' : isAdd ? 'Add wallet' : 'Continue to PIN' }}
          </button>
          <button type="button" class="pc-btn pc-btn--on-gradient-ghost pc-btn--block" @click="stage = 'reveal'">Back to phrase</button>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { createMnemonicWallet, type WalletMetadata, type WalletSecret } from 'src/core/wallet'
import { useWalletStore } from 'src/stores/wallet'

const route = useRoute()
const router = useRouter()
const $q = useQuasar()
const store = useWalletStore()

const isAdd = computed(() => route.query.add === '1')
const wordCounts = [
  { value: 12 as const, description: 'Standard · 128-bit entropy' },
  { value: 24 as const, description: 'Extra · 256-bit entropy' }
]

const stage = ref<'choose' | 'reveal' | 'confirm'>('choose')
const wordCount = ref<12 | 24>(12)
const walletName = ref(isAdd.value ? `Cold Wallet ${store.wallets.length + 1}` : 'My Cold Wallet')
const pending = ref<{ metadata: WalletMetadata; secret: WalletSecret } | null>(null)
const revealed = ref(false)
const checks = ref<Array<{ position: number; word: string }>>([])
const confirmation = ref<string[]>([])
const error = ref('')
const saving = ref(false)

const words = computed(() => (pending.value?.secret.kind === 'mnemonic' ? pending.value.secret.value.split(' ') : []))

function generate(): void {
  pending.value = createMnemonicWallet(walletName.value.trim() || 'My Cold Wallet', wordCount.value)
  revealed.value = false
  error.value = ''
  stage.value = 'reveal'
}

function randomPositions(length: number, count: number): number[] {
  const indexes = Array.from({ length }, (_, index) => index)
  const random = new Uint32Array(indexes.length)
  globalThis.crypto.getRandomValues(random)
  for (let i = indexes.length - 1; i > 0; i--) {
    const j = random[i]! % (i + 1)
    const tmp = indexes[i]!
    indexes[i] = indexes[j]!
    indexes[j] = tmp
  }
  return indexes.slice(0, count).sort((a, b) => a - b)
}

function startConfirm(): void {
  const positions = randomPositions(words.value.length, 3)
  checks.value = positions.map((position) => ({ position, word: words.value[position]! }))
  confirmation.value = checks.value.map(() => '')
  error.value = ''
  stage.value = 'confirm'
}

async function confirmBackup(): Promise<void> {
  if (saving.value || !pending.value) return
  const allCorrect = checks.value.every((check, index) => confirmation.value[index]?.trim().toLowerCase() === check.word)
  if (!allCorrect) {
    error.value = 'One or more words do not match. Check your written backup and try again.'
    return
  }
  error.value = ''
  saving.value = true
  pending.value.metadata.name = walletName.value.trim() || 'My Cold Wallet'
  try {
    if (isAdd.value) {
      await store.addWallet(pending.value.metadata, pending.value.secret)
      $q.notify({ type: 'positive', message: 'Wallet added and set as active' })
      await router.replace('/settings')
    } else {
      store.setPendingSetup(pending.value)
      await router.push('/onboarding/pin')
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Unable to save the wallet'
  } finally {
    saving.value = false
  }
}

function goBack(): void {
  if (stage.value === 'reveal') {
    stage.value = 'choose'
    pending.value = null
    return
  }
  if (stage.value === 'confirm') {
    stage.value = 'reveal'
    return
  }
  if (isAdd.value) void router.replace('/settings')
  else void router.replace('/onboarding')
}
</script>

<style scoped>
.create-card {
  margin-top: 22px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.create-label {
  display: block;
  margin-bottom: 7px;
  color: rgba(255, 255, 255, 0.72);
}

.create-count {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.create-count__options {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.create-count__option {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 12px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.24);
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.create-count__option strong {
  font-size: 14px;
  font-weight: 500;
}

.create-count__option span {
  font-size: 11px;
  opacity: 0.68;
  line-height: 1.35;
}

.create-count__option.is-active {
  background: rgba(255, 255, 255, 0.94);
  color: #135da9;
  border-color: #fff;
}

.create-count__option.is-active span {
  opacity: 0.72;
}

.reveal-card {
  position: relative;
  margin-top: 22px;
}

.reveal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.reveal-head .pc-section-label {
  color: rgba(255, 255, 255, 0.74);
}

.reveal-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border: 0;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
}

.reveal-toggle .q-icon {
  font-size: 16px;
}

.reveal-cover {
  position: absolute;
  inset: 50px 0 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 0 0 22px 22px;
  background: rgba(36, 80, 150, 0.2);
}

.confirm-card {
  margin-top: 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.confirm-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.confirm-field .pc-section-label {
  color: rgba(255, 255, 255, 0.74);
}
</style>
