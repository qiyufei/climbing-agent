import { useEffect } from 'react'
import Taro from '@tarojs/taro'
import { View, Text } from '@tarojs/components'
import { useAppStore } from '../../store/app'
import { goTab } from '../../utils/navigation'

export default function LaunchPage() {
  const hydrate = useAppStore((state) => state.hydrate)
  const hydrated = useAppStore((state) => state.hydrated)
  const profile = useAppStore((state) => state.profile)
  const identity = useAppStore((state) => state.identity)

  useEffect(() => {
    hydrate()
  }, [hydrate])

  useEffect(() => {
    if (!hydrated) return
    // 首次使用先记录一个本地称呼，不创建账号、不依赖后端
    if (!identity && !profile) {
      Taro.reLaunch({ url: '/pages/welcome/index' })
      return
    }
    goTab('chat')
  }, [hydrated, identity, profile])

  return (
    <View className='splash'>
      <View className='splash-mark'>岩</View>
      <Text className='splash-title'>岩伴</Text>
      <Text className='splash-sub'>攀岩训练助手 · 自适应训练回路</Text>
      <View className='card' style={{ marginTop: '40px', width: '100%', maxWidth: '360px' }}>
        <Text className='small muted'>正在读取本地计划与训练记录…</Text>
      </View>
    </View>
  )
}
