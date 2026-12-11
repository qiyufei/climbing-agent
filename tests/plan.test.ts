import { describe, expect, it } from 'vitest'
import { PlanSchema } from '@/core/domain/schema'
import { generatePlan } from '@/core/plan/generator'
import { validatePlan } from '@/core/plan/validator'
import { diffPlans } from '@/core/plan/diff'
import { computeWeekVolume } from '@/core/plan/volume'
import { demoProfile, NOW } from './fixtures'

describe('确定性计划生成器', () => {
  it('生成 8 周 × 3 天的计划并通过 P1–P12 硬约束', () => {
    const profile = demoProfile()
    const plan = generatePlan(profile, { now: NOW })
    expect(PlanSchema.safeParse(plan).success).toBe(true)
    expect(plan.weeks).toHaveLength(8)
    expect(plan.weeks.every((week) => week.days.length === 3)).toBe(true)

    const validation = validatePlan(plan, profile)
    const hard = validation.violations.filter((item) => item.severity === 'hard')
    expect(hard, JSON.stringify(hard, null, 2)).toEqual([])
    expect(validation.ok).toBe(true)
  })

  it('同 profile + 同版本 + 同种子可复现', () => {
    const profile = demoProfile()
    const a = generatePlan(profile, { now: NOW })
    const b = generatePlan(profile, { now: NOW })
    expect(a).toEqual(b)
  })

  it('不同种子会改变动作组合，但结构一致', () => {
    const profile = demoProfile()
    const a = generatePlan(profile, { now: NOW, seedSalt: 'a' })
    const b = generatePlan(profile, { now: NOW, seedSalt: 'b' })
    expect(a.weeks.length).toBe(b.weeks.length)
    expect(JSON.stringify(a.weeks)).not.toBe(JSON.stringify(b.weeks))
  })

  it('器械受限时只使用用户拥有的器械', () => {
    const profile = demoProfile({ equipment: ['wall', 'boulder'] })
    const plan = generatePlan(profile, { now: NOW })
    const validation = validatePlan(plan, profile)
    expect(validation.violations.filter((v) => v.property === 'P2')).toEqual([])
  })

  it('肩痛时排除加重动作', () => {
    const profile = demoProfile({ painAreas: ['shoulder'] })
    const plan = generatePlan(profile, { now: NOW })
    const validation = validatePlan(plan, profile)
    expect(validation.violations.filter((v) => v.property === 'P7')).toEqual([])
  })

  it.each([4, 8, 12] as const)('支持 %i 周周期，且减量周明显减量', (weeks) => {
    const profile = demoProfile({ planWeeks: weeks, level: 'advanced' })
    const plan = generatePlan(profile, { now: NOW })
    expect(plan.weeks).toHaveLength(weeks)
    const deloads = plan.weeks.filter((week) => week.isDeload)
    expect(deloads.length).toBeGreaterThan(0)
    const baseline = Math.max(
      ...plan.weeks.filter((week) => !week.isDeload).map((week) => computeWeekVolume(week)),
    )
    for (const week of deloads) {
      expect(computeWeekVolume(week)).toBeLessThanOrEqual(baseline * 0.61)
    }
  })

  it('diff 能描述两个版本的结构变化', () => {
    const profile = demoProfile()
    const a = generatePlan(profile, { now: NOW })
    const b = generatePlan(profile, { now: NOW, version: 2, seedSalt: 'changed' })
    const diff = diffPlans(a, b)
    expect(diff.fromVersion).toBe(1)
    expect(diff.toVersion).toBe(2)
    expect(diff.changes.length).toBeGreaterThan(0)
    expect(diff.summary.length).toBeGreaterThan(0)
  })
})
