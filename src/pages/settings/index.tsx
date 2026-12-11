import { useEffect, useState } from 'react'
import Taro, { useDidShow } from '@tarojs/taro'
import { View, Text, Button, Input } from '@tarojs/components'
import { APP_NAME, GOAL_LABELS, LEVEL_LABELS } from '../../core/constants'
import { useAppStore } from '../../store/app'
import { repos } from '../../services/instance'
import { TopNav } from '../../components/TopNav'
import { goTab } from '../../utils/navigation'

export default function SettingsPage() {
  const settings = useAppStore((state) => state.settings)
  const profile = useAppStore((state) => state.profile)
  const memory = useAppStore((state) => state.memory)
  const refresh = useAppStore((state) => state.refresh)
  const saveSettings = useAppStore((state) => state.saveSettings)
  const testConnection = useAppStore((state) => state.testConnection)
  const loadDemo = useAppStore((state) => state.loadDemo)
  const exportData = useAppStore((state) => state.exportData)
  const clearData = useAppStore((state) => state.clearData)

  const [baseURL, setBaseURL] = useState(settings.llm.baseURL)
  const [model, setModel] = useState(settings.llm.model)
  const [apiKey, setApiKey] = useState(settings.llm.apiKey)
  const [proxyUrl, setProxyUrl] = useState(settings.llm.proxyUrl)
  const [testing, setTesting] = useState(false)
  const [busy, setBusy] = useState(false)

  useDidShow(() => {
    refresh()
  })

  useEffect(() => {
    setBaseURL(settings.llm.baseURL)
    setModel(settings.llm.model)
    setApiKey(settings.llm.apiKey)
    setProxyUrl(settings.llm.proxyUrl)
  }, [settings.llm.baseURL, settings.llm.model, settings.llm.apiKey, settings.llm.proxyUrl])

  const saveLlm = () => {
    saveSettings({
      ...settings,
      llm: {
        ...settings.llm,
        baseURL: baseURL.trim(),
        model: model.trim(),
        apiKey: apiKey.trim(),
        proxyUrl: proxyUrl.trim(),
      },
    })
    Taro.showToast({ title: '已保存', icon: 'none' })
  }

  const runTest = async () => {
    saveLlm()
    setTesting(true)
    const result = await testConnection()
    setTesting(false)
    Taro.showModal({
      title: result.ok ? '连接成功' : '连接失败',
      content: result.message,
      showCancel: false,
    })
  }

  const resetLlm = () => {
    Taro.showModal({
      title: '恢复默认 模型配置？',
      content: '会清空本地保存的密钥覆盖值，保留构建时默认配置。',
      success: (res) => {
        if (!res.confirm) return
        const next = {
          ...settings,
          llm: {
            ...settings.llm,
            baseURL: 'https://api.deepseek.com/v1',
            model: 'deepseek-chat',
            apiKey: '',
            proxyUrl: '',
          },
        }
        saveSettings(next)
        Taro.showToast({ title: '已恢复默认', icon: 'none' })
      },
    })
  }

  const confirmDemo = () => {
    Taro.showModal({
      title: '载入 4 周演示数据？',
      content: '会清空当前的计划、打卡和决策，写入 W1–W4 演示剧本：hold → deload → ramp 80% → ramp 90%。',
      confirmText: '载入',
      confirmColor: '#ff5a2a',
      success: (res) => {
        if (!res.confirm) return
        setBusy(true)
        try {
          loadDemo()
          Taro.showToast({ title: '演示数据已载入', icon: 'none' })
          setTimeout(() => goTab('plan'), 300)
        } catch (error) {
          Taro.showToast({
            title: error instanceof Error ? error.message.slice(0, 28) : '载入失败',
            icon: 'none',
          })
        } finally {
          setBusy(false)
        }
      },
    })
  }

  const doExport = async () => {
    try {
      const target = await exportData()
      Taro.showToast({
        title: target === 'download' ? '导出文件已下载' : '数据已复制到剪贴板',
        icon: 'none',
      })
    } catch (error) {
      Taro.showToast({
        title: error instanceof Error ? error.message.slice(0, 28) : '导出失败',
        icon: 'none',
      })
    }
  }

  const confirmClear = () => {
    Taro.showModal({
      title: '清空全部训练数据？',
      content: '会删除画像、计划版本、打卡、决策、记忆和对话。模型设置会保留。此操作不可撤销。',
      confirmText: '清空',
      confirmColor: '#ff5c5c',
      success: (res) => {
        if (!res.confirm) return
        clearData(false)
        Taro.showToast({ title: '已清空', icon: 'none' })
        setTimeout(() => Taro.reLaunch({ url: '/pages/onboarding/index' }), 300)
      },
    })
  }

  const clearMemory = () => {
    Taro.showModal({
      title: '清空长期记忆？',
      content: '只清空助手记住的偏好/身体反应，不影响打卡和计划。',
      success: (res) => {
        if (!res.confirm) return
        repos.memory.clear()
        refresh()
        Taro.showToast({ title: '记忆已清空', icon: 'none' })
      },
    })
  }

  const clearChat = () => {
    Taro.showModal({
      title: '清空对话？',
      content: '只删除聊天记录。',
      success: (res) => {
        if (!res.confirm) return
        useAppStore.getState().clearChat()
        Taro.showToast({ title: '已清空', icon: 'none' })
      },
    })
  }

  return (
    <View>
      <TopNav title='设置' back showTabs={false} showSettings={false} />
      <View className='page'>

      <View className='card'>
        <Text className='h3'>模型接入</Text>
        <Text className='tiny muted' style={{ display: 'block', marginTop: '6px' }}>
          支持兼容主流大模型的接口。默认 DeepSeek；也可以填其他兼容服务或你自己的代理。
        </Text>

        <View className='field' style={{ marginTop: '16px' }}>
          <Text className='label'>接口地址</Text>
          <Input className='input' value={baseURL} onInput={(event: any) => setBaseURL(event.detail.value)} placeholder='https://api.deepseek.com/v1' />
        </View>
        <View className='field'>
          <Text className='label'>模型</Text>
          <Input className='input' value={model} onInput={(event: any) => setModel(event.detail.value)} placeholder='deepseek-chat' />
        </View>
        <View className='field'>
          <Text className='label'>接口密钥</Text>
          <Input
            className='input'
            password
            value={apiKey}
            onInput={(event: any) => setApiKey(event.detail.value)}
            placeholder='sk-...（只保存在本机）'
          />
        </View>
        <View className='field'>
          <Text className='label'>代理地址（可选）</Text>
          <Input className='input' value={proxyUrl} onInput={(event: any) => setProxyUrl(event.detail.value)} placeholder='https://你的代理/chat/completions' />
        </View>

        <View className='card-flat' style={{ background: 'rgba(255,209,102,.06)', borderColor: 'rgba(255,209,102,.22)' }}>
          <Text className='tiny' style={{ color: '#ffd166' }}>
            纯前端演示中，密钥会保存在本机，构建时注入的密钥也会进入产物。请使用低额度密钥，
            不要把真实 Key 提交到代码仓库；上线前轮换。
          </Text>
        </View>

        <View className='row wrap' style={{ marginTop: '14px' }}>
          <Button className='btn btn-primary btn-sm' style={{ marginRight: '12px' }} onClick={saveLlm}>
            保存
          </Button>
          <Button className='btn btn-ghost btn-sm' style={{ marginRight: '12px' }} disabled={testing} onClick={runTest}>
            {testing ? '测试中…' : '测试连接'}
          </Button>
          <Button className='btn btn-ghost btn-sm' onClick={resetLlm}>
            恢复默认
          </Button>
        </View>
      </View>

      <View className='card'>
        <View className='between'>
          <View className='col'>
            <Text className='h3'>训练档案</Text>
            {profile ? (
              <Text className='muted small' style={{ marginTop: '4px' }}>
                {profile.nickname} · {GOAL_LABELS[profile.goal]} · {LEVEL_LABELS[profile.level]} · 每周{' '}
                {profile.daysPerWeek} 练
              </Text>
            ) : (
              <Text className='muted small'>尚未建档</Text>
            )}
          </View>
          <Button
            className='btn btn-ghost btn-sm'
            onClick={() =>
              Taro.navigateTo({ url: profile ? '/pages/onboarding/index?edit=1' : '/pages/onboarding/index' })
            }
          >
            {profile ? '编辑档案' : '去建档'}
          </Button>
        </View>
      </View>

      <View className='card'>
        <Text className='h3'>演示与数据</Text>
        <Text className='tiny muted' style={{ display: 'block', marginTop: '6px' }}>
          演示剧本会写入 8 周计划和 W1–W4 打卡，并展示 hold / deload / ramp 80% / ramp 90%。
        </Text>
        <View className='row wrap' style={{ marginTop: '14px' }}>
          <Button className='btn btn-primary btn-sm' style={{ marginRight: '12px' }} disabled={busy} onClick={confirmDemo}>
            载入 4 周演示
          </Button>
          <Button className='btn btn-ghost btn-sm' style={{ marginRight: '12px' }} onClick={doExport}>
            导出数据
          </Button>
          <Button className='btn btn-ghost btn-sm' style={{ marginRight: '12px' }} onClick={clearChat}>
            清空对话
          </Button>
          <Button className='btn btn-ghost btn-sm' style={{ marginRight: '12px' }} onClick={clearMemory}>
            清空记忆
          </Button>
          <Button className='btn btn-danger btn-sm' onClick={confirmClear}>
            清空训练数据
          </Button>
        </View>
        <Text className='tiny muted' style={{ display: 'block', marginTop: '10px' }}>
          长期记忆：{memory.athlete.notes.length} 条备注 · {memory.athlete.strengths.length} 条优势 ·{' '}
          {memory.athlete.weaknesses.length} 条弱点
        </Text>
      </View>

      <View className='card'>
        <Text className='h3'>安全边界</Text>
        <Text className='small' style={{ display: 'block', marginTop: '8px' }}>
          岩伴是训练辅助工具，不做医疗诊断，也不提供康复处方。出现锐痛、麻木、夜间痛、外伤或疼痛
          ≥7/10 时，请停止相关动作并寻求专业评估。
        </Text>
        <Text className='tiny muted' style={{ display: 'block', marginTop: '8px' }}>
          所有计划变更都需要你在界面确认；版本不可变，可随时回滚。数据保存在本机，换设备不会自动同步。
        </Text>
      </View>

      <View className='card-flat'>
        <Text className='tiny muted'>
          {APP_NAME} v0.1 · Taro 4.3.3 · React 18 · 计划版本与决策均在本地计算。对话由你配置的模型服务处理。
        </Text>
      </View>
      </View>
    </View>
  )
}
