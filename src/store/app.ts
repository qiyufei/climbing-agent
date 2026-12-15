import { create } from 'zustand'
import {
  ChatMessageSchema,
  type ChatCard,
  type ChatMessage,
  type Checkin,
  type Decision,
  type Memory,
  type PendingProposal,
  type PlanDiff,
  type PlanVersion,
  type PlanVersionMeta,
  type Profile,
  type Settings,
} from '../core/domain/schema'
import type { AgentProgressEvent } from '../agent/types'
import { TaroTransport } from '../agent/transport'
import { createProvider } from '../agent/provider'
import { runAgent } from '../agent/loop'
import { buildSystemPrompt } from '../agent/prompt'
import { repos } from '../services/instance'
import { generatePlan } from '../core/plan/generator'
import { diffPlans } from '../core/plan/diff'
import { newId } from '../core/utils/ids'
import { emptyMemory } from '../services/repositories/memoryRepo'
import { BUILD_LLM_CONFIG } from '../config/llm'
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
import type { DecisionRecord } from '../core/versioning/types'

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

interface LoadedState {
  profile?: Profile
  planVersion?: PlanVersion
  planVersions: PlanVersionMeta[]
  checkins: Checkin[]
  decisions: DecisionRecord[]
  memory: Memory
  settings: Settings
  chat: ChatMessage[]
  pendingProposal?: PendingProposal
}

function loadState(): LoadedState {
  return {
    profile: repos.profile.get(),
    planVersion: repos.plans.getCurrent(),
    planVersions: repos.plans.listVersions(),
    checkins: repos.checkins.list(),
    decisions: repos.decisions.list(),
    memory: repos.memory.get(),
    settings: repos.settings.get(),
    chat: repos.chat.get(),
    pendingProposal: repos.proposals.getPending(),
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
  testConnection: () => Promise<{ ok: boolean; message: string }>
  loadDemo: () => SeedDemoResult
  exportData: () => Promise<'download' | 'clipboard'>
  clearData: (includeSettings?: boolean) => void
  clearChat: () => void
  sendMessage: (text: string) => Promise<void>
  getDiff: (from: number, to: number) => PlanDiff | undefined
  getPlanVersion: (version: number) => PlanVersion | undefined
  latestDecisionForWeek: (weekStart: string) => DecisionRecord | undefined
}

export const useAppStore = create<AppState>()((set, get) => ({
  hydrated: false,
  busy: false,
  agentBusy: false,
  agentProgress: [],
  profile: undefined,
  planVersion: undefined,
  planVersions: [],
  checkins: [],
  decisions: [],
  memory: emptyMemory(),
  settings: SettingsSchema.parse({ llm: BUILD_LLM_CONFIG, disclaimerAccepted: false }),
  chat: [],
  pendingProposal: undefined,

  hydrate: () => {
    set({ ...loadState(), hydrated: true, error: undefined })
  },

  refresh: () => {
    set(loadState())
  },

  createProfileAndPlan: (profile) => {
    repos.profile.save(profile)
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
    set({ settings: repos.settings.get(), error: undefined })
  },

  testConnection: async () => {
    const settings = get().settings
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
    repos.decisions.clear()
    repos.memory.clear()
    repos.chat.clear()
    repos.proposals.clear()
    if (includeSettings) repos.settings.reset()
    set({ ...loadState(), hydrated: true, lastDecision: undefined, error: undefined })
  },

  clearChat: () => {
    repos.chat.clear()
    set({ chat: [] })
  },

  sendMessage: async (text) => {
    const content = text.trim()
    if (!content || get().agentBusy) return
    const profile = repos.profile.get()
    if (!profile) {
      set({ error: '请先完成建档。' })
      return
    }

    const startedAt = new Date().toISOString()
    const history = get().chat
    const beforeDecisions = new Set(
      repos.decisions.list().map((record) => record.decision.decision_id),
    )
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
      const current = repos.plans.getCurrent()
      const checkins = repos.checkins.list()
      const records = repos.decisions.list()
      const memory = repos.memory.get()
      const currentWeek = Math.min(
        current?.plan.weeks.length ?? 99,
        Math.max(1, checkins.length + 1),
      )
      const systemPrompt = buildSystemPrompt({
        profile,
        plan: current?.plan,
        checkins,
        memory,
        decisions: records.map((record) => record.decision),
        currentWeek,
        now: startedAt,
      })
      const provider = createProvider(get().settings.llm, new TaroTransport())
      const result = await runAgent({
        systemPrompt,
        history,
        userMessage: content,
        provider,
        toolContext: {
          repos,
          now: startedAt,
          settingsModel: get().settings.llm.model,
          currentWeek,
        },
        onProgress: (event) => {
          set((state) => ({
            agentProgress: [...state.agentProgress, event].slice(-20),
          }))
        },
      })

      const pending = repos.proposals.getPending()
      const cards: ChatCard[] = []
      if (pending && result.proposalIds.includes(pending.id)) {
        cards.push({
          type: 'proposal',
          title: '计划变更提案',
          body: pending.summary,
          data: { proposalId: pending.id },
        })
      }

      const afterRecords = repos.decisions.list()
      const newRecords = afterRecords.filter(
        (record) => !beforeDecisions.has(record.decision.decision_id),
      )
      const newest = newRecords[newRecords.length - 1]
      if (newest) {
        cards.push({
          type: 'decision',
          title: `本周评估：${newest.decision.action}`,
          body: newest.decision.reason,
          data: { decisionId: newest.decision.decision_id },
        })
        if (newest.decision.action === 'escalate') {
          cards.push({
            type: 'safety',
            title: '先停止相关动作',
            body: '出现红旗症状时不要硬练。建议就医评估，本应用不做医疗诊断。',
            data: { decisionId: newest.decision.decision_id },
          })
        }
      }

      const assistantMessage = ChatMessageSchema.parse({
        id: newId('msg'),
        role: 'assistant',
        content: result.content,
        toolTrace: result.toolTrace,
        cards,
        createdAt: new Date().toISOString(),
      })
      repos.chat.append(assistantMessage)
      set({
        ...loadState(),
        lastDecision: newest ?? get().lastDecision,
        agentBusy: false,
        error: undefined,
      })
    } catch (error) {
      const message = errorMessage(error)
      const assistantMessage = ChatMessageSchema.parse({
        id: newId('msg'),
        role: 'assistant',
        content: `这次调用没有成功：${message}\n\n你可以到「设置」检查模型密钥 / 网络，或先用「打卡」页的离线周评估。`,
        toolTrace: [],
        cards: [],
        createdAt: new Date().toISOString(),
      })
      repos.chat.append(assistantMessage)
      set({
        chat: repos.chat.get(),
        agentBusy: false,
        error: undefined,
      })
    }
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
