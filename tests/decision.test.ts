import { describe, expect, it } from 'vitest'
import type { Checkin } from '@/core/domain/schema'
import { generatePlan } from '@/core/plan/generator'
import { validatePlan } from '@/core/plan/validator'
import { computeWeekVolume } from '@/core/plan/volume'
import { evaluateWeek } from '@/core/decision/kernel'
import { applyDecision } from '@/core/decision/apply'
import { getExerciseById } from '@/core/library/exercises'
import { THRESHOLDS } from '@/core/decision/thresholds'
import { demoCheckins, demoProfile, NOW } from './fixtures'

function setup() {
  const profile = demoProfile()
  const plan = generatePlan(profile, { now: NOW })
  const checkins = demoCheckins()
  return { profile, plan, checkins }
}

describe('决策内核与 4 周演示剧本', () => {
  it('阈值表包含冻结的安全阈值', () => {
    expect(THRESHOLDS.safetyPainEscalate.frozen).toBe(true)
    expect(THRESHOLDS.safetyPainDeload.frozen).toBe(true)
    expect(THRESHOLDS.safetyPainEscalate.value).toBe(7)
    expect(THRESHOLDS.safetyPainDeload.value).toBe(4)
  })

  it('W1：数据不足，默认 hold', () => {
    const { profile, plan, checkins } = setup()
    const decision = evaluateWeek({
      profile,
      plan,
      currentWeek: 1,
      checkins: [checkins[0]],
      now: NOW,
    })
    expect(decision.action).toBe('hold')
    expect(decision.changes).toEqual([])
    expect(decision.reason).toContain('观察')
  })

  it('W2：肩痛 4/10 触发 deload 40%，并移除加重动作', () => {
    const { profile, plan, checkins } = setup()
    const d1 = evaluateWeek({ profile, plan, currentWeek: 1, checkins: [checkins[0]], now: NOW })
    const d2 = evaluateWeek({
      profile,
      plan,
      currentWeek: 2,
      checkins: checkins.slice(0, 2),
      previousDecisions: [d1],
      previousDecision: d1,
      now: NOW,
    })
    expect(d2.action).toBe('deload')
    expect(d2.safety_flags).toContain('shoulder_pain')
    const volumeChange = d2.changes.find((change) => change.type === 'volume')
    expect(volumeChange?.to).toBe(0.6)

    const plan2 = applyDecision(plan, d2, profile, { now: NOW })
    expect(plan2.version).toBe(2)
    expect(computeWeekVolume(plan2.weeks[2])).toBeLessThan(computeWeekVolume(plan.weeks[2]))
    for (const day of plan2.weeks[2].days) {
      for (const block of day.blocks) {
        const exercise = getExerciseById(block.exerciseId)
        expect(exercise?.avoidIf.includes('shoulder') ?? false).toBe(false)
      }
    }
    const validation = validatePlan(plan2, profile)
    expect(validation.violations.filter((item) => item.severity === 'hard')).toEqual([])

    // 临时肩痛只影响目标周，不应改写未来周（例如第 7/8 周的悬垂举膝）
    const futureBefore = plan.weeks.slice(3)
    const futureAfter = plan2.weeks.slice(3)
    expect(JSON.stringify(futureAfter)).toBe(JSON.stringify(futureBefore))
  })

  it('W3：减量后无痛，按 ramp 恢复到 80%', () => {
    const { profile, plan, checkins } = setup()
    const d1 = evaluateWeek({ profile, plan, currentWeek: 1, checkins: [checkins[0]], now: NOW })
    const d2 = evaluateWeek({
      profile,
      plan,
      currentWeek: 2,
      checkins: checkins.slice(0, 2),
      previousDecisions: [d1],
      previousDecision: d1,
      now: NOW,
    })
    const plan2 = applyDecision(plan, d2, profile, { now: NOW })
    const d3 = evaluateWeek({
      profile,
      plan: plan2,
      currentWeek: 3,
      checkins: checkins.slice(0, 3),
      previousDecisions: [d1, d2],
      previousDecision: d2,
      now: NOW,
    })
    expect(d3.action).toBe('adjust')
    const change = d3.changes.find((item) => item.type === 'ramp')
    expect(change?.to).toBe(0.8)

    const plan3 = applyDecision(plan2, d3, profile, {
      previousDecision: d2,
      baselinePlan: plan,
      now: NOW,
    })
    expect(plan3.version).toBe(3)
    const baseline = computeWeekVolume(plan.weeks[3])
    const ramped = computeWeekVolume(plan3.weeks[3])
    expect(ramped).toBeGreaterThan(baseline * 0.55)
    expect(ramped).toBeLessThan(baseline * 0.95)
  })

  it('W4：连续两周达标，继续 ramp 到 90%', () => {
    const { profile, plan, checkins } = setup()
    const d1 = evaluateWeek({ profile, plan, currentWeek: 1, checkins: [checkins[0]], now: NOW })
    const d2 = evaluateWeek({
      profile,
      plan,
      currentWeek: 2,
      checkins: checkins.slice(0, 2),
      previousDecisions: [d1],
      previousDecision: d1,
      now: NOW,
    })
    const plan2 = applyDecision(plan, d2, profile, { now: NOW })
    const d3 = evaluateWeek({
      profile,
      plan: plan2,
      currentWeek: 3,
      checkins: checkins.slice(0, 3),
      previousDecisions: [d1, d2],
      previousDecision: d2,
      now: NOW,
    })
    const plan3 = applyDecision(plan2, d3, profile, {
      previousDecision: d2,
      baselinePlan: plan,
      now: NOW,
    })
    const d4 = evaluateWeek({
      profile,
      plan: plan3,
      currentWeek: 4,
      checkins: checkins.slice(0, 4),
      previousDecisions: [d1, d2, d3],
      previousDecision: d3,
      now: NOW,
    })
    expect(d4.action).toBe('adjust')
    const change = d4.changes.find((item) => item.type === 'ramp')
    expect(change?.to).toBe(0.9)
  })

  it('红旗症状直接 escalate，不自动改计划', () => {
    const { profile, plan, checkins } = setup()
    const redFlag: Checkin = {
      ...checkins[1],
      painMax: 7,
      painNature: ['sharp'],
    }
    const d1 = evaluateWeek({ profile, plan, currentWeek: 1, checkins: [checkins[0]], now: NOW })
    const d2 = evaluateWeek({
      profile,
      plan,
      currentWeek: 2,
      checkins: [checkins[0], redFlag],
      previousDecisions: [d1],
      previousDecision: d1,
      now: NOW,
    })
    expect(d2.action).toBe('escalate')
    expect(d2.changes).toEqual([])
    expect(d2.safety_flags).toContain('red_flag')
    expect(applyDecision(plan, d2, profile, { now: NOW })).toEqual(plan)
  })

  it('同一周重复评估幂等', () => {
    const { profile, plan, checkins } = setup()
    const a = evaluateWeek({ profile, plan, currentWeek: 2, checkins: checkins.slice(0, 2), now: NOW })
    const b = evaluateWeek({ profile, plan, currentWeek: 2, checkins: checkins.slice(0, 2), now: NOW })
    expect(a).toEqual(b)
    expect(a.decision_id).toBe(b.decision_id)
  })

  it('连续加量达到上限后 hold', () => {
    const { profile, plan, checkins } = setup()
    const fakeIncrease = {
      ...evaluateWeek({ profile, plan, currentWeek: 1, checkins: [checkins[0]], now: NOW }),
      action: 'adjust' as const,
      changes: [
        {
          type: 'volume' as const,
          target: 'weekly_volume',
          from: 1,
          to: 1.1,
          unit: 'ratio',
        },
      ],
    }
    const d = evaluateWeek({
      profile,
      plan,
      currentWeek: 4,
      checkins: checkins.slice(0, 4),
      previousDecisions: [fakeIncrease, fakeIncrease],
      previousDecision: fakeIncrease,
      now: NOW,
    })
    expect(d.action).toBe('hold')
    expect(d.hit_rules.some((rule) => rule.id === 'consecutive_increase_limit')).toBe(true)
  })
})
