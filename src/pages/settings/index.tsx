import { useEffect, useState } from 'react'
import Taro, { useDidShow } from '@tarojs/taro'
import { View, Text, Button, Input } from '@tarojs/components'
import { APP_NAME, GOAL_LABELS, LEVEL_LABELS } from '../../core/constants'
import { useAppStore } from '../../store/app'
import { appStorage, repos } from '../../services/instance'
import { clearAllStorage } from '../../services/exportService'
import { TopNav } from '../../components/TopNav'
import { goTab } from '../../utils/navigation'

export default function SettingsPage() {
  const settings = useAppStore((state) => state.settings)
  const profile = useAppStore((state) => state.profile)
  const identity = useAppStore((state) => state.identity)
  const memory = useAppStore((state) => state.memory)
  const refresh = useAppStore((state) => state.refresh)
  const saveSettings = useAppStore((state) => state.saveSettings)
  const saveNickname = useAppStore((state) => state.saveNickname)
  const testConnection = useAppStore((state) => state.testConnection)
  const loadDemo = useAppStore((state) => state.loadDemo)
  const exportData = useAppStore((state) => state.exportData)
  const clearData = useAppStore((state) => state.clearData)

  const [baseURL, setBaseURL] = useState(settings.llm.baseURL)
  const [model, setModel] = useState(settings.llm.model)
  const [apiKey, setApiKey] = useState(settings.llm.apiKey)
  const [proxyUrl, setProxyUrl] = useState(settings.llm.proxyUrl)
  const [bffUrl, setBffUrl] = useState(settings.bffUrl ?? '')
  const [nicknameDraft, setNicknameDraft] = useState(identity?.nickname ?? '')
  const [dailyBudget, setDailyBudget] = useState(String(settings.budget?.dailyBudgetRmb ?? 5))
  const [maxSteps, setMaxSteps] = useState(String(settings.budget?.maxSteps ?? 6))
  const [maxSearchCalls, setMaxSearchCalls] = useState(String(settings.budget?.maxSearchCalls ?? 3))
  const [testing, setTesting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [showDirectLlm, setShowDirectLlm] = useState(false)
  const usingBff = bffUrl.trim().length > 0

  useDidShow(() => {
    refresh()
  })

  useEffect(() => {
    setBaseURL(settings.llm.baseURL)
    setModel(settings.llm.model)
    setApiKey(settings.llm.apiKey)
    setProxyUrl(settings.llm.proxyUrl)
    setBffUrl(settings.bffUrl ?? '')
    setNicknameDraft(identity?.nickname ?? '')
    setDailyBudget(String(settings.budget?.dailyBudgetRmb ?? 5))
    setMaxSteps(String(settings.budget?.maxSteps ?? 6))
    setMaxSearchCalls(String(settings.budget?.maxSearchCalls ?? 3))
  }, [
    settings.llm.baseURL,
    settings.llm.model,
    settings.llm.apiKey,
    settings.llm.proxyUrl,
    settings.bffUrl,
    identity?.nickname,
    settings.budget?.dailyBudgetRmb,
    settings.budget?.maxSteps,
    settings.budget?.maxSearchCalls,
  ])

  const saveLlm = () => {
    const budgetNumber = Number(dailyBudget)
    saveSettings({
      ...settings,
      bffUrl: bffUrl.trim(),
      llm: {
        ...settings.llm,
        baseURL: baseURL.trim(),
        model: model.trim(),
        apiKey: apiKey.trim(),
        proxyUrl: proxyUrl.trim(),
      },
      budget: {
        ...settings.budget,
        dailyBudgetRmb: Number.isFinite(budgetNumber) && budgetNumber >= 0 ? budgetNumber : 5,
        maxSteps: Math.max(1, Math.min(12, Number(maxSteps) || 6)),
        maxSearchCalls: Math.max(0, Math.min(10, Number(maxSearchCalls) || 3)),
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
      content: '会清空当前的计划、打卡和决策，写入 W1–W4 演示剧本：维持 → 减量 → 逐步恢复到 80% → 90%。',
      confirmText: '载入',
      confirmColor: '#ff5a2a',
      success: (res) => {
        if (!res.confirm) return
        setBusy(true)
        try {
          loadDemo()
          Taro.showToast({ title: '演示数据已载入', icon: 'none' })
          setTimeout(() => goTab('training'), 300)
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

  const confirmResetAll = () => {
    Taro.showModal({
      title: '清除全部本地缓存？',
      content: '会删除本机保存的档案、计划、打卡、对话、设置和模型密钥，并重新加载应用。此操作不可撤销。',
      confirmText: '全部清除',
      confirmColor: '#ff5c5c',
      success: (res) => {
        if (!res.confirm) return
        clearAllStorage(appStorage)
        clearData(true)
        Taro.reLaunch({ url: '/pages/launch/index' })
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
          <Text className='label'>后端 BFF 地址</Text>
          <Input
            className='input'
            value={bffUrl}
            onInput={(event: any) => setBffUrl(event.detail.value)}
            placeholder='例如 https://your-bff.example.com（为空时使用本地适配）'
          />
          <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>
            配置后端后，LLM、搜索与链接解析都通过 BFF 代理，模型与密钥由服务端统一管理。
          </Text>
        </View>

        {usingBff ? (
          <View className='card-flat' style={{ background: 'rgba(88,214,141,.06)', borderColor: 'rgba(88,214,141,.22)' }}>
            <Text className='tiny' style={{ color: '#58d68d' }}>
              已启用后端代理：模型与 API Key 由后端 server/.env 的 LLM_BASE_URL、LLM_MODEL、LLM_API_KEY 配置，前端无需填写。
            </Text>
          </View>
        ) : (
          <View>
            <View className='card-flat' style={{ background: 'rgba(255,209,102,.06)', borderColor: 'rgba(255,209,102,.22)' }}>
              <Text className='tiny' style={{ color: '#ffd166' }}>
                当前未配置 BFF，将使用本地直连模式。正式使用请填写后端 BFF 地址，避免在客户端保存模型密钥。
              </Text>
            </View>
            <View className='row wrap' style={{ marginTop: '10px' }}>
              <Button className='btn btn-ghost btn-sm' onClick={() => setShowDirectLlm((value) => !value)}>
                {showDirectLlm ? '收起本地直连配置' : '展开本地直连配置（仅调试）'}
              </Button>
            </View>
            {showDirectLlm && (
              <View style={{ marginTop: '12px' }}>
                <View className='field'>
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
              </View>
            )}
          </View>
        )}

        <View className='row' style={{ marginTop: '4px' }}>
          <View className='field flex1' style={{ marginRight: '12px' }}>
            <Text className='label'>单日费用上限（元）</Text>
            <Input
              className='input'
              type='digit'
              value={dailyBudget}
              onInput={(event: any) => setDailyBudget(event.detail.value)}
              placeholder='5'
            />
          </View>
          <View className='field flex1' style={{ marginRight: '12px' }}>
            <Text className='label'>单次最大步数</Text>
            <Input
              className='input'
              type='number'
              value={maxSteps}
              onInput={(event: any) => setMaxSteps(event.detail.value)}
            />
          </View>
          <View className='field flex1'>
            <Text className='label'>单轮搜索上限</Text>
            <Input
              className='input'
              type='number'
              value={maxSearchCalls}
              onInput={(event: any) => setMaxSearchCalls(event.detail.value)}
            />
          </View>
        </View>

        {!usingBff && showDirectLlm && (
          <View className='card-flat' style={{ background: 'rgba(255,209,102,.06)', borderColor: 'rgba(255,209,102,.22)' }}>
            <Text className='tiny' style={{ color: '#ffd166' }}>
              直连模式会把密钥保存在本机或进入构建产物，请仅用于本地调试、使用低额度密钥且不要提交到代码仓库。
            </Text>
          </View>
        )}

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
        <Text className='h3'>本地称呼</Text>
        <Text className='tiny muted' style={{ display: 'block', marginTop: '6px' }}>
          仅保存在本机，用来在对话里称呼你，不会上传到服务器。
        </Text>
        <View className='row' style={{ marginTop: '12px', alignItems: 'center' }}>
          <View className='field flex1' style={{ marginRight: '12px', marginBottom: 0 }}>
            <Input
              className='input'
              value={nicknameDraft}
              maxlength={20}
              placeholder='例如：小岩'
              onInput={(event: any) => setNicknameDraft(event.detail.value)}
            />
          </View>
          <Button
            className='btn btn-ghost btn-sm'
            onClick={() => {
              const result = saveNickname(nicknameDraft)
              if (result.error) Taro.showToast({ title: result.error.slice(0, 28), icon: 'none' })
              else Taro.showToast({ title: '称呼已保存', icon: 'none' })
            }}
          >
            保存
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
          演示剧本会写入 8 周计划和 W1–W4 打卡，并展示维持、减量、逐步恢复到 80% 和 90%。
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
          <Button className='btn btn-danger btn-sm' style={{ marginRight: '12px' }} onClick={confirmClear}>
            清空训练数据
          </Button>
          <Button className='btn btn-danger btn-sm' onClick={confirmResetAll}>
            清除全部本地缓存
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
          {APP_NAME} v0.1 · Taro 4.3.3 · React 18 · 计划版本与决策均在本地计算。对话由{usingBff ? '后端代理的' : '本地配置的'}模型服务处理。
        </Text>
      </View>
      </View>
    </View>
  )
}
