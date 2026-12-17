import common from './common'
import home from './home'
import navigation from './navigation'
import pin from './pin'
import receive from './receive'
import settings from './settings'

/**
 * Default locale bundle. Add a new domain module here and import it from
 * `src/i18n/index.ts`; every locale must expose the same module shape.
 */
const enUS = {
  common,
  home,
  navigation,
  pin,
  receive,
  settings
} as const

export default enUS
