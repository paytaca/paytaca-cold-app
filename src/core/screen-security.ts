import { Capacitor, registerPlugin } from '@capacitor/core'

interface ScreenSecurityPlugin {
  setScreenProtected(options: { enabled: boolean }): Promise<{ enabled: boolean; supported: boolean }>;
}

const ScreenSecurity = registerPlugin<ScreenSecurityPlugin>('ScreenSecurity')

export async function setNativeScreenProtected(enabled: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('ScreenSecurity')) return
  try {
    await ScreenSecurity.setScreenProtected({ enabled })
  } catch (error) {
    console.warn('Unable to update screen protection', error)
  }
}
