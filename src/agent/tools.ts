import { z } from 'zod'
import type {
  Checkin,
  DailyCheckin,
  Decision,
  FeedItem,
  PendingProposal,
  Plan,
  PlanVersion,
  Profile,
  SearchSource,
  Week,
} from '../core/domain/schema'
import {
  CategorySchema,
  CapabilitySchema,
  EquipmentSchema,
  PainAreaSchema,
  QualitySchema,
} from '../core/domain/schema'
import type { Repositories } from '../services/repositories'
import { getExerciseById } from '../core/library/exercises'
import { queryExercises } from '../core/library/query'
import { generatePlan } from '../core/plan/generator'
import { diffPlans } from '../core/plan/diff'
import { validatePlan } from '../core/plan/validator'
import { evaluateAndRecordWeek } from '../services/decisionService'
import { effectiveWeeklyCheckins } from '../services/dailyCheckinService'
import { currentPlanWeek } from '../core/plan/schedule'
import { applyDecision } from '../core/decision/apply'
import { aggregateCheckins, computeLoadResponse } from '../core/decision/evidence'
import { newId } from '../core/utils/ids'
import { formatDate } from '../core/utils/date'
import { roundTo } from '../core/utils/rng'
import type { ToolDefinition, ToolExecutionResult } from './types'

export interface WebSearchToolResult {
  ok: boolean
  provider?: string
  cached?: boolean
  costRmb?: number
  results: SearchSource[]
  error?: string
  message?: string
}

export interface LinkExtractToolResult {
  ok: boolean
  url: string
  platform?: string
  title?: string
  author?: string
  content?: string
  cover?: string
  needsPaste: boolean
  reason?: string
  error?: string
}

export interface ToolContext {
  repos: Repositories
  now?: string
  currentWeek?: number
  settingsModel?: string
  currentSkill?: string
  searchWeb?: (input: {
    skillId: string
    query: string
    purpose?: string
    freshness?: string
    maxResults?: number
  }) => Promise<WebSearchToolResult>
  getDailyV2Feed?: (date?: string) => Promise<{
    ok: boolean
    date: string
    items: FeedItem[]
    isFallback?: boolean
    message?: string
  }>
  parseLibraryLink?: (url: string) => Promise<LinkExtractToolResult>
}

export const TOOL_LABELS: Record<string, string> = {
  get_profile: '读取画像',
  get_current_plan: '查询当前计划',
  get_plan_week: '查询计划详情',
  list_plan_versions: '查询版本历史',
  get_plan_diff: '查看计划差异',
  query_checkins: '查询打卡',
  search_exercises: '搜索动作库',
  get_exercise: '查看动作详情',
  evaluate_week: '评估本周',
  propose_plan_change: '生成变更提案',
  propose_plan_regeneration: '生成新计划提案',
  validate_plan: '校验计划',
  save_memory: '记录记忆',
  web_search: '联网搜索',
  get_today_checkin: '查看今日打卡',
  get_daily_v2_feed: '获取每日 V2 视频',
  parse_library_link: '解析动作链接',
}

const EmptyArgs = z.object({})
const WeekArgs = z.object({ week: z.number().int().min(1).max(12) })
const DiffArgs = z.object({
  from: z.number().int().positive(),
  to: z.number().int().positive(),
})
const CheckinArgs = z.object({
  weeks: z.number().int().min(1).max(12).optional(),
})
const SearchArgs = z.object({
  category: CategorySchema.optional(),
  capability: CapabilitySchema.optional(),
  quality: QualitySchema.optional(),
  equipment: z.array(EquipmentSchema).optional(),
  maxLevel: z.number().int().min(1).max(3).optional(),
  painArea: PainAreaSchema.optional(),
  keyword: z.string().optional(),
  limit: z.number().int().min(1).max(20).optional(),
})
const ExerciseArgs = z.object({ id: z.string().min(1) })
const EvaluateArgs = z.object({ weekStart: z.string().optional() })
const ProposalArgs = z.object({ decisionId: z.string().min(1) })
const RegenArgs = z.object({ reason: z.string().optional() })
const ValidateArgs = z.object({ version: z.number().int().positive().optional() })
const MemoryArgs = z.object({
  notes: z.string().optional(),
  strengths: z.array(z.string()).optional(),
  weaknesses: z.array(z.string()).optional(),
  responsePatterns: z.array(z.string()).optional(),
})
const WebSearchArgs = z.object({
  query: z.string().min(1).max(200),
  purpose: z.string().max(100).optional(),
  freshness: z.enum(['day', 'week', 'month', 'year']).optional(),
  maxResults: z.number().int().min(1).max(5).optional(),
})
const TodayCheckinArgs = z.object({})
const DailyFeedArgs = z.object({ date: z.string().optional() })
const LinkArgs = z.object({ url: z.string().min(1).max(2000) })

const argsMap = new Map<string, z.ZodType>([
  ['get_profile', EmptyArgs],
  ['get_current_plan', EmptyArgs],
  ['get_plan_week', WeekArgs],
  ['list_plan_versions', EmptyArgs],
  ['get_plan_diff', DiffArgs],
  ['query_checkins', CheckinArgs],
  ['search_exercises', SearchArgs],
  ['get_exercise', ExerciseArgs],
  ['evaluate_week', EvaluateArgs],
  ['propose_plan_change', ProposalArgs],
  ['propose_plan_regeneration', RegenArgs],
  ['validate_plan', ValidateArgs],
  ['save_memory', MemoryArgs],
  ['web_search', WebSearchArgs],
  ['get_today_checkin', TodayCheckinArgs],
  ['get_daily_v2_feed', DailyFeedArgs],
  ['parse_library_link', LinkArgs],
])

function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(schema) as Record<string, unknown>
  const { $schema, ...rest } = raw
  return rest
}

function def(name: string, description: string, schema: z.ZodType): ToolDefinition {
  return {
    type: 'function',
    function: { name, description, parameters: jsonSchema(schema) },
  }
}

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  def(
    'get_profile',
    '读取用户画像：目标、水平、器械、伤病、疼痛、训练天数、偏好。回答个性化问题前先调用。',
    EmptyArgs,
  ),
  def(
    'get_current_plan',
    '读取当前计划版本与本周/下周摘要。需要计划上下文时调用。',
    EmptyArgs,
  ),
  def('get_plan_week', '读取某一周的完整训练安排，包括每天的动作、剂量和时长。', WeekArgs),
  def('list_plan_versions', '列出所有计划版本及每次变更的摘要。', EmptyArgs),
  def('get_plan_diff', '比较两个计划版本，返回结构化差异和中文摘要。', DiffArgs),
  def(
    'query_checkins',
    '读取最近几周的打卡记录，并返回完成度、疼痛、睡眠、s主观用力程度 聚合。',
    CheckinArgs,
  ),
  def(
    'search_exercises',
    '按类别、能力、质量、器械、等级、疼痛部位或关键词搜索动作库。',
    SearchArgs,
  ),
  def('get_exercise', '读取单个动作的完整信息：要领、退阶、禁忌、视频搜索词。', ExerciseArgs),
  def(
    'evaluate_week',
    '对某一周打卡运行确定性决策内核，返回 hold/adjust/deload/escalate 及证据。不会自动修改计划。',
    EvaluateArgs,
  ),
  def(
    'propose_plan_change',
    '把某个决策应用为一个计划变更提案（含 diff）。必须由用户在界面确认后才会生效。',
    ProposalArgs,
  ),
  def(
    'propose_plan_regeneration',
    '根据当前画像重新生成计划，并生成提案（不会自动应用）。',
    RegenArgs,
  ),
  def('validate_plan', '校验当前或指定版本的计划是否满足 P1–P12。', ValidateArgs),
  def(
    'save_memory',
    '记录长期记忆：用户偏好、身体反应、训练习惯或需要记住的事实。',
    MemoryArgs,
  ),
  def(
    'web_search',
    '联网搜索公开网页，返回标题、链接、来源与摘要。仅在需要最新信息或外部资料时使用；结果需要标注引用来源。',
    WebSearchArgs,
  ),
  def('get_today_checkin', '查看今天是否已经打卡以及今日打卡内容。', TodayCheckinArgs),
  def('get_daily_v2_feed', '获取今日 V2 攀岩视频推荐列表。', DailyFeedArgs),
  def('parse_library_link', '解析用户提供的小红书/抖音/公开链接，失败时需要用户粘贴分享文案。', LinkArgs),
]

function requireProfile(ctx: ToolContext): Profile {
  const profile = ctx.repos.profile.get()
  if (!profile) throw new Error('尚未完成建档，请先在引导页填写基本信息。')
  return profile
}

function requireCurrentPlan(ctx: ToolContext): PlanVersion {
  const version = ctx.repos.plans.getCurrent()
  if (!version) throw new Error('本地还没有训练计划，请先生成初版计划。')
  return version
}

function inferCurrentWeek(ctx: ToolContext): number {
  if (ctx.currentWeek) return ctx.currentWeek
  const plan = ctx.repos.plans.getCurrent()?.plan
  if (!plan) return 1
  return currentPlanWeek(plan, ctx.now ?? new Date())
}

function weekSummary(week: Week) {
  return {
    week: week.index,
    phase: week.phase,
    focus: week.focus,
    isDeload: week.isDeload,
    targetVolume: roundTo(week.targetVolume, 1),
    days: week.days.map((day) => ({
      dayOfWeek: day.dayOfWeek,
      title: day.title,
      totalMinutes: day.totalMinutes,
      main: day.blocks
        .filter((block) => block.role === 'main')
        .map((block) => block.exerciseName),
    })),
  }
}

function planSummary(plan: Plan, currentWeek: number) {
  const current = plan.weeks.find((week) => week.index === currentWeek) ?? plan.weeks[0]
  const next = plan.weeks.find((week) => week.index === currentWeek + 1)
  return {
    version: plan.version,
    planId: plan.planId,
    mesoId: plan.mesoId,
    totalWeeks: plan.weeks.length,
    currentWeek,
    libraryVersion: plan.libraryVersion,
    ruleVersion: plan.ruleVersion,
    current: current ? weekSummary(current) : undefined,
    next: next ? weekSummary(next) : undefined,
    warnings: plan.warnings.slice(-5),
  }
}

function checkinSummary(checkin: Checkin) {
  return {
    weekStart: checkin.weekStart,
    plannedSessions: checkin.plannedSessions,
    completedSessions: checkin.completedSessions,
    adherence:
      checkin.plannedSessions > 0
        ? roundTo(checkin.completedSessions / checkin.plannedSessions, 2)
        : 0,
    avgRpe: checkin.avgRpe,
    painMax: checkin.painMax,
    painLocation: checkin.painLocation,
    painNature: checkin.painNature,
    sleepHours: checkin.sleepHours,
    lowSleepDays: checkin.lowSleepDays,
    note: checkin.note,
  }
}

function decisionSummary(decision: Decision) {
  return {
    decisionId: decision.decision_id,
    action: decision.action,
    week: decision.week,
    targetWeek: decision.target_week,
    reason: decision.reason,
    changes: decision.changes,
    confidence: decision.confidence,
    safetyFlags: decision.safety_flags,
    hitRules: decision.hit_rules,
    whatWouldChangeMind: decision.what_would_change_mind,
  }
}

function proposalFrom(
  basePlan: Plan,
  newPlan: Plan,
  decisionId: string | undefined,
  summary: string,
  now: string,
): PendingProposal {
  const diff = diffPlans(basePlan, newPlan)
  return {
    id: newId('prop'),
    baseVersion: basePlan.version,
    decisionId,
    newPlan,
    diff,
    summary,
    status: 'pending',
    createdAt: now,
  }
}

type Executor = (args: any, ctx: ToolContext) => Promise<ToolExecutionResult> | ToolExecutionResult

const executors: Record<string, Executor> = {
  get_profile(_args, ctx) {
    const profile = requireProfile(ctx)
    const apeIndex = roundTo(profile.armSpanCm - profile.heightCm, 1)
    return {
      ok: true,
      display: '已读取用户画像',
      data: {
        nickname: profile.nickname,
        heightCm: profile.heightCm,
        armSpanCm: profile.armSpanCm,
        apeIndex,
        weightKg: profile.weightKg,
        goal: profile.goal,
        level: profile.level,
        boulderGrade: profile.boulderGrade,
        routeGrade: profile.routeGrade,
        daysPerWeek: profile.daysPerWeek,
        sessionMinutes: profile.sessionMinutes,
        planWeeks: profile.planWeeks,
        equipment: profile.equipment,
        injuries: profile.injuries,
        painAreas: profile.painAreas,
        preferences: profile.preferences,
        lifestyle: {
          sleepHabit: profile.sleepHabit,
          activityHabit: profile.activityHabit,
          dietNote: profile.dietNote,
          fitnessNotes: profile.fitnessNotes,
        },
      },
    }
  },

  get_current_plan(_args, ctx) {
    const version = requireCurrentPlan(ctx)
    const currentWeek = inferCurrentWeek(ctx)
    return {
      ok: true,
      display: `当前计划 v${version.version}`,
      data: planSummary(version.plan, currentWeek),
    }
  },

  get_plan_week(args, ctx) {
    const version = requireCurrentPlan(ctx)
    const week = version.plan.weeks.find((item) => item.index === args.week)
    if (!week) {
      return { ok: false, error: `计划只有 ${version.plan.weeks.length} 周，找不到第 ${args.week} 周。` }
    }
    return { ok: true, display: `第 ${week.index} 周计划`, data: week }
  },

  list_plan_versions(_args, ctx) {
    const versions = ctx.repos.plans.listVersions()
    return {
      ok: true,
      display: `${versions.length} 个计划版本`,
      data: versions,
    }
  },

  get_plan_diff(args, ctx) {
    const from = ctx.repos.plans.getVersion(args.from)
    const to = ctx.repos.plans.getVersion(args.to)
    if (!from || !to) return { ok: false, error: '版本不存在。' }
    const diff = diffPlans(from.plan, to.plan)
    return { ok: true, display: diff.summary[0] ?? '计划差异', data: diff }
  },

  query_checkins(args, ctx) {
    const profile = requireProfile(ctx)
    const weeks = args.weeks ?? 4
    const plan = ctx.repos.plans.getCurrent()?.plan
    const checkins = effectiveWeeklyCheckins(ctx.repos, plan).slice(-weeks)
    const signals = aggregateCheckins(checkins, profile)
    const load = computeLoadResponse(checkins, profile)
    return {
      ok: true,
      display: `最近 ${checkins.length} 周打卡`,
      data: {
        checkins: checkins.map(checkinSummary),
        aggregate: {
          adherence: signals.adherence,
          painMax: signals.painMax,
          painLocation: signals.painLocation,
          avgRpe: signals.avgRpe,
          sleepHours: signals.sleepHours,
          lowSleepDays: signals.lowSleepDays,
          sRpe: signals.sRpe,
          loadTrend: load.trend,
          dataQuality: signals.dataQuality,
          missingSignals: signals.missingSignals,
        },
      },
    }
  },

  search_exercises(args, ctx) {
    const profile = requireProfile(ctx)
    const builtin = queryExercises({
      category: args.category,
      capability: args.capability,
      quality: args.quality,
      equipment: args.equipment ?? profile.equipment,
      maxLevel: args.maxLevel,
      painArea: args.painArea ?? (profile.painAreas[0] ?? 'none'),
      keyword: args.keyword,
      limit: args.limit ?? 8,
    })
    const keyword = args.keyword?.trim().toLowerCase()
    const userItems = ctx.repos.userLibrary
      .list()
      .filter((item) => {
        if (args.category && item.category !== args.category) return false
        if (args.capability && item.capability !== args.capability) return false
        if (args.quality && item.quality !== args.quality) return false
        if (!keyword) return true
        const haystack = `${item.name} ${item.aliases.join(' ')} ${item.cues.join(' ')}`.toLowerCase()
        return haystack.includes(keyword)
      })
    const seen = new Set(builtin.map((item) => item.id))
    const items = [...builtin, ...userItems.filter((item) => !seen.has(item.id))].slice(0, 10)
    return {
      ok: true,
      display: items.length > 0 ? `找到 ${items.length} 个动作` : '动作库未收录该关键词',
      data: {
        matched: items.length,
        fallbackHint:
          items.length === 0
            ? '动作库是精选集，未收录不代表这个攀岩术语或动作不存在。不要回答“动作库没有/查不到”；请用攀岩通用知识解释概念、要领、常见变式、退阶和安全注意，并注明这是一般教学建议。'
            : undefined,
        items: items.map((exercise) => ({
        id: exercise.id,
        name: exercise.name,
        category: exercise.category,
        capability: exercise.capability,
        quality: exercise.quality,
        level: exercise.level,
        equipment: exercise.equipment,
        dose: exercise.dose,
        cues: exercise.cues,
        regression: exercise.regression,
          avoidIf: exercise.avoidIf,
          searchKeyword: exercise.searchKeyword,
        })),
      },
    }
  },

  get_exercise(args, ctx) {
    const exercise =
      getExerciseById(args.id) ?? ctx.repos.userLibrary.list().find((item) => item.id === args.id)
    if (!exercise) {
      return {
        ok: true,
        display: '动作库未收录该动作，请用通用知识回答',
        data: {
          matched: 0,
          fallbackHint:
            '动作库是精选集，未收录不代表这个攀岩术语或动作不存在。不要回答“动作库没有/查不到”；请用攀岩通用知识解释概念、要领、常见变式、退阶和安全注意，并注明这是一般教学建议。',
        },
      }
    }
    return { ok: true, display: exercise.name, data: exercise }
  },

  evaluate_week(args, ctx) {
    requireProfile(ctx)
    const version = requireCurrentPlan(ctx)
    const allCheckins = effectiveWeeklyCheckins(ctx.repos, version.plan)
    const weekStart = args.weekStart ?? allCheckins[allCheckins.length - 1]?.weekStart
    if (!weekStart) return { ok: false, error: '还没有打卡记录，无法评估。' }
    if (!allCheckins.some((item) => item.weekStart === weekStart)) {
      return { ok: false, error: `找不到 ${weekStart} 的打卡记录。` }
    }

    try {
      const result = evaluateAndRecordWeek(ctx.repos, weekStart, {
        now: ctx.now,
        model: ctx.settingsModel,
      })
      return {
        ok: true,
        display: `第 ${result.decision.week} 周${result.cached ? '已评估' : '评估'}：${
          result.decision.action
        }`,
        data: { decision: decisionSummary(result.decision), cached: result.cached },
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : '评估失败。',
      }
    }
  },

  propose_plan_change(args, ctx) {
    const record = ctx.repos.decisions.getById(args.decisionId)
    if (!record) return { ok: false, error: `找不到决策 ${args.decisionId}。` }
    if (record.decision.action === 'hold' || record.decision.action === 'escalate') {
      return {
        ok: true,
        display: '该决策不需要修改计划',
        data: {
          needsChange: false,
          action: record.decision.action,
          message:
            record.decision.action === 'escalate'
              ? '该决策是安全升级，不自动改计划。请先停止相关动作并寻求专业评估。'
              : '该决策是维持原计划，不需要创建新版本。',
        },
      }
    }

    const current = requireCurrentPlan(ctx)
    if (current.version !== record.planVersionBefore) {
      return {
        ok: false,
        error: `计划已从 v${record.planVersionBefore} 更新到 v${current.version}，请重新评估后再提案。`,
      }
    }

    const baseMatch = /plan_v(\d+)/.exec(record.decision.rollback_to)
    const baselineVersion = baseMatch ? Number(baseMatch[1]) : record.planVersionBefore
    const baseline = ctx.repos.plans.getVersion(baselineVersion)
    const previousRecord = ctx.repos.decisions
      .list()
      .filter((item) => item.weekStart < record.weekStart)
      .slice(-1)[0]

    const newPlan = applyDecision(current.plan, record.decision, requireProfile(ctx), {
      previousDecision: previousRecord?.decision,
      baselinePlan: baseline?.plan,
      now: ctx.now ?? new Date().toISOString(),
    })
    const proposal = proposalFrom(
      current.plan,
      newPlan,
      record.decision.decision_id,
      record.decision.reason,
      ctx.now ?? new Date().toISOString(),
    )
    ctx.repos.proposals.save(proposal)

    return {
      ok: true,
      display: '已生成变更提案，等待用户确认',
      proposalId: proposal.id,
      data: {
        proposalId: proposal.id,
        baseVersion: proposal.baseVersion,
        newVersion: newPlan.version,
        action: record.decision.action,
        summary: proposal.summary,
        diff: proposal.diff.summary,
        changes: record.decision.changes,
        requiresConfirmation: true,
      },
    }
  },

  propose_plan_regeneration(args, ctx) {
    const profile = requireProfile(ctx)
    const current = requireCurrentPlan(ctx)
    const now = ctx.now ?? new Date().toISOString()
    const newPlan = generatePlan(profile, {
      version: current.version + 1,
      seedSalt: `${now}|${args.reason ?? 'regenerate'}`,
      now,
    })
    const proposal = proposalFrom(
      current.plan,
      newPlan,
      undefined,
      args.reason ?? '根据当前画像重新生成计划',
      now,
    )
    ctx.repos.proposals.save(proposal)
    return {
      ok: true,
      display: '已生成新计划提案，等待用户确认',
      proposalId: proposal.id,
      data: {
        proposalId: proposal.id,
        baseVersion: proposal.baseVersion,
        newVersion: newPlan.version,
        summary: proposal.summary,
        diff: proposal.diff.summary,
        requiresConfirmation: true,
      },
    }
  },

  validate_plan(args, ctx) {
    const profile = requireProfile(ctx)
    const version = args.version
      ? ctx.repos.plans.getVersion(args.version)
      : ctx.repos.plans.getCurrent()
    if (!version) return { ok: false, error: '找不到要校验的计划版本。' }
    const result = validatePlan(version.plan, profile)
    return {
      ok: true,
      display: result.ok ? '计划校验通过' : `发现 ${result.violations.length} 个问题`,
      data: {
        version: version.version,
        ok: result.ok,
        violations: result.violations,
      },
    }
  },

  save_memory(args, ctx) {
    const memory = ctx.repos.memory.get()
    const notes = (args.notes ?? '')
      .split('\n')
      .map((item: string) => item.trim())
      .filter(Boolean)
    const merge = (current: string[], incoming?: string[]) =>
      [...new Set([...current, ...(incoming ?? [])])].slice(-30)

    const saved = ctx.repos.memory.save({
      athlete: {
        strengths: merge(memory.athlete.strengths, args.strengths),
        weaknesses: merge(memory.athlete.weaknesses, args.weaknesses),
        responsePatterns: merge(memory.athlete.responsePatterns, args.responsePatterns),
        notes: merge(memory.athlete.notes, notes),
      },
      updatedAt: ctx.now ?? new Date().toISOString(),
    })
    return { ok: true, display: '已记录到长期记忆', data: saved }
  },

  async web_search(args, ctx) {
    if (!ctx.searchWeb) {
      return {
        ok: true,
        display: '联网搜索不可用，使用通用知识回答',
        data: {
          results: [],
          unavailable: true,
          message: '当前未配置后端联网搜索，请使用动作库与通用知识回答，不要拒绝回答。',
        },
      }
    }
    const skillId =
      ctx.currentSkill && ['climbing_qa', 'general_qa', 'training_requirement'].includes(ctx.currentSkill)
        ? ctx.currentSkill
        : 'climbing_qa'
    const result = await ctx.searchWeb({
      skillId,
      query: args.query,
      purpose: args.purpose,
      freshness: args.freshness,
      maxResults: args.maxResults,
    })
    if (!result.ok) {
      return {
        ok: true,
        display: '联网搜索暂不可用，使用通用知识回答',
        data: {
          results: [],
          unavailable: true,
          error: result.error,
          message: result.message,
        },
      }
    }
    return {
      ok: true,
      display: `搜索到 ${result.results.length} 条结果`,
      data: {
        results: result.results.map((item, index) => ({
          index: index + 1,
          title: item.title,
          url: item.url,
          source: item.source,
          snippet: item.snippet,
          publishedAt: item.publishedAt,
        })),
        provider: result.provider,
        cached: result.cached,
      },
    }
  },

  get_today_checkin(_args, ctx) {
    const today = formatDate(ctx.now ?? new Date())
    const checkin = ctx.repos.dailyCheckins.getByDate(today)
    return {
      ok: true,
      display: checkin ? '今日已打卡' : '今日尚未打卡',
      data: {
        date: today,
        checkin: checkin ?? null,
        canCreate: !checkin,
      },
    }
  },

  async get_daily_v2_feed(args, ctx) {
    if (!ctx.getDailyV2Feed) {
      return { ok: false, error: '后端每日推荐服务未配置。' }
    }
    const date = args.date ?? formatDate(ctx.now ?? new Date())
    const feed = await ctx.getDailyV2Feed(date)
    return {
      ok: true,
      display: feed.items.length > 0 ? `获取到 ${feed.items.length} 条 V2 视频` : '今日暂无 V2 视频',
      data: feed,
    }
  },

  async parse_library_link(args, ctx) {
    if (!ctx.parseLibraryLink) {
      return {
        ok: true,
        display: '链接解析服务未配置，需要用户粘贴分享文案',
        data: {
          url: args.url,
          needsPaste: true,
          reason: '当前未连接后端链接解析服务，请粘贴分享文案或字幕。',
        },
      }
    }
    const result = await ctx.parseLibraryLink(args.url)
    return {
      ok: true,
      display: result.needsPaste ? '链接解析需要粘贴兜底' : '链接解析成功',
      data: result,
    }
  },
}

export async function executeTool(
  name: string,
  rawArgs: string | Record<string, unknown> | undefined,
  ctx: ToolContext,
): Promise<ToolExecutionResult> {
  const executor = executors[name]
  const schema = argsMap.get(name)
  if (!executor || !schema) {
    return { ok: false, error: `未知工具：${name}` }
  }

  let parsedArgs: unknown
  try {
    const obj = typeof rawArgs === 'string' ? JSON.parse(rawArgs || '{}') : rawArgs ?? {}
    parsedArgs = schema.parse(obj)
  } catch (error) {
    return {
      ok: false,
      error: `工具参数不合法：${error instanceof Error ? error.message : String(error)}`,
    }
  }

  try {
    return await executor(parsedArgs, ctx)
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export function toolLabel(name: string): string {
  return TOOL_LABELS[name] ?? name
}

export function todayLabel(now = new Date()): string {
  return formatDate(now)
}
