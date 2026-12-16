import { useEffect, useState } from 'react'
import Taro, { useDidShow } from '@tarojs/taro'
import { View, Text, Button, Input, ScrollView } from '@tarojs/components'
import type { ChatCard, ChatMessage, DailyCheckinDraft, FeedItem, LibraryImportProposal } from '../../core/domain/schema'
import { GOAL_LABELS, LEVEL_LABELS, PAIN_AREA_LABELS } from '../../core/constants'
import { useAppStore } from '../../store/app'
import { PageHeader } from '../../components/PageHeader'
import { TopNav } from '../../components/TopNav'
import { RichText } from '../../components/RichText'
import { goSub, goTab } from '../../utils/navigation'
import { formatDateTime } from '../../utils/format'

const QUICK_QUESTIONS = [
  '帮我制定一个训练计划',
  '记录今天的打卡',
  '今天有什么 V2 攀岩视频',
  '挂脚是什么',
  '为什么这周这样调整',
]

const WELCOME_CHIPS = [
  '帮我制定一个训练计划',
  '记录今天的打卡',
  '今天有什么 V2 攀岩视频',
  '导入小红书/抖音动作',
  '挂脚是什么',
]

function openExternal(url: string) {
  if (Taro.getEnv() === Taro.ENV_TYPE.WEB && typeof window !== 'undefined') {
    window.open(url, '_blank')
    return
  }
  Taro.setClipboardData({ data: url })
  Taro.showToast({ title: '链接已复制', icon: 'none' })
}

function draftSummary(draft: DailyCheckinDraft): string {
  const parts: string[] = [draft.trained ? `训练 ${draft.completedSessions} 次` : '休息/未训练']
  if (draft.avgRpe != null && draft.trained) parts.push(`主观用力 ${draft.avgRpe}`)
  if (draft.painMax > 0) {
    parts.push(`疼痛 ${draft.painMax}/10${draft.painLocation !== 'none' ? `（${PAIN_AREA_LABELS[draft.painLocation]}）` : ''}`)
  } else {
    parts.push('无痛')
  }
  if (draft.sleepHours != null) parts.push(`睡眠 ${draft.sleepHours}h`)
  return parts.join(' · ')
}

function CardBlock({ card, onSend }: { card: ChatCard; onSend: (text: string) => void }) {
  const data = (card.data ?? {}) as any
  const actions = (content: string, toastTitle?: string) => {
    Taro.showToast({ title: toastTitle ?? content, icon: 'none' })
  }

  if (card.type === 'slot') {
    const options: string[] = Array.isArray(data.options) ? data.options : []
    return (
      <View className='card-flat'>
        <Text className='small' style={{ fontWeight: 600 }}>{card.title}</Text>
        {card.body ? <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>{card.body}</Text> : null}
        <View className='row wrap' style={{ marginTop: '10px' }}>
          {options.map((option) => (
            <View key={option} className='chip' onClick={() => onSend(option)}>
              {option}
            </View>
          ))}
        </View>
      </View>
    )
  }

  if (card.type === 'plan_preview') {
    const weeks: Array<{ index: number; phase: string; days: number; focus: string[] }> = Array.isArray(data.weeks) ? data.weeks : []
    return (
      <View className='card-flat' style={{ borderColor: 'rgba(255,90,42,.35)' }}>
        <Text className='small' style={{ fontWeight: 700 }}>{card.title}</Text>
        <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>{card.body}</Text>
        <View className='plan-preview-weeks'>
          {weeks.map((week) => (
            <View key={week.index} className='plan-preview-week'>
              <Text className='small' style={{ fontWeight: 700 }}>
                W{String(week.index).padStart(2, '0')} · {week.phase} · {week.days} 练
              </Text>
              <Text className='tiny muted' style={{ display: 'block' }}>
                {week.focus.join(' · ')}
              </Text>
            </View>
          ))}
        </View>
        <View className='chat-card-actions'>
          <Button
            className='btn btn-primary btn-sm'
            onClick={() => {
              const result = useAppStore.getState().confirmPlanDraft()
              if (result.error) actions(result.error)
              else actions('计划已保存', `已保存 v${result.version?.version}`)
            }}
          >
            确认保存计划
          </Button>
          <Button
            className='btn btn-ghost btn-sm'
            onClick={() => {
              useAppStore.getState().cancelPlanDraft()
              actions('已取消计划草稿')
            }}
          >
            取消
          </Button>
        </View>
      </View>
    )
  }

  if (card.type === 'checkin_preview') {
    const draft: DailyCheckinDraft | undefined = data.draft
    const saved = Boolean(data.saved)
    const ready = Boolean(data.ready)
    return (
      <View className='card-flat' style={{ borderColor: saved ? 'rgba(126,226,168,.35)' : 'rgba(255,90,42,.3)' }}>
        <Text className='small' style={{ fontWeight: 700 }}>{card.title}</Text>
        {draft ? (
          <Text className='tiny' style={{ display: 'block', marginTop: '6px' }}>
            {draft.date} · {draftSummary(draft)}
          </Text>
        ) : null}
        {card.body ? <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>{card.body}</Text> : null}
        {!saved && ready ? (
          <View className='chat-card-actions'>
            <Button
              className='btn btn-primary btn-sm'
              onClick={() => {
                const result = useAppStore.getState().confirmPendingCheckin()
                if (result.error) actions(result.error)
                else actions('已保存', '今日打卡已保存')
              }}
            >
              确认保存打卡
            </Button>
            <Button
              className='btn btn-ghost btn-sm'
              onClick={() => {
                useAppStore.getState().cancelPendingCheckin()
                actions('已取消')
              }}
            >
              取消
            </Button>
          </View>
        ) : null}
        {!saved && !ready ? (
          <Text className='tiny muted' style={{ display: 'block', marginTop: '6px' }}>
            请先回答上面的问题，信息完整后再确认保存。
          </Text>
        ) : null}
      </View>
    )
  }

  if (card.type === 'library_candidates') {
    const candidates: LibraryImportProposal['candidates'] = Array.isArray(data.candidates) ? data.candidates : []
    const applied = Boolean(data.applied)
    return (
      <View className='card-flat'>
        <Text className='small' style={{ fontWeight: 700 }}>{card.title}</Text>
        {card.body ? <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>{card.body}</Text> : null}
        {candidates.length > 0 ? (
          <View className='plan-preview-weeks'>
            {candidates.map((item) => (
              <View key={item.id} className='plan-preview-week'>
                <Text className='small' style={{ fontWeight: 700 }}>{item.name}</Text>
                <Text className='tiny muted' style={{ display: 'block', marginTop: '2px' }}>
                  {item.dose.text || `${item.dose.durationMin ?? 10} 分钟`} · {item.cues.slice(0, 2).join('；')}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {!applied && candidates.length > 0 ? (
          <View className='chat-card-actions'>
            <Button
              className='btn btn-primary btn-sm'
              onClick={() => {
                const result = useAppStore.getState().confirmLibraryImport(candidates)
                if (result.error) actions(result.error)
                else actions('已导入', `已导入 ${result.count} 个动作`)
              }}
            >
              确认导入动作库
            </Button>
            <Button
              className='btn btn-ghost btn-sm'
              onClick={() => {
                useAppStore.getState().rejectLibraryImport()
                actions('已取消导入')
              }}
            >
              取消
            </Button>
          </View>
        ) : null}
      </View>
    )
  }

  if (card.type === 'daily_feed') {
    const items: FeedItem[] = Array.isArray(data.items) ? data.items : []
    return (
      <View className='card-flat'>
        <Text className='small' style={{ fontWeight: 700 }}>{card.title}</Text>
        {card.body ? <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>{card.body}</Text> : null}
        <View className='feed-list'>
          {items.map((item) => (
            <View key={item.id} className='feed-item'>
              <Text className='small' style={{ fontWeight: 700 }}>{item.title}</Text>
              <Text className='tiny muted'>
                {item.author ? `${item.author} · ` : ''}
                {item.durationText ? `${item.durationText} · ` : ''}
                {item.source}
                {item.isFallback ? ' · 兜底搜索入口' : ''}
              </Text>
              {item.description ? (
                <Text className='tiny muted'>{item.description.slice(0, 100)}</Text>
              ) : null}
              <View className='chat-card-actions'>
                <Button className='btn btn-ghost btn-sm' onClick={() => openExternal(item.url)}>
                  打开链接
                </Button>
                <Button
                  className='btn btn-ghost btn-sm'
                  onClick={() => {
                    Taro.setClipboardData({ data: item.url })
                    Taro.showToast({ title: '链接已复制', icon: 'none' })
                  }}
                >
                  复制链接
                </Button>
              </View>
            </View>
          ))}
        </View>
      </View>
    )
  }

  if (card.type === 'safety') {
    return (
      <View className='card-flat' style={{ borderColor: 'rgba(255,92,92,.35)', background: 'rgba(255,92,92,.06)' }}>
        <Text className='small' style={{ color: '#ff8f8f', fontWeight: 700 }}>{card.title}</Text>
        <Text className='tiny' style={{ display: 'block', marginTop: '4px', color: '#d8a5a0' }}>{card.body}</Text>
      </View>
    )
  }

  return (
    <View className='card-flat'>
      <Text className='small' style={{ fontWeight: 600 }}>{card.title}</Text>
      {card.body ? (
        <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>{card.body}</Text>
      ) : null}
      {card.type === 'proposal' ? (
        <Button className='btn btn-primary btn-sm' style={{ marginTop: '10px' }} onClick={() => goTab('training')}>
          去训练页确认
        </Button>
      ) : null}
      {card.type === 'decision' || card.type === 'plan' ? (
        <Button className='btn btn-ghost btn-sm' style={{ marginTop: '10px' }} onClick={() => goTab('training')}>
          查看训练计划
        </Button>
      ) : null}
    </View>
  )
}

function MessageBubble({ message, onSend }: { message: ChatMessage; onSend: (text: string) => void }) {
  const isUser = message.role === 'user'
  return (
    <View id={`msg-${message.id}`} style={{ marginBottom: '16px' }}>
      <View className={`bubble ${isUser ? 'bubble-user' : 'bubble-assistant'}`}>
        {isUser ? message.content : <RichText text={message.content} />}
      </View>
      {!isUser && message.toolTrace.length > 0 ? (
        <View className='row wrap' style={{ marginTop: '8px' }}>
          {message.toolTrace.map((trace, index) => (
            <Text key={`${trace.tool}-${index}`} className='tag'>
              {trace.status === 'ok' ? '✓ ' : '! '}
              {trace.label}
            </Text>
          ))}
        </View>
      ) : null}
      {!isUser && message.cards.length > 0 ? (
        <View style={{ marginTop: '10px' }}>
          {message.cards.map((card, index) => (
            <View key={`${card.type}-${index}`} style={{ marginBottom: '8px' }}>
              <CardBlock card={card} onSend={onSend} />
            </View>
          ))}
        </View>
      ) : null}
      {!isUser && message.sources && message.sources.length > 0 ? (
        <View className='chat-sources'>
          <Text className='tiny muted'>参考来源</Text>
          <View className='source-list'>
            {message.sources.map((source, index) => (
              <View key={source.url} className='source-item' onClick={() => openExternal(source.url)}>
                <Text className='tiny' style={{ fontWeight: 700 }}>
                  [{index + 1}] {source.title}
                </Text>
                <Text className='tiny muted' style={{ display: 'block', marginTop: '2px' }}>
                  {source.source}
                  {source.publishedAt ? ` · ${source.publishedAt}` : ''}
                </Text>
                {source.snippet ? (
                  <Text className='tiny muted' style={{ display: 'block', marginTop: '2px' }}>
                    {source.snippet}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        </View>
      ) : null}
      {!isUser && message.usage && message.usage.totalTokens > 0 ? (
        <View className='usage-footer'>
          <Text>
            本次 {message.usage.totalTokens} tokens · ¥{message.usage.costRmb.toFixed(4)}
          </Text>
        </View>
      ) : null}
      {!isUser ? (
        <Text className='tiny muted' style={{ display: 'block', marginTop: '6px' }}>
          {formatDateTime(message.createdAt)}
        </Text>
      ) : null}
    </View>
  )
}

export default function ChatPage() {
  const hydrated = useAppStore((state) => state.hydrated)
  const profile = useAppStore((state) => state.profile)
  const identity = useAppStore((state) => state.identity)
  const planVersion = useAppStore((state) => state.planVersion)
  const chat = useAppStore((state) => state.chat)
  const settings = useAppStore((state) => state.settings)
  const usageToday = useAppStore((state) => state.usageToday)
  const agentBusy = useAppStore((state) => state.agentBusy)
  const agentProgress = useAppStore((state) => state.agentProgress)
  const error = useAppStore((state) => state.error)
  const sendMessage = useAppStore((state) => state.sendMessage)
  const refresh = useAppStore((state) => state.refresh)

  const [input, setInput] = useState('')
  const [scrollTo, setScrollTo] = useState('')

  useDidShow(() => {
    refresh()
  })

  useEffect(() => {
    if (chat.length > 0) {
      setScrollTo(`msg-${chat[chat.length - 1].id}`)
    }
  }, [chat.length, agentBusy])

  const providerConfigured = Boolean(
    settings.bffUrl?.trim() || settings.llm.apiKey?.trim() || settings.llm.proxyUrl?.trim(),
  )
  const lastProgress = agentProgress[agentProgress.length - 1]
  const nickname = identity?.nickname?.trim() || profile?.nickname?.trim() || ''
  const subtitle = profile
    ? `${GOAL_LABELS[profile.goal]} · ${LEVEL_LABELS[profile.level]} · ${
        planVersion ? `计划 v${planVersion.version}` : '暂无计划'
      }`
    : nickname
      ? `${nickname}，和我聊聊目标与训练条件，我来帮你制定计划`
      : '和我聊聊目标与训练条件，我来帮你制定计划'

  const send = async (text?: string) => {
    const value = (text ?? input).trim()
    if (!value || agentBusy) return
    setInput('')
    await sendMessage(value)
  }

  const clearChat = () => {
    Taro.showModal({
      title: '清空对话？',
      content: '只清空聊天记录与对话状态，不影响计划、打卡与版本。',
      success: (res) => {
        if (res.confirm) {
          useAppStore.getState().clearChat()
          Taro.showToast({ title: '已清空', icon: 'none' })
        }
      },
    })
  }

  if (!hydrated) {
    return (
      <View>
        <TopNav active='chat' />
        <View className='page'>
          <Text className='muted'>正在读取本地数据…</Text>
        </View>
      </View>
    )
  }

  return (
    <View>
      <TopNav active='chat' version={planVersion?.version} />
      <View className='page chat-page'>
        <PageHeader
          title='对话'
          subtitle={subtitle}
          right={
            <View className='row'>
              <Button className='btn btn-ghost btn-sm' onClick={clearChat}>
                清空
              </Button>
            </View>
          }
        />

        {!providerConfigured ? (
          <View className='card-flat' style={{ borderColor: 'rgba(255,209,102,.28)', background: 'rgba(255,209,102,.05)' }}>
            <Text className='small' style={{ color: '#ffd166' }}>
              还没有配置模型服务
            </Text>
            <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>
              配置后端 BFF 或模型密钥后可以进行联网问答与更智能的对话；计划槽位收集、每日打卡和每日 V2 视频仍可在本地使用。
            </Text>
            <Button
              className='btn btn-primary btn-sm'
              style={{ marginTop: '10px' }}
              onClick={() => goSub('/pages/settings/index')}
            >
              去设置
            </Button>
          </View>
        ) : null}

        {error ? (
          <View className='card-flat' style={{ borderColor: 'rgba(255,92,92,.3)' }}>
            <Text className='tiny' style={{ color: '#ff8f8f' }}>{error}</Text>
          </View>
        ) : null}

        <ScrollView scrollY scrollIntoView={scrollTo} className='chat-scroll'>
          {chat.length === 0 ? (
            <View className='card' style={{ marginTop: '8px' }}>
              <Text className='h2'>{nickname ? `${nickname}，你好` : '你好，我是岩伴'}</Text>
              <Text className='muted small' style={{ display: 'block', marginTop: '10px' }}>
                {nickname ? '我是岩伴，一个中文攀岩训练 Agent。我可以：' : '我是一个中文攀岩训练 Agent。我可以：'}
              </Text>
              <Text className='small' style={{ display: 'block', marginTop: '8px', lineHeight: 1.7 }}>
                - 通过对话收集你的信息，生成 4–12 周训练计划{'\n'}
                - 每天记录一次打卡，并自动汇总成周评估{'\n'}
                - 根据打卡与状态调整计划，敏感变更由你确认{'\n'}
                - 查询动作库、回答攀岩问题，必要时联网搜索{'\n'}
                - 解析小红书/抖音链接，把动作加入本地动作库
              </Text>
              <Text className='tiny muted' style={{ display: 'block', marginTop: '12px' }}>
                直接说「帮我制定一个自重训练计划」或「记录今天的打卡」就可以开始。第一次使用需要同意：本应用是训练辅助工具，不提供医疗诊断。
              </Text>
              <View className='row wrap' style={{ marginTop: '14px' }}>
                {WELCOME_CHIPS.map((question) => (
                  <View key={question} className='chip' onClick={() => send(question)}>
                    {question}
                  </View>
                ))}
              </View>
              <View style={{ marginTop: '10px' }}>
                <Button
                  className='btn btn-ghost btn-sm'
                  onClick={() => goSub('/pages/onboarding/index')}
                >
                  手动填写完整档案
                </Button>
              </View>
            </View>
          ) : (
            chat.map((message) => (
              <MessageBubble key={message.id} message={message} onSend={send} />
            ))
          )}

          {agentBusy ? (
            <View className='card-flat'>
              <View className='progress-line'>
                <View className='dot' />
                <Text>
                  {lastProgress?.status === 'tool_running'
                    ? `正在${lastProgress.label ?? '调用工具'}…`
                    : lastProgress?.status === 'thinking'
                      ? '岩伴正在思考…'
                      : '正在整理回答…'}
                </Text>
              </View>
              {agentProgress
                .filter((event) => event.status === 'tool_ok' || event.status === 'tool_error')
                .slice(-4)
                .map((event, index) => (
                  <Text key={`${event.tool}-${index}`} className='tiny muted' style={{ display: 'block' }}>
                    {event.status === 'tool_ok' ? '✓' : '!'} {event.label}
                    {event.detail ? ` · ${event.detail}` : ''}
                  </Text>
                ))}
            </View>
          ) : null}
        </ScrollView>

        {chat.length > 0 ? (
          <View className='row wrap chat-quick'>
            {QUICK_QUESTIONS.slice(0, 3).map((question) => (
              <View
                key={question}
                className='chip'
                onClick={() => send(question)}
                style={{ opacity: agentBusy ? 0.5 : 1 }}
              >
                {question}
              </View>
            ))}
          </View>
        ) : null}

        <View className='card chat-composer' style={{ padding: '14px' }}>
          <View className='row'>
            <Input
              className='input flex1'
              value={input}
              disabled={agentBusy}
              confirmType='send'
              placeholder='和岩伴聊聊：今天练了… / 帮我制定计划 / 粘贴链接'
              onInput={(event: any) => setInput(event.detail.value)}
              onConfirm={() => send()}
              style={{ marginRight: '12px' }}
            />
            <Button
              className='btn btn-primary btn-sm'
              disabled={agentBusy || !input.trim()}
              onClick={() => send()}
            >
              发送
            </Button>
          </View>
          <View className='usage-footer'>
            <Text>
              今日额度 ¥{usageToday.budgetRmb.toFixed(2)} · 已用 ¥{usageToday.costRmb.toFixed(4)} · 剩余 ¥
              {usageToday.remainingRmb.toFixed(4)}
            </Text>
            {usageToday.budgetExceeded ? <Text className='over'>今日预算已用尽</Text> : null}
          </View>
          <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>
            计划与动作库变更必须由你确认；本应用不做医疗诊断。
          </Text>
        </View>
      </View>
    </View>
  )
}
