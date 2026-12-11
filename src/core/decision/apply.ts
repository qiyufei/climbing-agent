import {
  PlanSchema,
  type Decision,
  type PainArea,
  type Plan,
  type PlanWarning,
  type Profile,
} from '../domain/schema'
import { getExerciseById } from '../library/exercises'
import { repairPlan } from '../plan/repair'
import { computeWeekVolume } from '../plan/volume'
import { validatePlan } from '../plan/validator'

export interface ApplyDecisionOptions {
  previousDecision?: Decision
  baselinePlan?: Plan
  painArea?: PainArea
  version?: number
  now?: string
}

function painAreaFromDecision(decision: Decision): PainArea {
  for (const flag of decision.safety_flags) {
    const match = flag.match(/^(finger|shoulder|elbow|wrist|knee|back|hip|ankle)_pain$/)
    if (match) return match[1] as PainArea
  }
  return 'none'
}

function roundFactor(value: number): number {
  return Math.round(value * 1000) / 1000
}

export function applyDecision(
  planInput: Plan,
  decision: Decision,
  profile: Profile,
  options: ApplyDecisionOptions = {},
): Plan {
  if (decision.action === 'hold' || decision.action === 'escalate') return planInput

  const plan = PlanSchema.parse(JSON.parse(JSON.stringify(planInput)))
  const targetWeek = plan.weeks.find((week) => week.index === decision.target_week)
  if (!targetWeek) return planInput

  const warnings: PlanWarning[] = []
  const volumeChange = decision.changes.find(
    (change) => change.type === 'volume' || change.type === 'ramp',
  )

  let factor = 1
  if (volumeChange) {
    if (volumeChange.type === 'ramp') {
      const desiredRatio = volumeChange.to ?? 0.8
      const currentFactor = volumeChange.from ?? 0.6
      const baselineWeek = options.baselinePlan?.weeks.find(
        (week) => week.index === decision.target_week,
      )
      const currentVolume = computeWeekVolume(targetWeek)
      if (baselineWeek && baselineWeek.targetVolume > 0 && currentVolume > 0) {
        const desiredVolume = baselineWeek.targetVolume * desiredRatio
        factor = roundFactor(desiredVolume / currentVolume)
      } else {
        factor = roundFactor(desiredRatio / Math.max(currentFactor, 0.01))
      }
    } else {
      const from = volumeChange.from ?? 1
      const to = volumeChange.to ?? 1
      factor = roundFactor(to / Math.max(from, 0.01))
    }
  }

  for (const change of decision.changes) {
    if (change.type === 'remove') {
      for (const day of targetWeek.days) {
        if (change.dayOfWeek != null && day.dayOfWeek !== change.dayOfWeek) continue
        day.blocks = day.blocks.filter((block) => block.exerciseId !== change.exerciseId)
      }
      continue
    }
    if (change.type === 'load' && !volumeChange) {
      const loadFactor = roundFactor((change.to ?? 1) / Math.max(change.from ?? 1, 0.01))
      for (const day of targetWeek.days) {
        for (const block of day.blocks) {
          const exercise = getExerciseById(block.exerciseId)
          if (exercise?.capability !== 'finger_strength') continue
          if (block.dose.sets != null) {
            block.dose.sets = Math.max(1, Math.round(block.dose.sets * loadFactor))
          }
        }
      }
    }
    if (change.type === 'frequency' || change.type === 'stimulus') {
      warnings.push({
        code: `unsupported_change_${change.type}`,
        message: `当前版本暂不自动应用 ${change.type} 变更，已保留其它调整`,
        severity: 'info',
        week: targetWeek.index,
      })
    }
  }

  if (factor !== 1) {
    for (const day of targetWeek.days) {
      for (const block of day.blocks) {
        if (block.role === 'warmup' || block.role === 'cooldown') continue
        block.minutes = Math.max(4, Math.round(block.minutes * factor))
        if (block.dose.sets != null) {
          block.dose.sets = Math.max(1, Math.round(block.dose.sets * factor))
        }
        if (block.dose.durationMin != null) {
          block.dose.durationMin = Math.max(3, block.minutes)
        }
      }
      day.totalMinutes = day.blocks.reduce((sum, block) => sum + block.minutes, 0)
    }
  }

  const painArea = options.painArea ?? painAreaFromDecision(decision)
  const repaired = repairPlan(plan, profile, painArea, decision.target_week)
  warnings.push(...repaired.warnings)

  const version = options.version ?? plan.version + 1
  const nextPlan: Plan = {
    ...repaired.plan,
    version,
    planId: `p_${repaired.plan.profileHash.slice(0, 8)}_v${version}`,
    generatedAt: options.now ?? new Date().toISOString(),
    warnings: [
      ...repaired.plan.warnings,
      {
        code: 'decision_applied',
        message: `已应用决策 ${decision.decision_id}：${decision.action}`,
        severity: 'info',
        week: decision.target_week,
      },
      ...warnings,
    ],
  }
  nextPlan.weeks = nextPlan.weeks.map((week) =>
    week.index === targetWeek.index
      ? { ...week, targetVolume: computeWeekVolume(week) }
      : week,
  )

  const validation = validatePlan(nextPlan, profile, {
    painAreas: [painArea],
    painWeek: decision.target_week,
  })
  const hard = validation.violations.filter((violation) => violation.severity === 'hard')
  if (hard.length > 0) {
    const secondRepair = repairPlan(nextPlan, profile, painArea, decision.target_week)
    nextPlan.warnings = [
      ...nextPlan.warnings,
      ...secondRepair.warnings,
      ...hard.map((violation) => ({
        code: `validation_${violation.property}`,
        message: violation.message,
        severity: 'warning' as const,
      })),
    ]
    return PlanSchema.parse(secondRepair.plan)
  }

  return PlanSchema.parse(nextPlan)
}
