<template>
  <div class="pc-onboarding-bg">
    <div class="onb-wrap">
      <div class="onb-topbar">
        <button type="button" class="onb-back" aria-label="Go back" @click="goBack">
          <q-icon name="arrow_back" />
        </button>
      </div>

      <h1 class="onb-title">Import wallet</h1>
      <p class="onb-copy">Restore a cold wallet from a recovery phrase or a private key. Imported material stays encrypted on this device.</p>

      <div class="onb-card import-card">
        <div class="import-tabs" role="tablist" aria-label="Import type">
          <button
            v-for="option in modes"
            :key="option.value"
            type="button"
            role="tab"
            :aria-selected="mode === option.value"
            class="import-tab"
            :class="{ 'is-active': mode === option.value }"
            @click="setMode(option.value)"
          >
            <q-icon :name="option.icon" />
            <span>{{ option.label }}</span>
          </button>
        </div>

        <div class="import-field">
          <label class="pc-section-label" for="import-name">Wallet name</label>
          <input id="import-name" v-model="walletName" class="onb-input" maxlength="32" placeholder="My Cold Wallet" autocomplete="off" />
        </div>

        <template v-if="mode === 'phrase'">
          <div class="import-field">
            <label class="pc-section-label" for="import-phrase">Recovery phrase</label>
            <textarea
              id="import-phrase"
              v-model="phrase"
              class="onb-input import-textarea"
              rows="4"
              placeholder="Enter 12 or 24 words separated by spaces"
              autocapitalize="none"
              autocomplete="off"
              autocorrect="off"
              spellcheck="false"
            />
            <span class="import-hint">Word count: {{ phraseWordCount }}</span>
          </div>
        </template>

        <template v-else-if="mode === 'wif'">
          <div class="import-field">
            <label class="pc-section-label" for="import-wif">WIF private key</label>
            <input
              id="import-wif"
              v-model="wif"
              class="onb-input mono"
              type="password"
              placeholder="5… or K… / L…"
              autocomplete="off"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
            />
          </div>
          <div class="pc-alert onb-note">
            <q-icon name="info" />
            <span>
              A WIF key has no BIP32 chain code. It is used as a deterministic BIP32 seed to derive the account
              <span class="mono">m/44'/145'/0'</span>, so it can pair with Paytaca through an xpub. It is not a single-address sweep.
            </span>
          </div>
        </template>

        <template v-else>
          <div class="import-field">
            <label class="pc-section-label" for="import-bip38">BIP38 encrypted key</label>
            <input
              id="import-bip38"
              v-model="encrypted"
              class="onb-input mono"
              type="password"
              placeholder="6P…"
              autocomplete="off"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
            />
          </div>
          <div class="import-field">
            <label class="pc-section-label" for="import-passphrase">Passphrase</label>
            <input
              id="import-passphrase"
              v-model="passphrase"
              class="onb-input"
              type="password"
              placeholder="BIP38 passphrase"
              autocomplete="off"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
              @keyup.enter="submit"
            />
          </div>
          <div class="pc-alert onb-note">
            <q-icon name="info" />
            <span>After decryption the key is treated like an imported WIF and derives its account at <span class="mono">m/44'/145'/0'</span>.</span>
          </div>
        </template>

        <div v-if="error" class="onb-error" role="alert">
          <q-icon name="error_outline" />
          <span>{{ error }}</span>
        </div>
      </div>

      <div class="onb-footer">
        <button type="button" class="pc-btn pc-btn--on-gradient pc-btn--block" :disabled="loading" @click="submit">
          <q-icon :name="loading ? 'hourglass_top' : 'download_done'" />
          {{ loading ? 'Importing…' : isAdd ? 'Import and add wallet' : 'Continue to PIN' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import {
  importBip38Wallet,
  importMnemonicWallet,
  importWifWallet,
  isBip38Key,
  normalizeMnemonic,
  type WalletMetadata,
  type WalletSecret
} from 'src/core/wallet'
import { useWalletStore } from 'src/stores/wallet'

type ImportMode = 'phrase' | 'wif' | 'bip38'

const route = useRoute()
const router = useRouter()
const $q = useQuasar()
const store = useWalletStore()

const isAdd = computed(() => route.query.add === '1')
const modes: Array<{ value: ImportMode; label: string; icon: string }> = [
  { value: 'phrase', label: 'Seed phrase', icon: 'format_quote' },
  { value: 'wif', label: 'WIF', icon: 'key' },
  { value: 'bip38', label: 'BIP38', icon: 'enhanced_encryption' }
]

const mode = ref<ImportMode>('phrase')
const walletName = ref(isAdd.value ? `Cold Wallet ${store.wallets.length + 1}` : 'My Cold Wallet')
const phrase = ref('')
const wif = ref('')
const encrypted = ref('')
const passphrase = ref('')
const error = ref('')
const loading = ref(false)

const phraseWordCount = computed(() => normalizeMnemonic(phrase.value).split(' ').filter(Boolean).length)

function setMode(next: ImportMode): void {
  mode.value = next
  error.value = ''
}

async function submit(): Promise<void> {
  if (loading.value) return
  error.value = ''
  const name = walletName.value.trim() || 'My Cold Wallet'
  loading.value = true
  try {
    let imported: { metadata: WalletMetadata; secret: WalletSecret }
    if (mode.value === 'phrase') {
      imported = importMnemonicWallet(name, phrase.value)
    } else if (mode.value === 'wif') {
      if (isBip38Key(wif.value)) throw new Error('This is a BIP38 encrypted key. Choose the BIP38 tab and enter its passphrase.')
      imported = importWifWallet(name, wif.value)
    } else {
      imported = await importBip38Wallet(name, encrypted.value, passphrase.value)
    }

    if (isAdd.value) {
      await store.addWallet(imported.metadata, imported.secret)
      $q.notify({ type: 'positive', message: 'Wallet imported and set as active' })
      await router.replace('/settings')
    } else {
      store.setPendingSetup(imported)
      await router.push('/onboarding/pin')
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Unable to import this wallet'
  } finally {
    loading.value = false
  }
}

function goBack(): void {
  if (isAdd.value) void router.replace('/settings')
  else void router.replace('/onboarding')
}
</script>

<style scoped>
.import-card {
  margin-top: 22px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.import-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 5px;
  padding: 4px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.12);
}

.import-tab {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 40px;
  padding: 6px;
  border: 0;
  border-radius: 11px;
  background: transparent;
  color: rgba(255, 255, 255, 0.78);
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
}

.import-tab .q-icon {
  font-size: 17px;
}

.import-tab.is-active {
  background: #fff;
  color: #135da9;
  box-shadow: 0 5px 14px rgba(10, 37, 84, 0.18);
}

.import-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.import-field .pc-section-label {
  color: rgba(255, 255, 255, 0.74);
}

.import-textarea {
  resize: vertical;
  min-height: 106px;
  line-height: 1.6;
}

.import-hint {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.62);
  text-align: right;
}

.onb-note {
  color: #fff;
  background: rgba(255, 255, 255, 0.12);
  border: 1px solid rgba(255, 255, 255, 0.2);
}

.onb-note .mono {
  font-size: 12px;
}
</style>
