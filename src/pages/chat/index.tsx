import { useEffect, useState } from 'react'
import Taro, { useDidShow } from '@tarojs/taro'
import { View, Text, Button, Input, ScrollView } from '@tarojs/components'
import type { ChatCard, ChatMessage } from '../../core/domain/schema'
import { GOAL_LABELS, LEVEL_LABELS } from '../../core/constants'
import { useAppStore } from '../../store/app'
import { PageHeader } from '../../components/PageHeader'
import { TopNav } from '../../components/TopNav'
import { EmptyState } from '../../components/EmptyState'
import { RichText } from '../../components/RichText'
import { goSub, goTab } from '../../utils/navigation'
import { formatDateTime } from '../../utils/format'

const QUICK_QUESTIONS = [
  '本周怎么练？',
  '帮我评估本周，看看要不要调整计划',
  '我能不能加一次训练？',
  '为什么这次改 / 不改计划？',
  '给我本周的技术重点',
]

function CardBlock({ card }: { card: ChatCard }) {
  if (card.type === 'safety') {
    return (
      <View className='card-flat' style={{ borderColor: 'rgba(255,92,92,.35)', background: 'rgba(255,92,92,.06)' }}>
        <Text className='small' style={{ color: '#ff8f8f', fontWeight: 700 }}>
          {card.title}
        </Text>
        <Text className='tiny' style={{ display: 'block', marginTop: '4px', color: '#d8a5a0' }}>
          {card.body}
        </Text>
      </View>
    )
  }
  return (
    <View className='card-flat'>
      <Text className='small' style={{ fontWeight: 600 }}>
        {card.title}
      </Text>
      {card.body ? (
        <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>
          {card.body}
        </Text>
      ) : null}
      {card.type === 'proposal' ? (
        <Button
          className='btn btn-primary btn-sm'
          style={{ marginTop: '10px' }}
          onClick={() => goTab('plan')}
        >
          去计划页确认
        </Button>
      ) : null}
      {card.type === 'decision' ? (
        <Button
          className='btn btn-ghost btn-sm'
          style={{ marginTop: '10px' }}
          onClick={() => goTab('plan')}
        >
          查看计划
        </Button>
      ) : null}
    </View>
  )
}

function MessageBubble({ message }: { message: ChatMessage }) {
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
            <CardBlock key={`${card.type}-${index}`} card={card} />
          ))}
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
  const planVersion = useAppStore((state) => state.planVersion)
  const chat = useAppStore((state) => state.chat)
  const settings = useAppStore((state) => state.settings)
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

  const keyConfigured = Boolean(settings.llm.apiKey?.trim() || settings.llm.proxyUrl?.trim())
  const lastProgress = agentProgress[agentProgress.length - 1]

  const send = async (text?: string) => {
    const value = (text ?? input).trim()
    if (!value || agentBusy) return
    setInput('')
    await sendMessage(value)
  }

  const clearChat = () => {
    Taro.showModal({
      title: '清空对话？',
      content: '只清空聊天记录，不影响计划、打卡与版本。',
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

  if (!profile) {
    return (
      <View>
        <TopNav active='chat' />
        <View className='page'>
          <PageHeader title='智能教练' subtitle='先建档，再开始' />
          <EmptyState
            title='还没有训练档案'
            desc='完成建档后，岩伴才能结合你的目标、器械和恢复情况给建议。'
            actionText='去建档'
            onAction={() => Taro.navigateTo({ url: '/pages/onboarding/index' })}
          />
        </View>
      </View>
    )
  }

  return (
    <View>
      <TopNav active='chat' version={planVersion?.version} />
      <View className='page chat-page'>
      <PageHeader
        title='智能教练'
        subtitle={`${GOAL_LABELS[profile.goal]} · ${LEVEL_LABELS[profile.level]} · ${
          planVersion ? `计划 v${planVersion.version}` : '暂无计划'
        }`}
        right={
          <View className='row'>
            <Button className='btn btn-ghost btn-sm' onClick={clearChat}>
              清空
            </Button>
          </View>
        }
      />

      {!keyConfigured ? (
        <View className='card-flat' style={{ borderColor: 'rgba(255,209,102,.28)', background: 'rgba(255,209,102,.05)' }}>
          <Text className='small' style={{ color: '#ffd166' }}>
            还没有配置模型密钥
          </Text>
          <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>
            对话需要模型服务。打卡、周评估和版本管理可以离线使用；也可以填写自己的密钥。
          </Text>
          <Button
            className='btn btn-primary btn-sm'
            style={{ marginTop: '10px' }}
            onClick={() => goSub('/pages/settings/index')}
          >
            填写模型密钥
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
            <Text className='h2'>我是岩伴</Text>
            <Text className='muted small' style={{ display: 'block', marginTop: '10px' }}>
              我可以解释本周计划、根据打卡判断该不该调整、查动作要领，也可以帮你记录长期偏好。
              计划变更会先给你一份变更预览，由你确认后才生效。
            </Text>
            <View className='row wrap' style={{ marginTop: '16px' }}>
              {QUICK_QUESTIONS.map((question) => (
                <View
                  key={question}
                  className='chip'
                  onClick={() => send(question)}
                >
                  {question}
                </View>
              ))}
            </View>
          </View>
        ) : (
          chat.map((message) => <MessageBubble key={message.id} message={message} />)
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
            placeholder='问岩伴：本周怎么练？'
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
        <Text className='tiny muted' style={{ display: 'block', marginTop: '8px' }}>
          计划变更必须由你在计划页确认；本应用不做医疗诊断。
        </Text>
      </View>
      </View>
    </View>
  )
}
