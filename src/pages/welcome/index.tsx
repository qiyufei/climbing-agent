import { useEffect, useState } from 'react'
import Taro from '@tarojs/taro'
import { View, Text, Input, Button } from '@tarojs/components'
import { useAppStore } from '../../store/app'
import { goTab } from '../../utils/navigation'

export default function WelcomePage() {
  const hydrated = useAppStore((state) => state.hydrated)
  const identity = useAppStore((state) => state.identity)
  const saveNickname = useAppStore((state) => state.saveNickname)

  const [nickname, setNickname] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (hydrated && identity) goTab('chat')
  }, [hydrated, identity])

  const submit = () => {
    const value = nickname.trim()
    if (!value) {
      setError('先告诉我怎么称呼你吧')
      Taro.showToast({ title: '请填写称呼', icon: 'none' })
      return
    }
    const result = saveNickname(value)
    if (result.error) {
      setError(result.error)
      return
    }
    setError('')
  }

  return (
    <View className='welcome-page'>
      <View className='welcome-inner'>
        <View className='splash-mark'>岩</View>
        <Text className='welcome-eyebrow'>岩伴 · 中文攀岩训练助手</Text>
        <Text className='welcome-title'>先认识一下，{'\n'}怎么称呼你？</Text>

        <View className='card welcome-card'>
          <Text className='label'>你的称呼</Text>
          <Input
            className='input welcome-input'
            value={nickname}
            maxlength={20}
            focus
            placeholder='例如：小岩'
            onInput={(event: any) => {
              setNickname(event.detail.value)
              if (error) setError('')
            }}
            onConfirm={submit}
          />
          {error ? <Text className='welcome-error'>{error}</Text> : null}
          <Button className='btn btn-primary btn-block' style={{ marginTop: '16px' }} onClick={submit}>
            开始使用岩伴
          </Button>
        </View>

        <Text className='tiny muted welcome-foot'>
          之后可以在「设置」里修改称呼；所有训练数据同样保存在本机。
        </Text>
      </View>
    </View>
  )
}
