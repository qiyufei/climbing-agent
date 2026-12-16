import { IntentSchema, type Intent } from '../../core/domain/schema'
import type { ChatProvider } from '../types'

export interface IntentResult {
  intent: Intent
  confidence: number
  source: 'rule' | 'llm' | 'fallback'
  needClarify?: boolean
}

const LINK_RE = /https?:\/\/[^\s]+/i
const SUPPORTED_LINK_HOSTS = ['xiaohongshu.com', 'xhslink.com', 'douyin.com', 'v.douyin.com']

export function extractUrl(text: string): string | undefined {
  const match = LINK_RE.exec(text)
  return match?.[0]?.replace(/[，。！？、,.)]+$/, '')
}

export function isSupportedImportLink(url: string): boolean {
  const lower = url.toLowerCase()
  return SUPPORTED_LINK_HOSTS.some((host) => lower.includes(host))
}

export function classifyIntentByRules(text: string): IntentResult | null {
  const value = text.trim()
  if (!value) return null

  const url = extractUrl(value)
  if (url && (isSupportedImportLink(url) || /小红书|抖音/.test(value))) {
    return { intent: 'link_import', confidence: 0.98, source: 'rule' }
  }
  if (/(小红书|抖音|链接).{0,8}(导入|提取|解析|动作)|导入.{0,6}(小红书|抖音|动作|链接)/.test(value)) {
    return { intent: 'link_import', confidence: 0.88, source: 'rule' }
  }

  if (/今日.{0,4}视频|每日.{0,4}视频|V2.{0,4}视频|攀岩视频|今日推荐/.test(value)) {
    return { intent: 'daily_feed', confidence: 0.92, source: 'rule' }
  }

  if (/改|调整|换|重新|修改|太累|太轻|太重|加量|减量/.test(value) && /计划|安排/.test(value)) {
    return { intent: 'plan_modify', confidence: 0.9, source: 'rule' }
  }

  if (/(生成|制定|排|做|来).{0,10}计划|训练计划|想练|需要一个计划/.test(value)) {
    return { intent: 'plan_generate', confidence: 0.88, source: 'rule' }
  }

  const checkinLike =
    /(打卡|记录.{0,8}(训练|练|睡眠|疼痛)|今天(练了|完成了|完成|休息|没练|练完)|今日(练了|完成|打卡)|补卡)/.test(
      value,
    )
  if (checkinLike && !/练什么|怎么练|练哪|计划/.test(value)) {
    return { intent: 'checkin_daily', confidence: 0.88, source: 'rule' }
  }

  if (/自重|抗阻|阻力训练|指力训练|力量训练|训练要求/.test(value)) {
    return { intent: 'training_requirement', confidence: 0.8, source: 'rule' }
  }

  if (/为什么.{0,8}(改|调|没改|维持)|进度|复盘|最近练得|这周练得|状态怎么样/.test(value)) {
    return { intent: 'progress_review', confidence: 0.84, source: 'rule' }
  }

  if (/^(你好|嗨|hi|hello|谢谢|帮助|你能做什么|你会什么)/i.test(value)) {
    return { intent: 'smalltalk', confidence: 0.92, source: 'rule' }
  }

  if (/攀岩|抱石|路线|挂脚|指力|脚法|核心|引体|悬挂|训练|肌肉|肩|手腕|手指|膝盖/.test(value)) {
    return { intent: 'climbing_qa', confidence: 0.68, source: 'rule', needClarify: true }
  }

  if (
    /天气|气温|温度|下雨|降雨|空气质量|台风|寒潮|新闻|热搜|实时|股价|汇率|比分|赛程|航班|火车|机票|油价|金价|今天.{0,4}(几号|星期几|日期)|最新.{0,6}(消息|新闻|进展)/.test(
      value,
    )
  ) {
    return { intent: 'general_qa', confidence: 0.9, source: 'rule' }
  }

  return null
}

const INTENTS: Intent[] = IntentSchema.options

export async function classifyIntentWithLlm(
  text: string,
  provider: ChatProvider,
): Promise<IntentResult | null> {
  const prompt = `你是攀岩训练助手的意图分类器。只输出 JSON，不要解释。
可选 intent：
- plan_generate: 生成新训练计划
- plan_modify: 修改/调整/重新生成现有计划
- checkin_daily: 记录今日打卡
- link_import: 导入小红书/抖音链接动作
- climbing_qa: 攀岩术语/技术/训练问答
- general_qa: 与攀岩训练无关的通用问题、实时信息（天气/新闻/汇率/赛程等）、生活常识或知识问答
- training_requirement: 提出自重/抗阻/指力等训练要求
- progress_review: 查看进度/解释决策
- daily_feed: 今日 V2 视频
- smalltalk: 寒暄/帮助
- unknown: 无法判断
路由原则：攀岩/抱石/训练相关的问题优先归为 climbing_qa 或 training_requirement；明确与攀岩训练无关的通用问题（如天气、新闻、实时数据、常识）归为 general_qa；只有完全无法理解时才输出 unknown。
输出格式：{"intent":"...","confidence":0.0}
用户输入：${text.slice(0, 500)}`

  try {
    const response = await provider.chat(
      [{ role: 'user', content: prompt }],
      [],
    )
    const content = response.content ?? ''
    const jsonMatch = /\{[\s\S]*\}/.exec(content)
    if (!jsonMatch) return null
    const parsed = JSON.parse(jsonMatch[0]) as { intent?: string; confidence?: number }
    if (!parsed.intent || !INTENTS.includes(parsed.intent as Intent)) return null
    const confidence = typeof parsed.confidence === 'number' ? parsed.confidence : 0.55
    return {
      intent: parsed.intent as Intent,
      confidence,
      source: 'llm',
      needClarify: confidence < 0.55,
    }
  } catch {
    return null
  }
}

export async function routeIntent(
  text: string,
  provider?: ChatProvider,
): Promise<IntentResult> {
  const rule = classifyIntentByRules(text)
  if (rule && rule.confidence >= 0.65) return rule
  if (provider) {
    const llm = await classifyIntentWithLlm(text, provider)
    if (llm && (!rule || llm.confidence >= rule.confidence)) return llm
  }
  if (rule) return rule
  return { intent: 'unknown', confidence: 0.3, source: 'fallback', needClarify: true }
}
