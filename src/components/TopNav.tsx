import { useEffect, useState } from 'react'
import Taro from '@tarojs/taro'
import { View, Text } from '@tarojs/components'
import { goBack, goSub, goTab, type MainTab } from '../utils/navigation'
import { useAppStore } from '../store/app'

interface TopNavProps {
  active?: MainTab
  title?: string
  back?: boolean
  version?: string | number
  showSettings?: boolean
  showTabs?: boolean
}

const TABS: { key: MainTab; label: string }[] = [
  { key: 'chat', label: '对话' },
  { key: 'training', label: '训练' },
]

export function TopNav({
  active,
  title,
  back = false,
  version,
  showSettings = true,
  showTabs,
}: TopNavProps) {
  const [statusBarHeight, setStatusBarHeight] = useState(0)
  const [capsuleInset, setCapsuleInset] = useState(0)
  const tabsVisible = showTabs ?? Boolean(active)
  const settings = useAppStore((state) => state.settings)
  const llm = settings.llm
  const llmReady = Boolean(settings.bffUrl?.trim() || llm.apiKey?.trim() || llm.proxyUrl?.trim())

  useEffect(() => {
    try {
      const info = (Taro as any).getWindowInfo?.() ?? Taro.getSystemInfoSync()
      setStatusBarHeight(info?.statusBarHeight ?? 0)
      if (process.env.TARO_ENV === 'weapp') {
        const rect = (Taro as any).getMenuButtonBoundingClientRect?.()
        const width = info?.windowWidth ?? 0
        if (rect?.left && width) {
          setCapsuleInset(Math.max(0, width - rect.left + 8))
        }
      }
    } catch {
      setStatusBarHeight(0)
    }
  }, [])

  return (
    <View className='topnav' style={{ paddingTop: `${statusBarHeight + 8}px` }}>
      <View
        className='topnav-inner'
        style={capsuleInset ? { paddingRight: `${capsuleInset}px` } : undefined}
      >
        <View className='topnav-left'>
          {back ? (
            <View className='nav-back' onClick={() => goBack()}>
              <Text>‹</Text>
            </View>
          ) : null}
          <View className='brand' onClick={() => goTab('chat')}>
            <View className='brand-mark'>岩</View>
            <View className='brand-text'>
              <Text className='brand-name'>岩伴</Text>
              <Text className='brand-sub'>攀岩训练助手</Text>
            </View>
          </View>
        </View>

        {tabsVisible ? (
          <View className='nav-tabs'>
            {TABS.map((tab) => (
              <View
                key={tab.key}
                className={`nav-tab ${active === tab.key ? 'active' : ''}`}
                onClick={() => goTab(tab.key)}
              >
                {tab.label}
              </View>
            ))}
          </View>
        ) : (
          <View className='subpage-title'>
            <Text>{title ?? ''}</Text>
          </View>
        )}

        <View className='topnav-right'>
          {version != null ? <Text className='nav-version'>v{version}</Text> : null}
          <View
            className={`ai-status ${llmReady ? '' : 'off'}`}
            onClick={() => goSub('/pages/settings/index')}
          >
            <View className='ai-dot' />
            <Text>{llmReady ? '模型已连接' : '模型未配置'}</Text>
          </View>
          {showSettings ? (
            <View className='icon-btn' onClick={() => goSub('/pages/settings/index')}>
              <Text>⚙</Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  )
}
