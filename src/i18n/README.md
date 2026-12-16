# Internationalization (`vue-i18n`)

Paytaca Cold uses `vue-i18n` v11 in Composition API mode (`legacy: false`) with US English (`en-US`) as the default and fallback locale.

## File structure

```text
src/
  boot/
    i18n.ts                 # app.use(i18n)
  i18n/
    index.ts                # createI18n, messages, MessageSchema, global types
    README.md               # these conventions
    en-US/
      index.ts              # merges domain modules into the en-US bundle
      common.ts             # actions, status, validation (context-free vocabulary)
      settings.ts           # Settings screen
```

Add a new domain by creating `src/i18n/en-US/<domain>.ts` and importing it in `src/i18n/en-US/index.ts`. When a second locale is added, mirror the same domain files and register it in `src/i18n/index.ts`; `fallbackLocale` stays `en-US`.

`quasar.config.js` registers the boot file with `boot: ['i18n']`. All translations are plain TypeScript modules bundled locally — no remote locale files or network requests.

## Key naming rules

1. **Semantic, location-based keys.** Use `<feature_or_domain>.<section_or_component>.<element_role>`, 2–4 segments deep.
   - Good: `settings.security.change_pin.description`, `common.actions.cancel`, `settings.wallets.remove_dialog.title`
   - Bad: `send_funds`, `btn_1`, `title_2`, or keys copied from the English wording
   - The merged root object is the feature/domain name, so module `settings.ts` with key `wallets.title` is used as `settings.wallets.title`.
2. **`snake_case` everywhere.** Every segment is lowercase `snake_case`: `settings.wallets.remove_button_aria`, never `removeButton` or `remove-button`.
3. **Separate identical words with different meanings.** Do not reuse a key merely because the English string matches. `common.status.active` means an active wallet; an “open” action belongs under an action key, while an account “open” status belongs under a status key specific to that domain.
4. **Static, grep-friendly keys only.** Never build keys with template literals in components or stores (`t(\`errors.${code}\`)` is forbidden). Use explicit mapping objects whose values are full literal keys, as in `SettingsPage.vue`:
   ```ts
   const walletSourceKeys: Record<WalletSource, WalletSourceLabelKey> = {
     mnemonic: 'settings.wallets.source.mnemonic',
     wif: 'settings.wallets.source.wif',
     bip38: 'settings.wallets.source.bip38'
   }
   const label = t(walletSourceKeys[source])
   ```
   Dynamic user/state values go through interpolation, never key names.
5. **Whole sentences, not fragments.** Keep a complete sentence in one key. Do not concatenate pieces in templates.
   ```ts
   t('settings.wallets.remove_dialog.title', { name: wallet.name })
   ```
6. **Plurals use vue-i18n's `|` syntax.** Put both forms in one key and pass the count:
   ```ts
   // locale module
   // selected_count: 'One wallet selected | {count} wallets selected'
   t('settings.wallets.selected_count', count, { count })
   ```
   Counts should be rendered as whole sentences, not assembled from a noun fragment plus a number in the template.

## Type safety

`src/i18n/index.ts` exports `MessageSchema = typeof enUS` and augments `DefineLocaleMessage`:

```ts
export type MessageSchema = typeof enUS

declare module 'vue-i18n' {
  export interface DefineLocaleMessage extends MessageSchema {}
}
```

This gives `useI18n().t` and `$t` in templates schema-aware autocomplete for every nested key and its interpolation parameters. No component needs to import `MessageSchema` manually. vue-i18n keeps a plain-string overload for genuinely dynamic use, so static key usage is still enforced by review and the rules above rather than by the compiler alone.

## Component usage (reference: `src/pages/SettingsPage.vue`)

- **Templates:** use `$t('static.key')` directly.
  ```vue
  <div class="pc-section-label">{{ $t('settings.hero.eyebrow') }}</div>
  <span class="wallet-row__badge">{{ $t('common.status.active') }}</span>
  ```
- **Script (`<script setup lang="ts">`):** call `const { t } = useI18n()` once and use `t(...)` for notifications, dialogs, and mapped labels.
  ```ts
  const { t } = useI18n()
  $q.notify({ type: 'positive', message: t('settings.wallets.notifications.removed') })
  ```
- **Interpolation / accessibility labels:** pass named params for dynamic values.
  ```vue
  :aria-label="$t('settings.wallets.remove_button_aria', { name: wallet.name })"
  ```
- **Iteration labels:** keep a typed literal key in the option object (`labelKey: 'settings.appearance.themes.light'`) and render `$t(option.labelKey)`. The key is still statically discoverable by grep.

## Adding copy checklist

- [ ] Key has 2–4 semantic `snake_case` segments and lives in the right domain module.
- [ ] No dynamic key construction; use explicit key maps or interpolation.
- [ ] Whole sentence in one key; plurals use `|` syntax.
- [ ] Full sentence keys end with punctuation only if the UI displays punctuation.
- [ ] `npm run typecheck` passes and the key appears in editor autocomplete.
- [ ] `npm run build && npm run audit:offline` still passes.
