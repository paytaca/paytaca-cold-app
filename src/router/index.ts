import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import { useWalletStore } from 'src/stores/wallet'

const routes: RouteRecordRaw[] = [
  {
    path: '/onboarding',
    component: () => import('src/pages/onboarding/WelcomePage.vue'),
    meta: { public: true, hideLock: true }
  },
  {
    path: '/onboarding/create',
    component: () => import('src/pages/onboarding/CreateSeedPage.vue'),
    meta: { public: true, hideLock: true }
  },
  {
    path: '/onboarding/import',
    component: () => import('src/pages/onboarding/ImportWalletPage.vue'),
    meta: { public: true, hideLock: true }
  },
  {
    path: '/onboarding/pin',
    component: () => import('src/pages/onboarding/PinSetupPage.vue'),
    meta: { public: true, hideLock: true }
  },
  {
    path: '/lock',
    component: () => import('src/pages/LockPage.vue'),
    meta: { public: true, hideLock: true }
  },
  {
    path: '/',
    component: () => import('src/layouts/MainLayout.vue'),
    children: [
      {
        path: '',
        name: 'home',
        component: () => import('src/pages/signer/HomePage.vue'),
        meta: { nav: true }
      },
      {
        path: 'scan',
        name: 'scan',
        component: () => import('src/pages/signer/ScanPage.vue'),
        meta: { title: 'Scan unsigned PSBT', back: '/', hideLock: true, nav: true }
      },
      {
        path: 'review',
        name: 'review',
        component: () => import('src/pages/signer/ReviewPage.vue'),
        meta: { title: 'Review transaction', back: '/', hideLock: true }
      },
      {
        path: 'signed',
        name: 'signed',
        component: () => import('src/pages/signer/SignedPage.vue'),
        meta: { title: 'Signed PSBT', back: '/', hideLock: true }
      },
      {
        path: 'receive',
        name: 'receive',
        component: () => import('src/pages/signer/ReceivePage.vue'),
        meta: { title: 'Pair & Receive', nav: true }
      },
      {
        path: 'settings',
        name: 'settings',
        component: () => import('src/pages/SettingsPage.vue'),
        meta: { title: 'Settings', nav: true }
      },
      {
        path: 'settings/backup',
        name: 'backup',
        component: () => import('src/pages/SeedBackupPage.vue'),
        meta: { title: 'Wallet backup', back: '/settings', hideLock: true }
      },
      {
        path: 'settings/pin',
        name: 'change-pin',
        component: () => import('src/pages/ChangePinPage.vue'),
        meta: { title: 'Change PIN', back: '/settings', hideLock: true }
      }
    ]
  },
  { path: '/:pathMatch(.*)*', redirect: '/' }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

router.beforeEach(async (to) => {
  const store = useWalletStore()
  if (!store.ready) await store.initialize()

  const isAddFlow = to.query.add === '1'
  const onboardingRoute = to.path.startsWith('/onboarding')

  if (onboardingRoute) {
    if (store.hasVault) {
      if (store.locked) return '/lock'
      if (!isAddFlow) return '/'
      if (to.path === '/onboarding/pin') return '/settings'
      return true
    }
    if (to.path === '/onboarding/pin' && !store.session.pendingSetup) return '/onboarding'
    return true
  }

  if (!store.hasVault) return '/onboarding'

  if (store.locked) {
    return to.path === '/lock' ? true : '/lock'
  }

  if (to.path === '/lock') return '/'

  if (to.path === '/review' && !store.session.pendingPsbtBase64) return '/'
  if (to.path === '/signed' && !store.session.signedPsbtBase64) return '/'

  return true
})

export default router
