import type {
  Checkin,
  Decision,
  DecisionAction,
  DecisionChange,
  HitRule,
  PainArea,
  Plan,
  Profile,
} from '../domain/schema'
import { getExerciseById } from '../library/exercises'
import { THRESHOLDS } from './thresholds'
import { PAIN_AREA_LABELS } from '../constants'
import { type AggregatedSignals, type LoadResponse, evidenceScore } from './evidence'
import { roundTo } from '../utils/rng'

export interface RuleEvaluationContext {
  profile: Profile
  plan: Plan
  targetWeek: number
  signals: AggregatedSignals
  loadResponse: LoadResponse
  checkins: Checkin[]
  previousDecisions: Decision[]
  previousDecision?: Decision
  evidence: number
}

export interface RuleHit {
  rule: HitRule
  action: DecisionAction
  changes: DecisionChange[]
  reason: string
  whatWouldChangeMind: string[]
  safetyFlags: string[]
  confidenceHint?: number
}

const RULE_META = {
  safetyRedFlag: {
    id: 'safety_red_flag',
    message: '红旗症状：锐痛/麻木/夜间痛/疼痛≥7',
    priority: 1,
    severity: 'safety' as const,
  },
  safetyPain: {
    id: 'safety_pain_deload',
    message: '疼痛 4–6：减量并移除加重动作',
    priority: 2,
    severity: 'safety' as const,
  },
  adherenceLow: {
    id: 'adherence_low',
    message: '完成度 <60% 连续 2 周',
    priority: 3,
    severity: 'adherence' as const,
  },
  sleepLow: {
    id: 'sleep_low',
    message: '睡眠 <6h 连续 5 天',
    priority: 4,
    severity: 'adherence' as const,
  },
  rpeHigh: {
    id: 'rpe_high',
    message: '主观用力程度 >8.5 连续 2 次',
    priority: 5,
    severity: 'load' as const,
  },
  progression: {
    id: 'progression',
    message: '完成度≥80% + 主观用力程度 ≤7 + 无痛 连续 2 周',
    priority: 6,
    severity: 'load' as const,
  },
  plateau: {
    id: 'performance_plateau',
    message: '表现平台 3 周 + 完成度≥80%',
    priority: 7,
    severity: 'performance' as const,
  },
  missingSignals: {
    id: 'missing_signals',
    message: '关键信号缺失 ≥2 项',
    priority: 8,
    severity: 'preference' as const,
  },
  ramp: {
    id: 'post_deload_ramp',
    message: '减量后恢复：80% ramp',
    priority: 6,
    severity: 'load' as const,
  },
  consecutiveLimit: {
    id: 'consecutive_increase_limit',
    message: '连续增量达到上限，先 hold',
    priority: 6,
    severity: 'load' as const,
  },
  defaultHold: {
    id: 'default_hold',
    message: '默认维持原计划',
    priority: 9,
    severity: 'performance' as const,
  },
}

export function makeHitRule(
  key: keyof typeof RULE_META,
  extra?: Partial<HitRule>,
): HitRule {
  return { ...RULE_META[key], ...extra }
}

function checkinAdherence(checkin: Checkin): number {
  return checkin.plannedSessions > 0
    ? checkin.completedSessions / checkin.plannedSessions
    : 0
}

function latestCheckin(checkins: Checkin[]): Checkin | undefined {
  const sorted = [...checkins].sort((a, b) => a.weekStart.localeCompare(b.weekStart))
  return sorted[sorted.length - 1]
}

function removeContraindicatedChanges(
  plan: Plan,
  targetWeek: number,
  painArea: PainArea,
): DecisionChange[] {
  if (painArea === 'none') return []
  const week = plan.weeks.find((item) => item.index === targetWeek)
  if (!week) return []
  const seen = new Set<string>()
  const changes: DecisionChange[] = []
  for (const day of week.days) {
    for (const block of day.blocks) {
      const exercise = getExerciseById(block.exerciseId)
      if (!exercise?.avoidIf.includes(painArea)) continue
      const key = `${day.dayOfWeek}:${block.exerciseId}`
      if (seen.has(key)) continue
      seen.add(key)
      changes.push({
        type: 'remove',
        target: block.exerciseId,
        exerciseId: block.exerciseId,
        dayOfWeek: day.dayOfWeek,
        note: `疼痛期移除 ${exercise.name}`,
      })
    }
  }
  return changes
}

function buildDeloadChanges(
  plan: Plan,
  targetWeek: number,
  painArea: PainArea,
): DecisionChange[] {
  const changes: DecisionChange[] = [
    {
      type: 'volume',
      target: 'weekly_volume',
      from: 1,
      to: 1 - THRESHOLDS.deloadVolume.value,
      unit: 'ratio',
      note: `容量 −${Math.round(THRESHOLDS.deloadVolume.value * 100)}%`,
    },
  ]
  if (['finger', 'shoulder', 'elbow', 'wrist'].includes(painArea)) {
    changes.push({
      type: 'load',
      target: 'finger_load',
      from: 1,
      to: 0.6,
      unit: 'ratio',
      note: '指力负荷降到 60%',
    })
  }
  changes.push(...removeContraindicatedChanges(plan, targetWeek, painArea))
  return changes
}

export function evaluateSafety(ctx: RuleEvaluationContext): RuleHit | null {
  const latest = latestCheckin(ctx.checkins)
  if (!latest) return null
  const painArea = latest.painLocation
  const redFlag =
    latest.painMax >= THRESHOLDS.safetyPainEscalate.value ||
    latest.painNature.some((nature) => ['sharp', 'night', 'numb'].includes(nature))
  if (redFlag) {
    return {
      rule: makeHitRule('safetyRedFlag'),
      action: 'escalate',
      changes: [],
      reason: `出现红旗症状（疼痛 ${latest.painMax}/10${
        painArea !== 'none' ? `，部位：${PAIN_AREA_LABELS[painArea]}` : ''
      }），先停止相关动作并建议就医评估，本轮不自动修改计划。`,
      whatWouldChangeMind: ['症状消失并经专业评估', '医生允许恢复训练'],
      safetyFlags: ['red_flag', ...(painArea !== 'none' ? [`${painArea}_pain`] : [])],
      confidenceHint: 0.92,
    }
  }
  if (latest.painMax >= THRESHOLDS.safetyPainDeload.value) {
    return {
      rule: makeHitRule('safetyPain'),
      action: 'deload',
      changes: buildDeloadChanges(ctx.plan, ctx.targetWeek, painArea),
      reason: `${
        painArea !== 'none' ? `${PAIN_AREA_LABELS[painArea]}疼痛` : '疼痛'
      } ${latest.painMax}/10，按安全门先减量 40%，移除加重动作，7 天后复评。`,
      whatWouldChangeMind: ['疼痛 ≤1 连续 7 天', '完成度 ≥80% 且无红旗症状'],
      safetyFlags: ['pain_4_6', ...(painArea !== 'none' ? [`${painArea}_pain`] : [])],
      confidenceHint: 0.9,
    }
  }
  return null
}

export function evaluateAdherence(ctx: RuleEvaluationContext): RuleHit | null {
  const sorted = [...ctx.checkins].sort((a, b) => a.weekStart.localeCompare(b.weekStart))
  const lastTwo = sorted.slice(-2)
  if (lastTwo.length < 2) return null
  if (!lastTwo.every((checkin) => checkinAdherence(checkin) < THRESHOLDS.adherenceHold.value)) {
    return null
  }
  return {
    rule: makeHitRule('adherenceLow'),
    action: 'hold',
    changes: [],
    reason: '连续 2 周完成度低于 60%，先维持负荷并排查时间/疲劳/动机障碍，必要时再减次数。',
    whatWouldChangeMind: ['完成度恢复到 ≥80% 连续 2 周', '补齐完成度数据'],
    safetyFlags: ['low_adherence'],
  }
}

export function evaluateSleep(ctx: RuleEvaluationContext): RuleHit | null {
  const latest = latestCheckin(ctx.checkins)
  if (!latest) return null
  if (latest.lowSleepDays < THRESHOLDS.sleepLowDays.value) return null
  return {
    rule: makeHitRule('sleepLow'),
    action: 'hold',
    changes: [],
    reason: `本周有 ${latest.lowSleepDays} 天睡眠不足 6 小时，恢复不足时不加量，先维持并优先补觉。`,
    whatWouldChangeMind: ['连续 5 天睡眠 ≥6.5h', '完成度 ≥80% 且 主观用力程度 ≤7'],
    safetyFlags: ['low_sleep'],
  }
}

export function evaluateRpe(ctx: RuleEvaluationContext): RuleHit | null {
  const sorted = [...ctx.checkins].sort((a, b) => a.weekStart.localeCompare(b.weekStart))
  const lastTwo = sorted.slice(-2)
  if (lastTwo.length < 2) return null
  if (!lastTwo.every((checkin) => checkin.avgRpe > THRESHOLDS.rpeHigh.value)) return null
  return {
    rule: makeHitRule('rpeHigh'),
    action: 'adjust',
    changes: [
      {
        type: 'volume',
        target: 'weekly_volume',
        from: 1,
        to: 0.85,
        unit: 'ratio',
        note: '容量 −15%',
      },
    ],
    reason: '连续 2 次主观用力程度 >8.5，说明负荷偏高，本周容量下调 15%，强度保持不变。',
    whatWouldChangeMind: ['主观用力程度回到 ≤7 连续 2 次', '完成度 ≥80% 且无痛'],
    safetyFlags: ['high_rpe'],
  }
}

export function evaluateRamp(ctx: RuleEvaluationContext): RuleHit | null {
  if (ctx.previousDecision?.action !== 'deload') return null
  const latest = latestCheckin(ctx.checkins)
  if (!latest) return null
  if (latest.painMax !== 0) return null
  if (checkinAdherence(latest) < THRESHOLDS.adherenceGood.value) return null

  const previousVolumeChange = ctx.previousDecision.changes.find(
    (change) => change.type === 'volume' && change.to != null,
  )
  const currentFactor = previousVolumeChange?.to ?? 0.6
  return {
    rule: makeHitRule('ramp'),
    action: 'adjust',
    changes: [
      {
        type: 'ramp',
        target: 'weekly_volume',
        from: currentFactor,
        to: THRESHOLDS.rampStart.value,
        unit: 'ratio',
        note: `恢复到基线的 ${Math.round(THRESHOLDS.rampStart.value * 100)}%`,
      },
    ],
    reason: `上次减量后疼痛消失、完成度 ${Math.round(
      checkinAdherence(latest) * 100,
    )}%，按 ramp 规则先恢复到 80%，不直接回到 100%。`,
    whatWouldChangeMind: ['疼痛 ≥4 或出现锐痛', '完成度 <60% 连续 2 周'],
    safetyFlags: [],
    confidenceHint: 0.78,
  }
}

export function evaluateProgression(ctx: RuleEvaluationContext): RuleHit | null {
  const sorted = [...ctx.checkins].sort((a, b) => a.weekStart.localeCompare(b.weekStart))
  const lastTwo = sorted.slice(-2)
  if (lastTwo.length < 2) return null
  const good = lastTwo.every(
    (checkin) =>
      checkinAdherence(checkin) >= THRESHOLDS.adherenceGood.value &&
      checkin.avgRpe <= THRESHOLDS.rpeGood.value &&
      checkin.painMax === 0,
  )
  if (!good) return null
  if (ctx.evidence < THRESHOLDS.evidenceAdjust.value) return null

  // deload 后的 ramp 状态：80% → 90% → 100%
  const lastRamp = [...ctx.previousDecisions]
    .reverse()
    .flatMap((decision) =>
      decision.changes
        .filter((change) => change.type === 'ramp' && change.to != null)
        .map((change) => ({ decision, target: change.to as number, from: change.from ?? 0.8 })),
    )[0]
  if (lastRamp && lastRamp.target < 1) {
    const next = roundTo(Math.min(1, lastRamp.target + 0.1), 2)
    return {
      rule: makeHitRule('progression'),
      action: 'adjust',
      changes: [
        {
          type: 'ramp',
          target: 'weekly_volume',
          from: lastRamp.target,
          to: next,
          unit: 'ratio',
          note: `ramp 到基线的 ${Math.round(next * 100)}%`,
        },
      ],
      reason: `上次 ramp 到 ${Math.round(lastRamp.target * 100)}%，本周继续到 ${Math.round(
        next * 100,
      )}%，不直接跳回 100%。`,
      whatWouldChangeMind: ['疼痛 ≥4 或出现锐痛', '主观用力程度 >8.5 连续 2 次'],
      safetyFlags: [],
      confidenceHint: 0.78,
    }
  }

  const increases = ctx.previousDecisions.filter(
    (decision) =>
      decision.action === 'adjust' &&
      decision.changes.some(
        (change) => change.type === 'volume' && change.to != null && change.to > 1,
      ),
  )
  if (increases.length >= THRESHOLDS.maxConsecutiveIncrease.value) {
    return {
      rule: makeHitRule('consecutiveLimit'),
      action: 'hold',
      changes: [],
      reason: '已经连续 2 周加量，按规则先 hold 一周，再评估是否继续进阶。',
      whatWouldChangeMind: ['完成度 ≥80% 且 主观用力程度 ≤7 再持续 1 周', '出现疼痛或 主观用力程度升高'],
      safetyFlags: [],
    }
  }

  return {
    rule: makeHitRule('progression'),
    action: 'adjust',
    changes: [
      {
        type: 'volume',
        target: 'weekly_volume',
        from: 1,
        to: 1 + THRESHOLDS.increaseVolume.value,
        unit: 'ratio',
        note: '容量 +10%',
      },
      {
        type: 'load',
        target: 'finger_load',
        from: 1,
        to: 1 + THRESHOLDS.increaseFinger.value,
        unit: 'ratio',
        note: '指力负荷 +5%',
      },
    ],
    reason: '连续两周完成度 ≥80%、主观用力程度 ≤7 且无痛，容量 +10%，指力负荷 +5%，逐步渐进。',
    whatWouldChangeMind: ['疼痛 ≥4 或出现锐痛', '主观用力程度 >8.5 连续 2 次'],
    safetyFlags: [],
    confidenceHint: 0.8,
  }
}

export function evaluatePlateau(ctx: RuleEvaluationContext): RuleHit | null {
  if (ctx.checkins.length < 3) return null
  const sorted = [...ctx.checkins].sort((a, b) => a.weekStart.localeCompare(b.weekStart))
  const lastThree = sorted.slice(-3)
  const adherenceGood = lastThree.every(
    (checkin) => checkinAdherence(checkin) >= THRESHOLDS.adherenceGood.value,
  )
  if (!adherenceGood) return null
  const grades = lastThree.map((checkin) => checkin.maxGrade).filter(Boolean)
  if (grades.length < 3) return null
  // 只有三条都低于/等于基线时才算平台；具体难度比较交给调用方的表现数据
  if (ctx.signals.performanceScore > 0) return null
  return {
    rule: makeHitRule('plateau'),
    action: 'adjust',
    changes: [
      {
        type: 'stimulus',
        target: 'weekly_stimulus',
        from: 0,
        to: 1,
        note: '换刺激：最大力量 → 爆发力/技术',
      },
    ],
    reason: '表现连续 3 周没有提升且完成度良好，继续堆同一刺激收益下降，建议换训练刺激。',
    whatWouldChangeMind: ['表现出现提升', '疼痛或恢复指标恶化'],
    safetyFlags: [],
    confidenceHint: 0.62,
  }
}

export function evaluateMissingSignals(ctx: RuleEvaluationContext): RuleHit | null {
  if (ctx.signals.missingSignals.length < 2) return null
  return {
    rule: makeHitRule('missingSignals'),
    action: 'hold',
    changes: [],
    reason: `关键信号缺失（${ctx.signals.missingSignals.join('、')}），证据不足，先维持原计划。请补充睡眠、疼痛或完成度数据。`,
    whatWouldChangeMind: ['补齐缺失信号', '连续 2 周数据完整且完成度 ≥80%'],
    safetyFlags: ['low_data_quality'],
    confidenceHint: 0.5,
  }
}

export function evaluateDefaultHold(ctx: RuleEvaluationContext): RuleHit {
  const latest = latestCheckin(ctx.checkins)
  const adherence = latest ? checkinAdherence(latest) : 0
  return {
    rule: makeHitRule('defaultHold'),
    action: 'hold',
    changes: [],
    reason:
      ctx.checkins.length < THRESHOLDS.minObservationCheckins.value
        ? '目前只有 1 周有效数据，观察窗不足，先维持原计划，至少累计 2 周再判断是否调整。'
        : `本周完成度 ${Math.round(adherence * 100)}%，状态稳定，默认维持原计划。`,
    whatWouldChangeMind: ['完成度 ≥80% 且无痛连续 2 周', '疼痛 ≥4 或出现锐痛'],
    safetyFlags: [],
    confidenceHint: roundTo(0.5 + ctx.evidence * 0.2, 2),
  }
}

export function ruleDescription(hit: RuleHit): string {
  return hit.rule.message
}
