import {
  PlanSchema,
  type Decision,
  type PendingProposal,
  type Plan,
  type PlanVersion,
} from '../core/domain/schema'
import type { DecisionRecord } from '../core/versioning/types'
import type { Repositories } from './repositories'
import { evaluateWeek } from '../core/decision/kernel'
import { applyDecision } from '../core/decision/apply'
import { diffPlans } from '../core/plan/diff'
import { generatePlan } from '../core/plan/generator'
import { computeWeekVolume } from '../core/plan/volume'
import { planStartDate, planWeekForDate } from '../core/plan/schedule'
import { validatePlan } from '../core/plan/validator'
import { newId } from '../core/utils/ids'
import { isDecisionFresh } from '../core/versioning/freshness'
import { effectiveWeeklyCheckins } from './dailyCheckinService'

export interface EvaluateAndRecordResult {
  decision: Decision
  record: DecisionRecord
  cached: boolean
}

export function evaluateAndRecordWeek(
  repos: Repositories,
  weekStart: string,
  options: { now?: string; model?: string } = {},
): EvaluateAndRecordResult {
  const profile = repos.profile.get()
  if (!profile) throw new Error('尚未建档。')
  const current = repos.plans.getCurrent()
  if (!current) throw new Error('还没有训练计划。')

  const checkins = effectiveWeeklyCheckins(repos, current.plan)
  const checkin = checkins.find((item) => item.weekStart === weekStart)
  if (!checkin) throw new Error('找不到这一周的打卡记录。')

  const existing = repos.decisions.getByWeek(weekStart)
  if (existing && isDecisionFresh(existing, checkin)) {
    return { decision: existing.decision, record: existing, cached: true }
  }

  const planWeek = planWeekForDate(current.plan, weekStart)
  if (!planWeek) throw new Error('这一周不在当前计划范围内。')

  const previousRecords = repos.decisions
    .list()
    .filter((item) => item.weekStart < weekStart)
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
  const previousDecisions = previousRecords.map((record) => record.decision)
  const decision = evaluateWeek({
    profile,
    plan: current.plan,
    currentWeek: planWeek,
    checkins: checkins.filter((item) => item.weekStart <= weekStart),
    previousDecisions,
    previousDecision: previousDecisions[previousDecisions.length - 1],
    now: options.now ?? new Date().toISOString(),
  })

  const record = repos.decisions.upsert({
    weekStart,
    decision,
    planVersionBefore: current.version,
    outcome:
      decision.action === 'hold' || decision.action === 'escalate' ? 'auto_hold' : 'proposed',
    model: options.model,
    checkinUpdatedAt: checkin.submittedAt,
    createdAt: decision.created_at,
  })

  return { decision, record, cached: false }
}

export function createProposalForDecision(
  repos: Repositories,
  decisionId: string,
  options: { now?: string } = {},
): PendingProposal | undefined {
  const record = repos.decisions.getById(decisionId)
  if (!record) throw new Error('找不到对应决策。')
  if (record.decision.action === 'hold' || record.decision.action === 'escalate') return undefined

  const current = repos.plans.getCurrent()
  const profile = repos.profile.get()
  if (!current || !profile) throw new Error('计划或画像缺失。')
  if (current.version !== record.planVersionBefore) {
    throw new Error(`计划已从 v${record.planVersionBefore} 更新到 v${current.version}，请重新评估。`)
  }

  const baseMatch = /plan_v(\d+)/.exec(record.decision.rollback_to)
  const baselineVersion = baseMatch ? Number(baseMatch[1]) : record.planVersionBefore
  const baseline = repos.plans.getVersion(baselineVersion)
  const previousRecord = repos.decisions
    .list()
    .filter((item) => item.weekStart < record.weekStart)
    .slice(-1)[0]

  const now = options.now ?? new Date().toISOString()
  const newPlan = applyDecision(current.plan, record.decision, profile, {
    previousDecision: previousRecord?.decision,
    baselinePlan: baseline?.plan,
    now,
  })
  const diff = diffPlans(current.plan, newPlan)
  return repos.proposals.save({
    id: newId('prop'),
    baseVersion: current.version,
    decisionId: record.decision.decision_id,
    newPlan,
    diff,
    summary: record.decision.reason,
    status: 'pending',
    createdAt: now,
  })
}

export function applyPendingProposal(
  repos: Repositories,
  options: { now?: string } = {},
): PlanVersion {
  const proposal = repos.proposals.getPending()
  if (!proposal) throw new Error('没有待确认的变更提案。')
  const current = repos.plans.getCurrent()
  if (!current) throw new Error('当前计划不存在。')
  if (current.version !== proposal.baseVersion) {
    throw new Error(`计划已更新到 v${current.version}，该提案基于 v${proposal.baseVersion}，请重新生成。`)
  }

  const now = options.now ?? new Date().toISOString()
  const saved = repos.plans.saveVersion(
    {
      ...proposal.newPlan,
      generatedAt: now,
    },
    {
      baseVersion: proposal.baseVersion,
      decisionId: proposal.decisionId,
      action: proposal.decisionId ? 'agent_change' : 'regenerate',
      note: proposal.summary.slice(0, 80),
      createdAt: now,
    },
  )

  if (proposal.decisionId) {
    const record = repos.decisions.getById(proposal.decisionId)
    if (record) {
      repos.decisions.upsert({
        ...record,
        outcome: 'applied',
        planVersionAfter: saved.version,
      })
    }
  }
  repos.proposals.clear()
  return saved
}

export function rejectPendingProposal(
  repos: Repositories,
  note = '用户选择保持原计划',
): void {
  const proposal = repos.proposals.getPending()
  if (!proposal) return
  if (proposal.decisionId) {
    const record = repos.decisions.getById(proposal.decisionId)
    if (record) {
      repos.decisions.upsert({
        ...record,
        outcome: 'rejected',
        userNote: note,
      })
    }
  }
  repos.proposals.clear()
}

export function regenerateProposal(
  repos: Repositories,
  reason = '根据当前画像重新生成计划',
  options: { now?: string } = {},
): PendingProposal {
  const profile = repos.profile.get()
  const current = repos.plans.getCurrent()
  if (!profile || !current) throw new Error('画像或计划缺失。')
  const now = options.now ?? new Date().toISOString()
  const newPlan = generatePlan(profile, {
    version: current.version + 1,
    seedSalt: `${now}|${reason}`,
    now,
    startDate: planStartDate(current.plan),
  })
  const diff = diffPlans(current.plan, newPlan)
  return repos.proposals.save({
    id: newId('prop'),
    baseVersion: current.version,
    newPlan,
    diff,
    summary: reason,
    status: 'pending',
    createdAt: now,
  })
}

export interface ManualAdjustInput {
  week: number
  dayOfWeek: number
  exerciseId: string
  sets?: number
  holdSec?: number
  minutes?: number
  reason?: string
}

export function createManualAdjustProposal(
  repos: Repositories,
  input: ManualAdjustInput,
  options: { now?: string } = {},
): PendingProposal {
  const profile = repos.profile.get()
  const current = repos.plans.getCurrent()
  if (!profile || !current) throw new Error('画像或计划缺失。')

  const now = options.now ?? new Date().toISOString()
  const plan: Plan = PlanSchema.parse(JSON.parse(JSON.stringify(current.plan)))
  const week = plan.weeks.find((item) => item.index === input.week)
  const day = week?.days.find((item) => item.dayOfWeek === input.dayOfWeek)
  const block = day?.blocks.find((item) => item.exerciseId === input.exerciseId)
  if (!week || !day || !block) throw new Error('找不到要调整的动作。')

  if (input.sets != null) block.dose.sets = Math.max(1, Math.round(input.sets))
  if (input.holdSec != null) block.dose.holdSec = Math.max(1, Math.round(input.holdSec))
  if (input.minutes != null) {
    block.minutes = Math.max(1, Math.round(input.minutes))
    block.dose.durationMin = block.minutes
  }
  day.totalMinutes = day.blocks.reduce((sum, item) => sum + item.minutes, 0)
  week.targetVolume = computeWeekVolume(week)

  plan.version = current.version + 1
  plan.planId = `p_${plan.profileHash.slice(0, 8)}_v${plan.version}`
  plan.generatedAt = now
  plan.warnings = [
    ...plan.warnings,
    {
      code: 'manual_adjust',
      message: input.reason || '用户手动调整',
      severity: 'info',
      week: input.week,
    },
  ]

  const validation = validatePlan(plan, profile)
  const diff = diffPlans(current.plan, plan)
  return repos.proposals.save({
    id: newId('prop'),
    baseVersion: current.version,
    newPlan: plan,
    diff,
    summary:
      validation.ok
        ? input.reason || '手动微调剂量'
        : `手动微调（有 ${validation.violations.filter((item) => item.severity === 'hard').length} 项冲突，确认后再应用）`,
    status: 'pending',
    createdAt: now,
  })
}
