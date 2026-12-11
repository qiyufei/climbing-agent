import Taro from '@tarojs/taro'

export type MainTab = 'plan' | 'checkin' | 'chat'

export const MAIN_ROUTES: Record<MainTab, string> = {
  plan: '/pages/plan/index',
  checkin: '/pages/checkin/index',
  chat: '/pages/chat/index',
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

export function goBack(fallback: MainTab = 'plan'): void {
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
