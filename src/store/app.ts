import { create } from 'zustand'
import {
  ChatMessageSchema,
  type ChatCard,
  type ChatMessage,
  type Checkin,
  type ConversationState,
  type DailyCheckin,
  type DailyCheckinDraft,
  type Decision,
  type LibraryImportProposal,
  type Memory,
  type PendingProposal,
  type PlanDiff,
  type PlanDraft,
  type PlanVersion,
  type PlanVersionMeta,
  type Profile,
  type Settings,
  type UsageRecord,
  type UserIdentity,
} from '../core/domain/schema'
import type { AgentProgressEvent } from '../agent/types'
import { TaroTransport } from '../agent/transport'
import { BffLlmTransport } from '../agent/bffTransport'
import { createProvider } from '../agent/provider'
import { repos } from '../services/instance'
import { generatePlan } from '../core/plan/generator'
import { diffPlans } from '../core/plan/diff'
import { newId } from '../core/utils/ids'
import { emptyMemory } from '../services/repositories/memoryRepo'
import { BUILD_BFF_URL, BUILD_LLM_CONFIG } from '../config/llm'
import { SettingsSchema } from '../core/domain/schema'
import {
  applyPendingProposal,
  createManualAdjustProposal,
  createProposalForDecision,
  evaluateAndRecordWeek,
  regenerateProposal,
  rejectPendingProposal,
  type ManualAdjustInput,
} from '../services/decisionService'
import { seedDemoData, type SeedDemoResult } from '../services/demo'
import { exportAllData } from '../services/exportService'
import { buildCheckin, type CheckinInput } from '../services/checkinService'
import { effectiveWeeklyCheckins, saveDailyCheckin } from '../services/dailyCheckinService'
import { weekStartOfDate } from '../core/checkin/daily'
import { createBffClient } from '../services/bffClient'
import { summarizeUsage, type UsageTotals } from '../core/cost/budget'
import { handleUserMessage } from '../agent/orchestrator/engine'
import type { DecisionRecord } from '../core/versioning/types'

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function appendAssistantMessage(
  content: string,
  cards: ChatCard[] = [],
  extra: Partial<ChatMessage> = {},
): ChatMessage {
  const message = ChatMessageSchema.parse({
    id: newId('msg'),
    role: 'assistant',
    content,
    toolTrace: [],
    cards,
    createdAt: new Date().toISOString(),
    ...extra,
  })
  repos.chat.append(message)
  return message
}

interface LoadedState {
  identity?: UserIdentity
  profile?: Profile
  planVersion?: PlanVersion
  planVersions: PlanVersionMeta[]
  checkins: Checkin[]
  dailyCheckins: DailyCheckin[]
  decisions: DecisionRecord[]
  memory: Memory
  settings: Settings
  chat: ChatMessage[]
  pendingProposal?: PendingProposal
  conversationState?: ConversationState
  planDraft?: PlanDraft
  importProposal?: LibraryImportProposal
  usageRecords: UsageRecord[]
  usageToday: UsageTotals
}

function loadState(): LoadedState {
  const current = repos.plans.getCurrent()
  const settings = repos.settings.get()
  const usageRecords = repos.usage.list()
  const importProposals = repos.importProposals.list().filter((item) => item.status === 'pending')
  return {
    identity: repos.identity.get(),
    profile: repos.profile.get(),
    planVersion: current,
    planVersions: repos.plans.listVersions(),
    checkins: effectiveWeeklyCheckins(repos, current?.plan),
    dailyCheckins: repos.dailyCheckins.list(),
    decisions: repos.decisions.list(),
    memory: repos.memory.get(),
    settings,
    chat: repos.chat.get(),
    pendingProposal: repos.proposals.getPending(),
    conversationState: repos.conversationState.get(),
    planDraft: repos.planDraft.get(),
    importProposal: importProposals[importProposals.length - 1],
    usageRecords,
    usageToday: summarizeUsage(usageRecords, settings.budget),
  }
}

export interface AppState extends LoadedState {
  hydrated: boolean
  busy: boolean
  agentBusy: boolean
  error?: string
  lastDecision?: DecisionRecord
  agentProgress: AgentProgressEvent[]

  hydrate: () => void
  refresh: () => void
  createProfileAndPlan: (profile: Profile) => PlanVersion
  updateProfile: (profile: Profile) => void
  submitCheckin: (input: CheckinInput) => {
    checkin?: Checkin
    decision?: Decision
    proposal?: PendingProposal
    error?: string
  }
  evaluateAndPropose: (weekStart: string) => {
    decision?: Decision
    proposal?: PendingProposal
    error?: string
  }
  evaluateOnly: (weekStart: string) => { decision?: Decision; error?: string }
  createProposal: (decisionId: string) => { proposal?: PendingProposal; error?: string }
  applyProposal: () => { version?: PlanVersion; error?: string }
  rejectProposal: (note?: string) => void
  requestRegeneration: (reason?: string) => { proposal?: PendingProposal; error?: string }
  manualAdjust: (input: ManualAdjustInput) => { proposal?: PendingProposal; error?: string }
  rollback: (version: number) => { version?: PlanVersion; error?: string }
  saveSettings: (settings: Settings) => void
  saveNickname: (nickname: string) => { identity?: UserIdentity; error?: string }
  testConnection: () => Promise<{ ok: boolean; message: string }>
  loadDemo: () => SeedDemoResult
  exportData: () => Promise<'download' | 'clipboard'>
  clearData: (includeSettings?: boolean) => void
  clearChat: () => void
  sendMessage: (text: string) => Promise<void>
  submitDailyCheckin: (input: DailyCheckinDraft, options?: { allowEdit?: boolean }) => {
    checkin?: DailyCheckin
    duplicate?: boolean
    decision?: Decision
    proposal?: PendingProposal
    error?: string
  }
  confirmPendingCheckin: () => { checkin?: DailyCheckin; decision?: Decision; proposal?: PendingProposal; error?: string }
  cancelPendingCheckin: () => void
  confirmPlanDraft: () => { version?: PlanVersion; error?: string }
  cancelPlanDraft: () => void
  confirmLibraryImport: (candidates?: LibraryImportProposal['candidates']) => { count?: number; error?: string }
  rejectLibraryImport: () => void
  refreshDailyFeed: (date?: string) => Promise<{ items?: number; error?: string }>
  usageTotals: () => UsageTotals
  getDiff: (from: number, to: number) => PlanDiff | undefined
  getPlanVersion: (version: number) => PlanVersion | undefined
  latestDecisionForWeek: (weekStart: string) => DecisionRecord | undefined
}

export const useAppStore = create<AppState>()((set, get) => ({
  hydrated: false,
  busy: false,
  agentBusy: false,
  agentProgress: [],
  identity: undefined,
  profile: undefined,
  planVersion: undefined,
  planVersions: [],
  checkins: [],
  dailyCheckins: [],
  decisions: [],
  memory: emptyMemory(),
  settings: SettingsSchema.parse({
    llm: BUILD_LLM_CONFIG,
    bffUrl: BUILD_BFF_URL,
    disclaimerAccepted: false,
  }),
  chat: [],
  pendingProposal: undefined,
  conversationState: undefined,
  planDraft: undefined,
  importProposal: undefined,
  usageRecords: [],
  usageToday: summarizeUsage([], SettingsSchema.parse({ llm: BUILD_LLM_CONFIG }).budget),

  hydrate: () => {
    if (!repos.identity.get()) {
      const profile = repos.profile.get()
      if (profile?.nickname?.trim()) repos.identity.save(profile.nickname)
    }
    set({ ...loadState(), hydrated: true, error: undefined })
  },

  refresh: () => {
    set(loadState())
  },

  createProfileAndPlan: (profile) => {
    repos.profile.save(profile)
    repos.identity.save(profile.nickname)
    const now = new Date().toISOString()
    const plan = generatePlan(profile, { version: 1, now })
    const saved = repos.plans.saveVersion(plan, {
      action: 'initial',
      note: '初版计划',
      createdAt: now,
    })
    set({ ...loadState(), error: undefined })
    return saved
  },

  updateProfile: (profile) => {
    repos.profile.save(profile)
    repos.identity.save(profile.nickname)
    set(loadState())
  },

  submitCheckin: (input) => {
    try {
      const existing = repos.checkins.getByWeek(input.weekStart)
      const checkin = buildCheckin(input, existing)
      repos.checkins.upsert(checkin)
      set(loadState())
      const result = get().evaluateAndPropose(input.weekStart)
      return { checkin, ...result }
    } catch (error) {
      const message = errorMessage(error)
      set({ error: message })
      return { error: message }
    }
  },

  evaluateAndPropose: (weekStart) => {
    try {
      const result = evaluateAndRecordWeek(repos, weekStart, {
        model: get().settings.llm.model,
      })
      let proposal = repos.proposals.getPending()
      let proposalError: string | undefined
      if (!result.cached) {
        // 打卡被修改后，基于旧决策的提案必须作废，避免用户看到过期 diff。
        if (proposal?.decisionId && proposal.decisionId !== result.decision.decision_id) {
          repos.proposals.clear()
          proposal = undefined
        }
      }
      if (
        !proposal &&
        (result.decision.action === 'deload' || result.decision.action === 'adjust') &&
        !result.cached
      ) {
        try {
          proposal = createProposalForDecision(repos, result.decision.decision_id)
        } catch (error) {
          proposalError = errorMessage(error)
        }
      }
      set({
        ...loadState(),
        lastDecision: result.record,
        error: proposalError,
      })
      return { decision: result.decision, proposal, error: proposalError }
    } catch (error) {
      const message = errorMessage(error)
      set({ error: message })
      return { error: message }
    }
  },

  evaluateOnly: (weekStart) => {
    try {
      const result = evaluateAndRecordWeek(repos, weekStart, {
        model: get().settings.llm.model,
      })
      set({ ...loadState(), lastDecision: result.record })
      return { decision: result.decision }
    } catch (error) {
      const message = errorMessage(error)
      set({ error: message })
      return { error: message }
    }
  },

  createProposal: (decisionId) => {
    try {
      const proposal = createProposalForDecision(repos, decisionId)
      set({ ...loadState(), pendingProposal: repos.proposals.getPending() })
      return { proposal }
    } catch (error) {
      const message = errorMessage(error)
      set({ error: message })
      return { error: message }
    }
  },

  applyProposal: () => {
    try {
      const version = applyPendingProposal(repos)
      set({ ...loadState(), error: undefined })
      return { version }
    } catch (error) {
      const message = errorMessage(error)
      set({ error: message })
      return { error: message }
    }
  },

  rejectProposal: (note) => {
    rejectPendingProposal(repos, note)
    set(loadState())
  },

  requestRegeneration: (reason) => {
    try {
      const proposal = regenerateProposal(repos, reason)
      set({ ...loadState(), pendingProposal: repos.proposals.getPending() })
      return { proposal }
    } catch (error) {
      const message = errorMessage(error)
      set({ error: message })
      return { error: message }
    }
  },

  manualAdjust: (input) => {
    try {
      const proposal = createManualAdjustProposal(repos, input)
      set({ ...loadState(), pendingProposal: repos.proposals.getPending() })
      return { proposal }
    } catch (error) {
      const message = errorMessage(error)
      set({ error: message })
      return { error: message }
    }
  },

  rollback: (version) => {
    try {
      const rolled = repos.plans.rollback(version)
      set({ ...loadState(), error: undefined })
      return { version: rolled }
    } catch (error) {
      const message = errorMessage(error)
      set({ error: message })
      return { error: message }
    }
  },

  saveSettings: (settings) => {
    repos.settings.save(settings)
    set({ ...loadState(), error: undefined })
  },

  saveNickname: (nickname) => {
    const value = nickname.trim()
    if (!value || value.length > 20) {
      const message = !value ? '请填写称呼' : '称呼最多 20 个字'
      set({ error: message })
      return { error: message }
    }
    try {
      const identity = repos.identity.save(value)
      const profile = repos.profile.get()
      if (profile) repos.profile.update({ nickname: value })
      set({ ...loadState(), error: undefined })
      return { identity }
    } catch (error) {
      const message = errorMessage(error)
      set({ error: message })
      return { error: message }
    }
  },

  testConnection: async () => {
    const settings = get().settings
    const bff = createBffClient(settings)
    if (bff.mode === 'http' && settings.bffUrl.trim()) {
      try {
        const health = await bff.chatProxy(
          { model: settings.llm.model, messages: [{ role: 'user', content: '请只回复「连接成功」四个字。' }], max_tokens: 20, stream: false },
          20000,
        )
        if (health.statusCode >= 400) {
          const data: any = health.data
          return {
            ok: false,
            message: data?.message ?? data?.error?.message ?? `后端返回 HTTP ${health.statusCode}`,
          }
        }
        return { ok: true, message: '后端代理连接成功' }
      } catch (error) {
        return { ok: false, message: errorMessage(error) }
      }
    }
    const provider = createProvider(settings.llm, new TaroTransport(), { maxRetries: 0 })
    return provider.testConnection()
  },

  loadDemo: () => {
    const result = seedDemoData(repos)
    set({ ...loadState(), error: undefined })
    return result
  },

  exportData: () => exportAllData(repos),

  clearData: (includeSettings = false) => {
    repos.profile.clear()
    repos.plans.clear()
    repos.checkins.clear()
    repos.dailyCheckins.clear()
    repos.decisions.clear()
    repos.memory.clear()
    repos.chat.clear()
    repos.proposals.clear()
    repos.conversationState.clear()
    repos.planDraft.clear()
    repos.userLibrary.clear()
    repos.importProposals.clear()
    repos.usage.clear()
    repos.feed.clear()
    if (includeSettings) {
      repos.settings.reset()
      repos.identity.clear()
    }
    set({ ...loadState(), hydrated: true, lastDecision: undefined, error: undefined })
  },

  clearChat: () => {
    repos.chat.clear()
    repos.conversationState.clear()
    set({ chat: [], conversationState: undefined })
  },

  sendMessage: async (text) => {
    const content = text.trim()
    if (!content || get().agentBusy) return

    const startedAt = new Date().toISOString()
    const history = get().chat
    const userMessage = ChatMessageSchema.parse({
      id: newId('msg'),
      role: 'user',
      content,
      toolTrace: [],
      cards: [],
      createdAt: startedAt,
    })
    repos.chat.append(userMessage)
    set({
      chat: repos.chat.get(),
      agentBusy: true,
      agentProgress: [],
      error: undefined,
    })

    try {
      const settings = repos.settings.get()
      const bff = createBffClient(settings)
      let provider = undefined as ReturnType<typeof createProvider> | undefined
      if (bff.mode === 'http' && settings.bffUrl.trim()) {
        provider = createProvider(
          { ...settings.llm, apiKey: settings.llm.apiKey.trim() || 'bff-proxy' },
          new BffLlmTransport(bff),
        )
      } else if (settings.llm.apiKey.trim() || settings.llm.proxyUrl?.trim()) {
        provider = createProvider(settings.llm, new TaroTransport())
      }
      const result = await handleUserMessage(
        {
          repos,
          profile: repos.profile.get(),
          planVersion: repos.plans.getCurrent(),
          memory: repos.memory.get(),
          decisions: repos.decisions.list(),
          state: repos.conversationState.get(),
          identity: repos.identity.get(),
          settings,
          bff,
          history,
          now: startedAt,
          provider,
          onProgress: (event) => {
            set((state) => ({
              agentProgress: [...state.agentProgress, event].slice(-20),
            }))
          },
        },
        content,
      )
      const assistantMessage = ChatMessageSchema.parse({
        id: newId('msg'),
        role: 'assistant',
        content: result.content,
        toolTrace: result.toolTrace,
        cards: result.cards,
        intent: result.intent,
        skill: result.skill,
        sources: result.sources,
        usage: result.usage,
        createdAt: new Date().toISOString(),
      })
      repos.chat.append(assistantMessage)
      set({
        ...loadState(),
        agentBusy: false,
        error: undefined,
      })
    } catch (error) {
      const message = errorMessage(error)
      const assistantMessage = ChatMessageSchema.parse({
        id: newId('msg'),
        role: 'assistant',
        content: `这次调用没有成功：${message}\n\n你可以到「设置」检查后端 BFF / 模型密钥 / 网络；计划页、每日打卡与版本管理仍可离线使用。`,
        toolTrace: [],
        cards: [],
        createdAt: new Date().toISOString(),
      })
      repos.chat.append(assistantMessage)
      set({
        ...loadState(),
        agentBusy: false,
        error: undefined,
      })
    }
  },

  submitDailyCheckin: (input, options = {}) => {
    try {
      const now = new Date()
      const saved = saveDailyCheckin(repos, input, {
        now,
        allowEdit: options.allowEdit,
        source: 'manual',
      })
      if (!saved.ok) {
        set({ error: saved.error })
        return { error: saved.error }
      }
      if (saved.duplicate) {
        set({ ...loadState(), error: undefined })
        return { checkin: saved.checkin, duplicate: true }
      }
      let decision: Decision | undefined
      let proposal: PendingProposal | undefined
      try {
        const weekStart = weekStartOfDate(input.date)
        const evaluated = evaluateAndRecordWeek(repos, weekStart, {
          model: get().settings.llm.model,
        })
        decision = evaluated.decision
        if (evaluated.decision.action === 'adjust' || evaluated.decision.action === 'deload') {
          try {
            proposal = createProposalForDecision(repos, evaluated.decision.decision_id)
          } catch {
            proposal = undefined
          }
        }
      } catch {
        // 当前没有计划或不在计划范围时只保存打卡
      }
      set({ ...loadState(), error: undefined })
      return { checkin: saved.checkin, decision, proposal }
    } catch (error) {
      const message = errorMessage(error)
      set({ error: message })
      return { error: message }
    }
  },

  confirmPendingCheckin: () => {
    try {
      const draft = repos.conversationState.get()?.pendingCheckin
      if (!draft) return { error: '当前没有待确认的打卡。' }
      const saved = saveDailyCheckin(repos, draft, { source: 'chat' })
      const now = new Date().toISOString()
      const state = repos.conversationState.get()
      if (state) {
        repos.conversationState.save({
          ...state,
          pendingCheckin: undefined,
          awaiting: 'none',
          slots: { ...state.slots, checkin: undefined },
          updatedAt: now,
        })
      }
      if (!saved.ok) {
        set({ error: saved.error })
        return { error: saved.error }
      }
      if (saved.duplicate) {
        appendAssistantMessage('今天已经打过卡了，每天只能打卡一次。')
        set({ ...loadState(), error: undefined })
        return { checkin: saved.checkin }
      }
      let decision: Decision | undefined
      let proposal: PendingProposal | undefined
      try {
        const weekStart = weekStartOfDate(draft.date)
        const evaluated = evaluateAndRecordWeek(repos, weekStart, {
          model: get().settings.llm.model,
        })
        decision = evaluated.decision
        if (evaluated.decision.action === 'adjust' || evaluated.decision.action === 'deload') {
          try {
            proposal = createProposalForDecision(repos, evaluated.decision.decision_id)
          } catch {
            proposal = undefined
          }
        }
      } catch {
        // 只保存打卡
      }
      const cards: ChatCard[] = [
        {
          type: 'checkin_preview',
          title: '今日打卡已保存',
          body: draft.trained ? `训练 ${draft.completedSessions} 次` : '休息日',
          data: { saved: true, draft },
        },
      ]
      if (decision) {
        cards.push({
          type: 'decision',
          title: `决策：${decision.action}`,
          body: decision.reason,
          data: { decisionId: decision.decision_id, action: decision.action, confidence: decision.confidence },
        })
        if (decision.action === 'escalate') {
          cards.push({
            type: 'safety',
            title: '先停止相关动作',
            body: '出现红旗症状时不要硬练，建议寻求专业评估。本应用不做医疗诊断。',
            data: { decisionId: decision.decision_id },
          })
        }
      }
      if (proposal) {
        cards.push({
          type: 'proposal',
          title: '待确认的计划变更',
          body: proposal.summary,
          data: { proposalId: proposal.id, version: proposal.newPlan.version, diffSummary: proposal.diff.summary },
        })
      }
      appendAssistantMessage(
        decision ? '今日打卡已保存，并已完成本周评估。' : '今日打卡已保存。',
        cards,
      )
      set({ ...loadState(), error: undefined })
      return { checkin: saved.checkin, decision, proposal }
    } catch (error) {
      const message = errorMessage(error)
      set({ error: message })
      return { error: message }
    }
  },

  cancelPendingCheckin: () => {
    const state = repos.conversationState.get()
    if (state) {
      repos.conversationState.save({
        ...state,
        pendingCheckin: undefined,
        awaiting: 'none',
        slots: { ...state.slots, checkin: undefined },
        updatedAt: new Date().toISOString(),
      })
    }
    set(loadState())
  },

  confirmPlanDraft: () => {
    try {
      const draft = repos.planDraft.get()
      if (!draft) return { error: '没有待确认的计划草稿。' }
      const now = new Date().toISOString()
      repos.profile.save(draft.profile)
      const saved = repos.plans.saveVersion(draft.plan, {
        action: 'initial',
        note: '通过对话生成初版计划',
        createdAt: now,
      })
      repos.planDraft.clear()
      const state = repos.conversationState.get()
      if (state) {
        repos.conversationState.save({
          ...state,
          awaiting: 'none',
          pendingPlanDraftId: undefined,
          slots: {},
          activeSkill: undefined,
          updatedAt: now,
        })
      }
      appendAssistantMessage(`已保存你的档案和初版计划 v${saved.version}。现在可以在「训练」页查看计划，也可以直接告诉我今天的训练情况来打卡。`, [
        {
          type: 'plan',
          title: '初版计划已生成',
          body: `v${saved.version} · ${draft.summary}`,
          data: { version: saved.version },
        },
      ])
      set({ ...loadState(), error: undefined })
      return { version: saved }
    } catch (error) {
      const message = errorMessage(error)
      set({ error: message })
      return { error: message }
    }
  },

  cancelPlanDraft: () => {
    repos.planDraft.clear()
    const state = repos.conversationState.get()
    if (state) {
      repos.conversationState.save({
        ...state,
        awaiting: 'none',
        pendingPlanDraftId: undefined,
        slots: {},
        activeSkill: undefined,
        updatedAt: new Date().toISOString(),
      })
    }
    set(loadState())
  },

  confirmLibraryImport: (candidates) => {
    try {
      const state = repos.conversationState.get()
      const proposal = state?.pendingImportId
        ? repos.importProposals.get(state.pendingImportId)
        : repos.importProposals.list().filter((item) => item.status === 'pending').slice(-1)[0]
      if (!proposal) return { error: '没有待确认的动作导入提案。' }
      const finalCandidates = candidates && candidates.length > 0 ? candidates : proposal.candidates
      const now = new Date().toISOString()
      repos.userLibrary.save(finalCandidates, {
        importedAt: now,
        sourceUrl: proposal.url,
        sourceTitle: proposal.sourceTitle,
      })
      repos.importProposals.save({ ...proposal, candidates: finalCandidates, status: 'applied' })
      if (state) {
        repos.conversationState.save({
          ...state,
          awaiting: 'none',
          pendingImportId: undefined,
          activeSkill: undefined,
          updatedAt: now,
        })
      }
      appendAssistantMessage(
        `已将 ${finalCandidates.length} 个动作加入你的本地动作库，内置 72 条动作库保持不变。`,
        [
          {
            type: 'library_candidates',
            title: '动作已入库',
            body: finalCandidates.map((item) => item.name).join('、'),
            data: { proposalId: proposal.id, applied: true },
          },
        ],
      )
      set({ ...loadState(), error: undefined })
      return { count: finalCandidates.length }
    } catch (error) {
      const message = errorMessage(error)
      set({ error: message })
      return { error: message }
    }
  },

  rejectLibraryImport: () => {
    const state = repos.conversationState.get()
    const proposal = state?.pendingImportId
      ? repos.importProposals.get(state.pendingImportId)
      : undefined
    if (proposal) repos.importProposals.save({ ...proposal, status: 'rejected' })
    if (state) {
      repos.conversationState.save({
        ...state,
        awaiting: 'none',
        pendingImportId: undefined,
        activeSkill: undefined,
        updatedAt: new Date().toISOString(),
      })
    }
    set(loadState())
  },

  refreshDailyFeed: async (date) => {
    try {
      const settings = repos.settings.get()
      const bff = createBffClient(settings)
      const targetDate = date ?? new Date().toISOString().slice(0, 10)
      const feed = await bff.getV2Feed(targetDate)
      if (feed.ok) {
        repos.feed.save({
          date: feed.date,
          items: feed.items,
          fetchedAt: feed.fetchedAt ?? new Date().toISOString(),
          isFallback: Boolean(feed.isFallback),
        })
        set({ ...loadState(), error: undefined })
      }
      return { items: feed.items.length }
    } catch (error) {
      const message = errorMessage(error)
      set({ error: message })
      return { error: message }
    }
  },

  usageTotals: () => {
    const settings = repos.settings.get()
    return summarizeUsage(repos.usage.list(), settings.budget)
  },

  getDiff: (from, to) => {
    const a = repos.plans.getVersion(from)
    const b = repos.plans.getVersion(to)
    if (!a || !b) return undefined
    return diffPlans(a.plan, b.plan)
  },

  getPlanVersion: (version) => repos.plans.getVersion(version),

  latestDecisionForWeek: (weekStart) => repos.decisions.getByWeek(weekStart),
}))
