import { createI18n } from 'vue-i18n'
import enUS from './en-US'

export const DEFAULT_LOCALE = 'en-US' as const
export type AppLocale = typeof DEFAULT_LOCALE

/** Source of truth for typed translation keys. */
export type MessageSchema = typeof enUS

export const messages = {
  [DEFAULT_LOCALE]: enUS
} as const

export const i18n = createI18n<[MessageSchema], AppLocale, false>({
  legacy: false,
  locale: DEFAULT_LOCALE,
  fallbackLocale: DEFAULT_LOCALE,
  messages: messages as unknown as Record<AppLocale, MessageSchema>
})

// Makes `useI18n().t`, `$t` and `i18n.global.t` aware of the schema so invalid
// keys fail `vue-tsc` and editors can autocomplete keys and interpolation params.
declare module 'vue-i18n' {
  export interface DefineLocaleMessage extends MessageSchema {}
}

export default i18n
