import { createPinia } from 'pinia'

// Quasar's generated entry imports the default export and installs it on the
// app before the router, so route guards can use stores safely.
export default function createStore(): ReturnType<typeof createPinia> {
  return createPinia()
}
