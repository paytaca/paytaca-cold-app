import { Capacitor, registerPlugin } from '@capacitor/core'

export type NativeThemeMode = 'light' | 'dark' | 'system'

interface ScreenSecurityPlugin {
  setScreenProtected(options: { enabled: boolean }): Promise<{ enabled: boolean; supported: boolean }>;
  setNightMode(options: { mode: NativeThemeMode }): Promise<{ mode: NativeThemeMode; supported: boolean }>;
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

export async function setNativeNightMode(mode: NativeThemeMode): Promise<boolean> {
  if (
    !Capacitor.isNativePlatform() ||
    Capacitor.getPlatform() !== 'android' ||
    !Capacitor.isPluginAvailable('ScreenSecurity')
  ) {
    return true
  }
  try {
    await ScreenSecurity.setNightMode({ mode })
    return true
  } catch (error) {
    console.warn('Unable to update native night mode', error)
    return false
  }
}
