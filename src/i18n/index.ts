import { createI18n } from 'vue-i18n'
import enUS from './en-US'

export const DEFAULT_LOCALE = 'en-US' as const
export type AppLocale = typeof DEFAULT_LOCALE

/** Source of truth for typed translation keys. */
export type MessageSchema = typeof enUS

export const messages = {
  [DEFAULT_LOCALE]: enUS
} as const

// The tuple generic is vue-i18n's Composition API schema form: it tells
// `createI18n` that each locale maps to one `MessageSchema`.
export const i18n = createI18n<[MessageSchema], AppLocale, false>({
  legacy: false,
  locale: DEFAULT_LOCALE,
  fallbackLocale: DEFAULT_LOCALE,
  messages: messages as unknown as Record<AppLocale, MessageSchema>
})

// Makes `useI18n().t` and `$t` schema-aware so editors autocomplete valid keys
// and their interpolation params. (vue-i18n also keeps a plain-string overload
// for genuinely dynamic use, so key typos are caught by review, not vue-tsc.)
declare module 'vue-i18n' {
  export interface DefineLocaleMessage extends MessageSchema {}
}

export default i18n
