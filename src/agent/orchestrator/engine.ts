import {
  ExerciseSchema,
  type ChatCard,
  type ChatMessage,
  type ChatUsage,
  type ConversationState,
  type DailyCheckinDraft,
  type Decision,
  type Exercise,
  type Intent,
  type LibraryImportProposal,
  type PendingProposal,
  type Profile,
  type SearchSource,
  type Settings,
  type ToolTrace,
  type UserIdentity,
} from '../../core/domain/schema'
import { EQUIPMENT_LABELS, GOAL_LABELS, LEVEL_LABELS, PHASE_LABELS, QUALITY_LABELS } from '../../core/constants'
import { generatePlan } from '../../core/plan/generator'
import { currentPlanWeek } from '../../core/plan/schedule'
import { queryExercises } from '../../core/library/query'
import { filterSearchResults } from '../../core/search/policy'
import { weekStartOfDate } from '../../core/checkin/daily'
import { formatDate } from '../../core/utils/date'
import { newId } from '../../core/utils/ids'
import type { Repositories } from '../../services/repositories'
import type { BffClient } from '../../services/bffTypes'
import {
  createProposalForDecision,
  evaluateAndRecordWeek,
  regenerateProposal,
} from '../../services/decisionService'
import { effectiveWeeklyCheckins, saveDailyCheckin } from '../../services/dailyCheckinService'
import { buildSkillSystemPrompt } from '../prompt'
import { runAgent } from '../loop'
import { CostGuard } from '../costGuard'
import { LlmError, type ChatProvider } from '../types'
import type { DecisionRecord } from '../../core/versioning/types'
import { skillForIntent } from '../skills/registry'
import { extractUrl, routeIntent } from './intentRouter'
import {
  buildCheckinDraft,
  buildProfileFromSlots,
  checkinQuestions,
  extractCheckinSlots,
  extractProfileSlots,
  extractSlotAnswer,
  mergedPlanSlots,
  missingPlanSlots,
  nextPlanSlotQuestion,
  resolveMentionedDate,
  type CheckinSlots,
} from './slots'

export interface OrchestratorDeps {
  repos: Repositories
  profile?: Profile
  identity?: UserIdentity
  planVersion?: ReturnType<Repositories['plans']['getCurrent']>
  memory: ReturnType<Repositories['memory']['get']>
  decisions: DecisionRecord[]
  state?: ConversationState
  settings: Settings
  bff: BffClient
  history: ChatMessage[]
  now: string
  provider?: ChatProvider
  onProgress?: (event: {
    step: number
    tool?: string
    label?: string
    status: 'thinking' | 'tool_running' | 'tool_ok' | 'tool_error' | 'done'
    detail?: string
  }) => void
}

export interface OrchestratorResult {
  content: string
  cards: ChatCard[]
  intent: Intent
  skill?: string
  sources: SearchSource[]
  usage?: ChatUsage
  toolTrace: ToolTrace[]
  state: ConversationState
}

function freshState(now: string, base?: ConversationState): ConversationState {
  return {
    activeSkill: base?.activeSkill,
    lastIntent: base?.lastIntent,
    slots: { ...(base?.slots ?? {}) },
    awaiting: base?.awaiting ?? 'none',
    pendingCheckin: base?.pendingCheckin,
    pendingPlanDraftId: base?.pendingPlanDraftId,
    pendingImportId: base?.pendingImportId,
    updatedAt: now,
  }
}

function mergeSources(existing: SearchSource[], incoming: SearchSource[]): SearchSource[] {
  const seen = new Set(existing.map((item) => item.url))
  const merged = [...existing]
  for (const item of incoming) {
    if (!seen.has(item.url)) {
      seen.add(item.url)
      merged.push(item)
    }
  }
  return merged
}

function cardsFromProposal(proposal: PendingProposal): ChatCard[] {
  return [
    {
      type: 'proposal',
      title: '待确认的计划变更',
      body: proposal.summary,
      data: { proposalId: proposal.id, version: proposal.newPlan.version, diffSummary: proposal.diff.summary },
    },
  ]
}

function cardsFromDecision(
  decision: Decision,
  record?: DecisionRecord,
  proposal?: PendingProposal,
): ChatCard[] {
  const cards: ChatCard[] = [
    {
      type: 'decision',
      title: `决策：${decision.action}`,
      body: decision.reason,
      data: {
        decisionId: decision.decision_id,
        action: decision.action,
        confidence: decision.confidence,
        targetWeek: decision.target_week,
        outcome: record?.outcome,
      },
    },
  ]
  if (decision.action === 'escalate') {
    cards.push({
      type: 'safety',
      title: '先停止相关动作',
      body: '出现红旗症状时不要硬练，建议寻求专业评估。本应用不做医疗诊断。',
      data: { decisionId: decision.decision_id },
    })
  }
  if (proposal) cards.push(...cardsFromProposal(proposal))
  return cards
}

function localQaFallback(text: string, profile?: Profile): string {
  const cleaned = text
    .replace(/是什么|什么意思|怎么做|怎么练|如何|请问|告诉我|介绍一下|攀岩的|攀岩/g, '')
    .replace(/[？?。！!，,]/g, '')
    .trim()
    .slice(0, 12)
  void profile
  let items = queryExercises({
    keyword: cleaned || text.slice(0, 30),
    limit: 5,
  })
  if (items.length === 0) {
    items = queryExercises({
      keyword: text.slice(0, 30),
      limit: 5,
    })
  }
  if (items.length > 0) {
    return `当前未配置模型服务，先从动作库为你找到这些相关内容：\n${items
      .map((item) => `- **${item.name}**：${item.cues.slice(0, 2).join('；') || '参考动作详情'}`)
      .join('\n')}\n\n配置后端 BFF 或模型密钥后可以获得更完整的回答与联网搜索。`
  }
  return '当前未配置模型服务，无法生成完整回答。请到设置页填写后端 BFF 地址或模型密钥；动作库、计划与每日打卡仍可离线使用。'
}

function exerciseToCandidate(
  name: string,
  text: string,
  sourceTitle?: string,
): Exercise {
  const safeName = (name || sourceTitle || '导入动作').trim().slice(0, 24) || '导入动作'
  return ExerciseSchema.parse({
    id: `user.import.${Date.now().toString(36)}`,
    name: safeName,
    aliases: [],
    category: 'technique',
    family: 'technique.user_import',
    capability: 'technique',
    pattern: 'user_import',
    role: 'main',
    quality: 'skill',
    intensity: 'moderate',
    equipment: ['none'],
    level: 1,
    dose: { durationMin: 10, text: '按原内容控制时长，先低速练习' },
    cues: [text.slice(0, 180)],
    progression: '动作稳定后增加次数或难度',
    regression: '先低速分解练习',
    contraindications: [],
    avoidIf: [],
    media: [],
    source: '用户导入',
    evidenceLevel: 'common_practice',
    searchKeyword: `${safeName} 攀岩 教学`,
  })
}

async function extractCandidatesWithLlm(
  text: string,
  provider: ChatProvider,
): Promise<Exercise[]> {
  const prompt = `你是攀岩动作库编辑。请从下面的分享文案中提取可训练的动作，输出 JSON 数组，不要输出解释或 Markdown。
每个对象字段必须符合：
{"id":"user.import.<slug>","name":"中文动作名","aliases":[],"category":"warmup|technique|strength|endurance|mobility|recovery","family":"family.id","capability":"technique|finger_strength|pull_strength|push_strength|core_strength|lower_body|endurance|mobility|recovery|antagonist|general_warmup|mental","pattern":"动作模式","role":"warmup|main|accessory|cooldown","quality":"warmup|skill|aerobic_capacity|max_strength|power|power_endurance|strength_endurance|core|antagonist|mobility|recovery|mental","intensity":"easy|moderate|hard|max","equipment":["none"|"wall"|"boulder"|"hangboard"|"pullup_bar"|"dumbbell"|"bands"|...],"level":1|2|3,"dose":{"durationMin":10,"text":"剂量说明"},"cues":["要领1","要领2"],"progression":"进阶","regression":"退阶","contraindications":[],"avoidIf":[]}
只提取文案明确提到的动作；如果文案没有可训练动作，返回 []。
文案：${text.slice(0, 2000)}`

  const response = await provider.chat([{ role: 'user', content: prompt }], [])
  const content = response.content ?? ''
  const match = /\[[\s\S]*\]/.exec(content)
  if (!match) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(match[0])
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const candidates: Exercise[] = []
  for (const raw of parsed) {
    try {
      const candidate = ExerciseSchema.parse({
        source: '用户导入',
        evidenceLevel: 'common_practice',
        media: [],
        ...(raw as Record<string, unknown>),
      })
      candidates.push(candidate)
    } catch {
      // 忽略不合法的候选，保留其他动作
    }
  }
  return candidates
}

function mergeCheckinAnswer(previous: CheckinSlots, text: string): CheckinSlots {
  const incoming = extractCheckinSlots(text)
  const bareScore = /^\s*(\d+(?:\.\d+)?)\s*分?\s*$/.exec(text)
  if (
    previous.painLocation &&
    previous.painLocation !== 'none' &&
    previous.painMax === undefined &&
    bareScore &&
    !/用力|努力|rpe|强度/i.test(text)
  ) {
    const value = Number(bareScore[1])
    if (value >= 0 && value <= 10) {
      incoming.painMax = Math.round(value)
      delete incoming.avgRpe
    }
  }
  const bareSleep = /^\s*(\d+(?:\.\d+)?)\s*(?:个)?(?:小时|h)\s*$/i.exec(text)
  if (previous.sleepHours === undefined && bareSleep) {
    const hours = Number(bareSleep[1])
    if (hours >= 0 && hours <= 16) {
      incoming.sleepHours = hours
      incoming.lowSleep = hours < 6
    }
  }
  return { ...previous, ...incoming }
}

export async function handleUserMessage(
  deps: OrchestratorDeps,
  text: string,
): Promise<OrchestratorResult> {
  const { repos, settings, bff, now } = deps
  let state = freshState(now, deps.state)
  const sources: SearchSource[] = []
  const baseProvider = deps.provider
  const guard = new CostGuard(repos, settings.budget, now)
  const model = settings.llm.model

  const result = (
    content: string,
    opts: Partial<OrchestratorResult> & { intent?: Intent; state?: ConversationState } = {},
  ): OrchestratorResult => {
    const finalState = { ...(opts.state ?? state), updatedAt: now }
    repos.conversationState.save(finalState)
    return {
      content,
      cards: opts.cards ?? [],
      intent: opts.intent ?? state.lastIntent ?? 'unknown',
      skill: opts.skill ?? finalState.activeSkill,
      sources: opts.sources ?? [],
      usage: opts.usage,
      toolTrace: opts.toolTrace ?? [],
      state: finalState,
    }
  }

  const confirmPendingCheckin = async (): Promise<OrchestratorResult> => {
    const draft = state.pendingCheckin
    if (!draft) {
      return result('当前没有待确认的打卡草稿。', { intent: 'checkin_daily', skill: 'checkin_daily' })
    }
    const saved = saveDailyCheckin(repos, draft, { now, source: 'chat' })
    state = { ...state, pendingCheckin: undefined, awaiting: 'none', slots: { ...state.slots, checkin: undefined } }
    if (!saved.ok) {
      return result(saved.error ?? '打卡保存失败。', { intent: 'checkin_daily', skill: 'checkin_daily' })
    }
    if (saved.duplicate) {
      return result('今天已经打过卡了，每天只能打卡一次；如需修改请到训练页的今日打卡中编辑。', {
        intent: 'checkin_daily',
        skill: 'checkin_daily',
      })
    }
    const cards: ChatCard[] = [
      {
        type: 'checkin_preview',
        title: '今日打卡已保存',
        body: `${draft.date} · ${draft.trained ? `训练 ${draft.completedSessions} 次` : '休息'}`,
        data: { saved: true, draft },
      },
    ]
    const weekStart = weekStartOfDate(draft.date)
    try {
      const evaluated = evaluateAndRecordWeek(repos, weekStart, { now, model })
      if (evaluated.decision.action === 'adjust' || evaluated.decision.action === 'deload') {
        let proposal: PendingProposal | undefined
        try {
          proposal = createProposalForDecision(repos, evaluated.decision.decision_id, { now })
        } catch {
          proposal = undefined
        }
        cards.push(...cardsFromDecision(evaluated.decision, evaluated.record, proposal))
      } else {
        cards.push(...cardsFromDecision(evaluated.decision, evaluated.record))
      }
      return result('今日打卡已保存，并已完成本周评估。', {
        intent: 'checkin_daily',
        skill: 'checkin_daily',
        cards,
      })
    } catch {
      return result('今日打卡已保存。当前周还没有可评估的计划或计划周范围不匹配。', {
        intent: 'checkin_daily',
        skill: 'checkin_daily',
        cards,
      })
    }
  }

  const continuePlanSlots = async (incomingText: string): Promise<OrchestratorResult> => {
    const pendingBefore = missingPlanSlots(
      mergedPlanSlots({ slots: state.slots, existing: deps.profile }),
    )
    const extracted = extractProfileSlots(incomingText)
    if (pendingBefore.length > 0) {
      const answer = extractSlotAnswer(pendingBefore[0], incomingText)
      if (answer !== undefined) {
        ;(extracted as Record<string, unknown>)[pendingBefore[0]] = answer
      }
    }
    const nextSlots = { ...state.slots, ...extracted }
    state = { ...state, slots: nextSlots, activeSkill: 'plan_generate', lastIntent: 'plan_generate' }
    const merged = mergedPlanSlots({ slots: nextSlots, existing: deps.profile })
    const missing = missingPlanSlots(merged)
    if (missing.length > 0) {
      const question = nextPlanSlotQuestion(missing)
      state = { ...state, awaiting: 'plan_slots' }
      return result(`好的，我还需要了解：${question.question}`, {
        intent: 'plan_generate',
        skill: 'plan_generate',
        cards: [
          {
            type: 'slot',
            title: '补充训练信息',
            body: question.question,
            data: { options: question.options, missing },
          },
        ],
      })
    }

    const profileSlots = {
      ...merged,
      nickname:
        deps.profile?.nickname ??
        merged.nickname ??
        deps.identity?.nickname ??
        undefined,
    }
    const profile = deps.profile
      ? { ...deps.profile, ...profileSlots, id: deps.profile.id, createdAt: deps.profile.createdAt } as Profile
      : buildProfileFromSlots(profileSlots, now)

    const current = repos.plans.getCurrent()
    if (current) {
      const proposal = regenerateProposal(repos, '用户在对话中重新生成计划', { now })
      state = { ...state, awaiting: 'none', slots: {}, activeSkill: undefined }
      return result(`已经基于你的画像生成一份新的计划提案（v${current.version} → v${proposal.newPlan.version}），请在下方确认。`, {
        intent: 'plan_generate',
        skill: 'plan_generate',
        cards: cardsFromProposal(proposal),
      })
    }

    const plan = generatePlan(profile, { version: 1, now })
    const draft = repos.planDraft.save({
      id: newId('pd'),
      profile,
      plan,
      summary: `${plan.weeks.length} 周${GOAL_LABELS[profile.goal]} · 每周 ${profile.daysPerWeek} 练 · 每次 ${profile.sessionMinutes} 分钟`,
      createdAt: now,
    })
    state = {
      ...state,
      awaiting: 'plan_confirm',
      pendingPlanDraftId: draft.id,
      activeSkill: 'plan_generate',
      lastIntent: 'plan_generate',
    }
    const preview = plan.weeks.slice(0, 3).map((week) => ({
      index: week.index,
      phase: PHASE_LABELS[week.phase],
      days: week.days.length,
      focus: week.focus.map((item) => QUALITY_LABELS[item] ?? item),
    }))
    const equipmentText = profile.equipment.map((item) => EQUIPMENT_LABELS[item] ?? item).join(' · ')
    const content = `我已经为你生成了初版计划：\n${draft.summary}\n器械：${equipmentText}\n\n请确认是否保存为 v1 计划；确认后可以在「训练」页查看完整安排。`
    return result(content, {
      intent: 'plan_generate',
      skill: 'plan_generate',
      cards: [
        {
          type: 'plan_preview',
          title: '初版计划预览',
          body: draft.summary,
          data: {
            draftId: draft.id,
            profile: {
              nickname: profile.nickname,
              goal: profile.goal,
              level: profile.level,
              daysPerWeek: profile.daysPerWeek,
              sessionMinutes: profile.sessionMinutes,
              planWeeks: profile.planWeeks,
              equipment: profile.equipment,
              painAreas: profile.painAreas,
            },
            weeks: preview,
            totalWeeks: plan.weeks.length,
          },
        },
      ],
    })
  }

  // ---------------- 处理待确认 / 上下文续接 ----------------

  if (state.awaiting === 'plan_confirm' && state.pendingPlanDraftId) {
    const value = text.trim()
    if (/^(确认|保存|应用|可以|好的|好|是|是的|就这样)/.test(value)) {
      const draft = repos.planDraft.get()
      if (draft && draft.id === state.pendingPlanDraftId) {
        repos.profile.save(draft.profile)
        const saved = repos.plans.saveVersion(draft.plan, {
          action: 'initial',
          note: '通过对话生成初版计划',
          createdAt: now,
        })
        repos.planDraft.clear()
        state = { ...state, awaiting: 'none', pendingPlanDraftId: undefined, slots: {}, activeSkill: undefined }
        return result(`已保存你的档案和初版计划 v${saved.version}。现在可以在「训练」页查看计划，也可以直接告诉我今天的训练情况来打卡。`, {
          intent: 'plan_generate',
          skill: 'plan_generate',
          cards: [
            {
              type: 'plan',
              title: '初版计划已生成',
              body: `v${saved.version} · ${draft.summary}`,
              data: { version: saved.version },
            },
          ],
        })
      }
      state = { ...state, awaiting: 'none', pendingPlanDraftId: undefined }
      return result('这份计划草稿已失效，请重新说「帮我制定计划」。', { intent: 'plan_generate' })
    }
    if (/^(取消|不用|算了|不要)/.test(value)) {
      repos.planDraft.clear()
      state = { ...state, awaiting: 'none', pendingPlanDraftId: undefined, slots: {}, activeSkill: undefined }
      return result('好的，已取消这份计划草稿。你可以继续补充信息重新生成。', { intent: 'plan_generate' })
    }
    // 用户在确认阶段补充/修改槽位，继续收集
    return continuePlanSlots(text)
  }

  if (state.awaiting === 'checkin_confirm' && state.pendingCheckin) {
    const value = text.trim()
    if (/^(确认|保存|提交|对|是的|可以|好)/.test(value)) {
      return confirmPendingCheckin()
    }
    if (/^(取消|不用|算了|不要)/.test(value)) {
      state = { ...state, pendingCheckin: undefined, awaiting: 'none', slots: { ...state.slots, checkin: undefined } }
      return result('好的，已取消本次打卡。', { intent: 'checkin_daily' })
    }
    const previous: CheckinSlots = (state.slots.checkin as CheckinSlots) ?? {}
    const mergedCheckin = mergeCheckinAnswer(previous, text)
    const questions = checkinQuestions(mergedCheckin)
    const draft = buildCheckinDraft(mergedCheckin, now)
    state = {
      ...state,
      slots: { ...state.slots, checkin: mergedCheckin },
      pendingCheckin: draft,
      awaiting: questions.length > 0 ? 'checkin_slots' : 'checkin_confirm',
    }
    const previewCard: ChatCard = {
      type: 'checkin_preview',
      title: '今日打卡预览',
      body: draft.trained ? `训练 ${draft.completedSessions} 次` : '休息日',
      data: { ready: questions.length === 0, draft },
    }
    if (questions.length > 0) {
      return result(`还需要确认：${questions.join('；')}`, {
        intent: 'checkin_daily',
        skill: 'checkin_daily',
        cards: [previewCard],
      })
    }
    return result('请确认今天的打卡内容；确认后才会保存。', {
      intent: 'checkin_daily',
      skill: 'checkin_daily',
      cards: [previewCard],
    })
  }

  if (state.awaiting === 'checkin_slots') {
    const previous: CheckinSlots = (state.slots.checkin as CheckinSlots) ?? {}
    const mergedCheckin = mergeCheckinAnswer(previous, text)
    const questions = checkinQuestions(mergedCheckin)
    const draft = buildCheckinDraft(mergedCheckin, now)
    state = {
      ...state,
      slots: { ...state.slots, checkin: mergedCheckin },
      pendingCheckin: draft,
      awaiting: questions.length > 0 ? 'checkin_slots' : 'checkin_confirm',
    }
    const previewCard: ChatCard = {
      type: 'checkin_preview',
      title: '今日打卡预览',
      body: draft.trained ? `训练 ${draft.completedSessions} 次` : '休息日',
      data: { ready: questions.length === 0, draft },
    }
    if (questions.length > 0) {
      return result(`还需要确认：${questions.join('；')}`, {
        intent: 'checkin_daily',
        skill: 'checkin_daily',
        cards: [previewCard],
      })
    }
    return result('信息已收集完整，请确认今日打卡。', {
      intent: 'checkin_daily',
      skill: 'checkin_daily',
      cards: [previewCard],
    })
  }

  if (state.awaiting === 'link_paste') {
    const url = typeof state.slots.linkUrl === 'string' ? state.slots.linkUrl : ''
    const title = typeof state.slots.linkTitle === 'string' ? state.slots.linkTitle : ''
    return finishLinkImport(text, url, title)
  }

  if (state.awaiting === 'library_confirm' && state.pendingImportId) {
    const value = text.trim()
    const proposal = repos.importProposals.get(state.pendingImportId)
    if (!proposal) {
      state = { ...state, awaiting: 'none', pendingImportId: undefined }
      return result('没有找到待确认的动作导入提案。', { intent: 'link_import', skill: 'library_import' })
    }
    if (/^(确认|导入|保存|添加|可以|好|是的)/.test(value)) {
      repos.userLibrary.save(proposal.candidates, {
        importedAt: now,
        sourceUrl: proposal.url,
        sourceTitle: proposal.sourceTitle,
      })
      repos.importProposals.save({ ...proposal, status: 'applied' })
      state = { ...state, awaiting: 'none', pendingImportId: undefined, activeSkill: undefined }
      return result(`已将 ${proposal.candidates.length} 个动作加入你的本地动作库，内置动作库保持不变。`, {
        intent: 'link_import',
        skill: 'library_import',
        cards: [
          {
            type: 'library_candidates',
            title: '动作已入库',
            body: proposal.candidates.map((item) => item.name).join('、'),
            data: { proposalId: proposal.id, applied: true },
          },
        ],
      })
    }
    if (/^(取消|不用|算了|不要)/.test(value)) {
      repos.importProposals.save({ ...proposal, status: 'rejected' })
      state = { ...state, awaiting: 'none', pendingImportId: undefined, activeSkill: undefined }
      return result('好的，已取消本次动作导入。', { intent: 'link_import', skill: 'library_import' })
    }
    return result('请确认是否把候选动作加入本地动作库（回复「确认导入」或「取消」）。', {
      intent: 'link_import',
      skill: 'library_import',
      cards: [
        {
          type: 'library_candidates',
          title: '待确认的动作候选',
          body: proposal.candidates.map((item) => item.name).join('、'),
          data: { proposalId: proposal.id, candidates: proposal.candidates },
        },
      ],
    })
  }

  if (state.awaiting === 'plan_slots') {
    const rule = await routeIntent(text)
    const explicitSwitch =
      rule.source === 'rule' &&
      ['plan_modify', 'checkin_daily', 'link_import', 'daily_feed'].includes(rule.intent) &&
      rule.confidence >= 0.85
    if (!explicitSwitch) {
      return continuePlanSlots(text)
    }
  }

  // ---------------- 新意图路由 ----------------

  const routed = await routeIntent(
    text,
    baseProvider && !deps.state?.activeSkill ? guard.wrap(baseProvider, model) : undefined,
  )
  state = { ...state, lastIntent: routed.intent }
  guard.setMeta({ intent: routed.intent })

  async function finishLinkImport(
    sourceText: string,
    url: string,
    fetchedTitle: string,
  ): Promise<OrchestratorResult> {
    const contentText = sourceText.trim()
    if (!contentText) {
      return result('请粘贴分享文案或字幕内容，我来从里面提取动作。', {
        intent: 'link_import',
        skill: 'library_import',
      })
    }
    let candidates: Exercise[] = []
    if (baseProvider) {
      try {
        guard.setMeta({ intent: 'link_import', skill: 'library_import' })
        const guarded = guard.wrap(baseProvider, model)
        candidates = await extractCandidatesWithLlm(contentText, guarded)
      } catch {
        candidates = []
      }
    }
    if (candidates.length === 0) {
      const colonName = /[：:]\s*([\u4e00-\u9fa5A-Za-z0-9]{2,12})/.exec(contentText)?.[1]
      const keywordName = /([\u4e00-\u9fa5A-Za-z0-9]{2,10}(?:练习|动作|训练|悬挂|支撑|引体|俯卧撑|平板))/.exec(contentText)?.[1]
      const firstLine = contentText.split(/\n|[。！？，,]/)[0]?.trim() ?? ''
      const derived = colonName || keywordName || fetchedTitle || firstLine
      candidates = [exerciseToCandidate(derived, contentText, fetchedTitle)]
    }
    // 去重：同名动作不重复导入
    const existingNames = new Set(
      queryExercises({ keyword: '', limit: 500 }).map((item) => item.name.trim()),
    )
    const deduped = candidates.filter((item) => !existingNames.has(item.name.trim()))
    if (deduped.length === 0) {
      state = { ...state, awaiting: 'none', activeSkill: undefined, slots: { ...state.slots, linkUrl: undefined } }
      return result('提取到的动作在本地动作库中已经存在，没有新增。', {
        intent: 'link_import',
        skill: 'library_import',
      })
    }
    const proposal: LibraryImportProposal = repos.importProposals.save({
      id: newId('imp'),
      url: url || undefined,
      sourceTitle: fetchedTitle || undefined,
      sourceText: contentText.slice(0, 4000),
      candidates: deduped,
      status: 'pending',
      createdAt: now,
    })
    state = {
      ...state,
      awaiting: 'library_confirm',
      pendingImportId: proposal.id,
      activeSkill: 'library_import',
      lastIntent: 'link_import',
      slots: { ...state.slots, linkUrl: undefined },
    }
    return result(
      `我从内容中提取到 ${deduped.length} 个候选动作：\n${deduped
        .map((item) => `- **${item.name}**：${item.cues.slice(0, 1).join('') || item.dose.text || ''}`)
        .join('\n')}\n\n请确认是否导入到你的本地动作库；内置 72 条动作库不会被修改。`,
      {
        intent: 'link_import',
        skill: 'library_import',
        cards: [
          {
            type: 'library_candidates',
            title: '待确认的动作候选',
            body: proposal.candidates.map((item) => item.name).join('、'),
            data: { proposalId: proposal.id, candidates: proposal.candidates, sourceTitle: fetchedTitle },
          },
        ],
      },
    )
  }

  switch (routed.intent) {
    case 'plan_generate': {
      return continuePlanSlots(text)
    }
    case 'plan_modify': {
      const current = repos.plans.getCurrent()
      if (!current) {
        return result('你还没有训练计划。先告诉我你的训练目标、水平和时间，我来帮你生成初版计划。', {
          intent: 'plan_modify',
        })
      }
      const effective = effectiveWeeklyCheckins(repos, current.plan)
      if (effective.length > 0) {
        const latest = effective[effective.length - 1]
        try {
          const evaluated = evaluateAndRecordWeek(repos, latest.weekStart, { now, model })
          if (evaluated.decision.action === 'adjust' || evaluated.decision.action === 'deload') {
            const proposal = createProposalForDecision(repos, evaluated.decision.decision_id, { now })
            return result(
              `根据最近打卡，确定性决策内核给出「${evaluated.decision.action === 'deload' ? '主动减量' : '调整计划'}」建议，已生成变更提案，请在下方确认。`,
              {
                intent: 'plan_modify',
                skill: 'plan_modify',
                cards: cardsFromDecision(evaluated.decision, evaluated.record, proposal ?? undefined),
              },
            )
          }
        } catch {
          // 继续走重新生成
        }
      }
      const proposal = regenerateProposal(repos, `用户在对话中要求调整计划：${text.slice(0, 60)}`, { now })
      return result('我已基于当前画像生成一份新的计划提案，请查看变更内容并确认。', {
        intent: 'plan_modify',
        skill: 'plan_modify',
        cards: cardsFromProposal(proposal),
      })
    }
    case 'checkin_daily': {
      const today = formatDate(now)
      const slots = extractCheckinSlots(text)
      if (slots.mentionedDate === 'yesterday' || slots.mentionedDate === 'dayBefore') {
        const resolved = resolveMentionedDate(slots.mentionedDate, now)
        return result(resolved.error ?? '只能记录今天的打卡。', { intent: 'checkin_daily', skill: 'checkin_daily' })
      }
      const existing = repos.dailyCheckins.getByDate(today)
      if (existing) {
        return result('今天已经打过卡了，每天只能打卡一次。如需修改，请到「训练」页的今日打卡中编辑。', {
          intent: 'checkin_daily',
          skill: 'checkin_daily',
          cards: [
            {
              type: 'checkin_preview',
              title: '今日已打卡',
              body: existing.trained ? `训练 ${existing.completedSessions} 次` : '休息日',
              data: { saved: true, draft: existing },
            },
          ],
        })
      }
      const questions = checkinQuestions(slots)
      const draft = buildCheckinDraft(slots, now)
      state = {
        ...state,
        slots: { ...state.slots, checkin: slots },
        pendingCheckin: draft,
        awaiting: questions.length > 0 ? 'checkin_slots' : 'checkin_confirm',
        activeSkill: 'checkin_daily',
      }
      const previewCard: ChatCard = {
        type: 'checkin_preview',
        title: '今日打卡预览',
        body: draft.trained ? `训练 ${draft.completedSessions} 次` : '休息日',
        data: { ready: questions.length === 0, draft },
      }
      if (questions.length > 0) {
        return result(`还需要确认：${questions.join('；')}`, {
          intent: 'checkin_daily',
          skill: 'checkin_daily',
          cards: [previewCard],
        })
      }
      return result('信息已收集，请确认今日打卡；确认后才会保存。', {
        intent: 'checkin_daily',
        skill: 'checkin_daily',
        cards: [previewCard],
      })
    }
    case 'link_import': {
      const url = extractUrl(text)
      if (!url) {
        state = { ...state, awaiting: 'link_url', activeSkill: 'library_import' }
        return result('请把小红书或抖音分享链接发给我；也可以直接粘贴分享文案或字幕。', {
          intent: 'link_import',
          skill: 'library_import',
        })
      }
      const extracted = await bff.extractLink(url)
      if (extracted.needsPaste || !extracted.content) {
        state = {
          ...state,
          awaiting: 'link_paste',
          activeSkill: 'library_import',
          slots: { ...state.slots, linkUrl: url, linkTitle: extracted.title },
        }
        return result(
          `${extracted.title ? `已识别标题「${extracted.title}」。` : ''}${extracted.reason ?? '这个链接需要粘贴内容'}请把分享文案、标题或字幕粘贴过来，我继续提取动作。`,
          { intent: 'link_import', skill: 'library_import' },
        )
      }
      return finishLinkImport(extracted.content, url, extracted.title ?? '')
    }
    case 'daily_feed': {
      const date = formatDate(now)
      const feed = await bff.getV2Feed(date)
      const cards: ChatCard[] = [
        {
          type: 'daily_feed',
          title: `今日 V2 攀岩视频 · ${date}`,
          body: feed.isFallback ? '当前为本地/搜索入口兜底数据' : '来自公开视频源',
          data: { date: feed.date, items: feed.items, isFallback: feed.isFallback, message: feed.message },
        },
      ]
      if (feed.ok && feed.items.length > 0) {
        try {
          repos.feed.save({
            date: feed.date,
            items: feed.items,
            fetchedAt: feed.fetchedAt ?? now,
            isFallback: Boolean(feed.isFallback),
          })
        } catch {
          // 缓存失败不影响展示
        }
      }
      return result(
        feed.items.length > 0
          ? `为你准备了今日 V2 攀岩视频推荐，共 ${feed.items.length} 条。`
          : '今天暂时没有获取到 V2 视频，稍后再试试。',
        { intent: 'daily_feed', skill: 'daily_feed', cards },
      )
    }
    case 'general_qa':
    case 'climbing_qa':
    case 'training_requirement':
    case 'progress_review': {
      const skill = skillForIntent(routed.intent)
      if (!skill) break
      if (routed.intent === 'progress_review' && !deps.profile) {
        return result('我还没有你的训练档案。先告诉我你的目标、水平、训练时间和器械，我可以边聊边帮你生成计划。', {
          intent: routed.intent,
          skill: skill.id,
        })
      }
      if (!baseProvider) {
        if (routed.intent === 'general_qa') {
          return result('当前未配置模型服务，无法进行联网搜索。请到设置页填写后端 BFF 地址，并在后端 server/.env 中配置 LLM_API_KEY。', {
            intent: routed.intent,
            skill: skill.id,
          })
        }
        return result(localQaFallback(text, deps.profile), {
          intent: routed.intent,
          skill: skill.id,
        })
      }
      const current = repos.plans.getCurrent()
      const checkins = effectiveWeeklyCheckins(repos, current?.plan)
      const currentWeek = current ? currentPlanWeek(current.plan, now) : 1
      const beforeLength = repos.usage.list().length
      let searchCount = 0
      const collectedSources: SearchSource[] = []
      const policy = skill.searchPolicy
      const maxSearchCalls = Math.min(
        policy?.maxQueries ?? 0,
        settings.budget.maxSearchCalls,
      )
      const guardedProvider = guard.wrap(baseProvider, model)
      const toolContext = {
        repos,
        now,
        currentWeek,
        settingsModel: model,
        currentSkill: skill.id,
        searchWeb: async (input: {
          skillId: string
          query: string
          purpose?: string
          freshness?: string
          maxResults?: number
        }) => {
          if (!policy?.enabled) {
            return { ok: false, results: [], error: 'search_not_allowed', message: '当前技能不允许联网搜索。' }
          }
          if (searchCount >= maxSearchCalls) {
            return { ok: false, results: [], error: 'search_limit', message: '本轮搜索次数已达上限。' }
          }
          searchCount += 1
          const response = await bff.search({
            skillId: skill.id,
            query: input.query,
            purpose: input.purpose,
            freshness: input.freshness as any,
            maxResults: Math.min(input.maxResults ?? policy.maxResults, policy.maxResults),
          })
          if (!response.ok) {
            return { ok: false, results: [], error: response.error, message: response.message }
          }
          const filtered = filterSearchResults(response.results, policy)
          if (response.costRmb && response.costRmb > 0 && !response.cached) {
            guard.recordSearch({ provider: response.provider, costRmb: response.costRmb })
          }
          collectedSources.push(...filtered)
          return {
            ok: true,
            provider: response.provider,
            cached: response.cached,
            costRmb: response.costRmb,
            results: filtered,
          }
        },
        getDailyV2Feed: async (date?: string) => {
          const feed = await bff.getV2Feed(date ?? formatDate(now))
          return {
            ok: feed.ok,
            date: feed.date,
            items: feed.items,
            isFallback: feed.isFallback,
            message: feed.message,
          }
        },
        parseLibraryLink: async (url: string) => bff.extractLink(url),
      }
      const systemPrompt = buildSkillSystemPrompt({
        profile: deps.profile,
        plan: current?.plan,
        checkins,
        memory: deps.memory,
        decisions: deps.decisions.map((item) => item.decision),
        currentWeek,
        now,
        allowedTools: skill.allowedTools,
        skillPrompt: skill.promptFragment,
      })
      try {
        guard.setMeta({ intent: routed.intent, skill: skill.id })
        const agentResult = await runAgent({
          systemPrompt,
          history: deps.history,
          userMessage: text,
          provider: guardedProvider,
          toolContext,
          maxSteps: Math.max(1, Math.min(skill.maxSteps, settings.budget.maxSteps)),
          maxToolCalls: Math.min(skill.maxToolCalls, settings.budget.maxToolCalls),
          allowedTools: skill.allowedTools,
          onProgress: deps.onProgress,
        })
        const newRecords = repos.usage.list().slice(beforeLength)
        const usage: ChatUsage = newRecords.reduce(
          (acc, item) => {
            acc.promptTokens += item.promptTokens
            acc.completionTokens += item.completionTokens
            acc.totalTokens += item.totalTokens
            acc.costRmb += item.costRmb
            return acc
          },
          { promptTokens: 0, completionTokens: 0, totalTokens: 0, costRmb: 0 },
        )
        const uniqueSources = mergeSources([], collectedSources)
        return result(agentResult.content, {
          intent: routed.intent,
          skill: skill.id,
          sources: uniqueSources,
          usage,
          toolTrace: agentResult.toolTrace,
        })
      } catch (error) {
        const message =
          error instanceof LlmError
            ? error.message
            : error instanceof Error
              ? error.message
              : String(error)
        return result(`模型调用未成功：${message}`, {
          intent: routed.intent,
          skill: skill.id,
        })
      }
    }
    case 'smalltalk':
    default: {
      if (!deps.profile) {
        return result('你好，我是岩伴，一个攀岩训练 Agent。我可以帮你生成训练计划、每日打卡、查动作、导入小红书/抖音动作，以及回答攀岩问题。想先从什么开始？', {
          intent: routed.intent,
        })
      }
      if (routed.intent === 'unknown') {
        return result('我还没完全理解你的意思。你可以直接说：\n- 帮我制定一个训练计划\n- 记录今天的打卡\n- 今天有什么 V2 视频\n- 问一个攀岩问题\n- 粘贴小红书/抖音链接导入动作', {
          intent: 'unknown',
        })
      }
      return result('你好，我是岩伴。你可以让我帮你生成或调整训练计划、记录每日打卡、查动作、导入外部动作，或者直接问我攀岩相关的问题。', {
        intent: routed.intent,
      })
    }
  }
  return result('我暂时没有理解这个请求，可以换个说法再试一次。', { intent: routed.intent })
}
