import Taro from '@tarojs/taro'

export type MainTab = 'chat' | 'training'

export const MAIN_ROUTES: Record<MainTab, string> = {
  chat: '/pages/chat/index',
  training: '/pages/plan/index',
}

export function currentRoute(): string {
  try {
    return Taro.getCurrentInstance().router?.path ?? ''
  } catch {
    return ''
  }
}

export function goTab(tab: MainTab): void {
  const target = MAIN_ROUTES[tab]
  const current = currentRoute().replace(/^\//, '')
  if (current === target.replace(/^\//, '')) return
  Taro.reLaunch({ url: target })
}

export function goSub(url: string): void {
  Taro.navigateTo({ url })
}

export function goBack(fallback: MainTab = 'training'): void {
  try {
    const pages = Taro.getCurrentPages?.() ?? []
    if (pages.length > 1) {
      Taro.navigateBack({ delta: 1 })
      return
    }
  } catch {
    // ignore
  }
  goTab(fallback)
}
