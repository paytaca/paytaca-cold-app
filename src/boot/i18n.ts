import { defineBoot } from '#q-app'
import { i18n } from 'src/i18n'

export default defineBoot(({ app }) => {
  app.use(i18n)
})
