import {
  DecisionSchema,
  type Decision,
  type Plan,
  type Profile,
} from '../domain/schema'
import { POLICY_VERSION } from '../constants'
import { clamp, roundTo } from '../utils/rng'
import {
  aggregateCheckins,
  buildEvidenceItems,
  computeLoadResponse,
  evidenceScore,
} from './evidence'
import {
  evaluateAdherence,
  evaluateDefaultHold,
  evaluateMissingSignals,
  evaluatePlateau,
  evaluateProgression,
  evaluateRamp,
  evaluateRpe,
  evaluateSafety,
  evaluateSleep,
  type RuleEvaluationContext,
  type RuleHit,
} from './rules'
import type { Checkin } from '../domain/schema'

export interface EvaluateWeekInput {
  profile: Profile
  plan: Plan
  currentWeek: number
  checkins: Checkin[]
  previousDecisions?: Decision[]
  previousDecision?: Decision
  now?: string
}

const HOLD_PRIORITY = ['adherence_low', 'sleep_low', 'consecutive_increase_limit', 'missing_signals']

function chooseConservative(hits: RuleHit[], fallback: RuleHit): RuleHit {
  if (hits.length === 0) return fallback
  const holds = hits.filter((hit) => hit.action === 'hold')
  if (holds.length > 0) {
    return [...holds].sort((a, b) => a.rule.priority - b.rule.priority)[0]
  }
  const order = ['post_deload_ramp', 'progression', 'rpe_high', 'performance_plateau']
  return [...hits].sort(
    (a, b) => order.indexOf(a.rule.id) - order.indexOf(b.rule.id) || a.rule.priority - b.rule.priority,
  )[0]
}

export function evaluateWeek(input: EvaluateWeekInput): Decision {
  const { profile, plan, currentWeek } = input
  const previousDecisions = input.previousDecisions ?? (input.previousDecision ? [input.previousDecision] : [])
  const previousDecision =
    input.previousDecision ?? previousDecisions[previousDecisions.length - 1]

  const sortedCheckins = [...input.checkins].sort((a, b) =>
    a.weekStart.localeCompare(b.weekStart),
  )
  const signals = aggregateCheckins(sortedCheckins, profile)
  const loadResponse = computeLoadResponse(sortedCheckins, profile)
  const evidence = evidenceScore(signals, loadResponse)
  const targetWeek = Math.min(plan.weeks.length, Math.max(1, currentWeek + 1))

  const ctx: RuleEvaluationContext = {
    profile,
    plan,
    targetWeek,
    signals,
    loadResponse,
    checkins: sortedCheckins,
    previousDecisions,
    previousDecision,
    evidence,
  }

  const safety = evaluateSafety(ctx)
  if (safety) {
    return finalizeDecision(safety, ctx, [safety], currentWeek, targetWeek, input.now)
  }

  const hits = [
    evaluateAdherence(ctx),
    evaluateSleep(ctx),
    evaluateRamp(ctx),
    evaluateProgression(ctx),
    evaluateRpe(ctx),
    evaluatePlateau(ctx),
    evaluateMissingSignals(ctx),
  ].filter((hit): hit is RuleHit => Boolean(hit))

  const fallback = evaluateDefaultHold(ctx)
  const chosen = chooseConservative(hits, fallback)
  const allHits = hits.length > 0 ? [...hits] : [fallback]

  return finalizeDecision(chosen, ctx, allHits, currentWeek, targetWeek, input.now)
}

function finalizeDecision(
  chosen: RuleHit,
  ctx: RuleEvaluationContext,
  hits: RuleHit[],
  week: number,
  targetWeek: number,
  now?: string,
): Decision {
  const uniqueHitRules = new Map<string, RuleHit>()
  for (const hit of hits) uniqueHitRules.set(hit.rule.id, hit)
  const hitRules = [...uniqueHitRules.values()].map((hit) => hit.rule)

  const conflictNote =
    hits.length > 1
      ? `（同时命中 ${hits.map((hit) => hit.rule.message).join('；')}，按保守优先选择「${chosen.action}」）`
      : ''

  const baseConfidence =
    chosen.confidenceHint ??
    clamp(0.45 + ctx.evidence * 0.35 + ctx.signals.dataQuality * 0.2, 0.3, 0.95)

  return DecisionSchema.parse({
    decision_id: `dec_w${week}_to${targetWeek}_${chosen.action}`,
    week,
    target_week: targetWeek,
    action: chosen.action,
    changes: chosen.changes,
    reason: `${chosen.reason}${conflictNote}`,
    evidence: buildEvidenceItems(ctx.signals, ctx.loadResponse),
    confidence: roundTo(baseConfidence, 2),
    rollback_to: `plan_v${ctx.plan.version}`,
    what_would_change_mind: chosen.whatWouldChangeMind,
    safety_flags: chosen.safetyFlags,
    hit_rules: hitRules,
    policy_version: POLICY_VERSION,
    created_at: now ?? new Date().toISOString(),
  })
}
