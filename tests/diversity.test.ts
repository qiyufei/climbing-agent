import { describe, expect, it } from 'vitest'
import { generatePlan } from '@/core/plan/generator'
import { validatePlan } from '@/core/plan/validator'
import { demoProfile, DEMO_NOW } from '@/core/demo/seed'
import { getExerciseById } from '@/core/library/exercises'
import { isEquipmentSubset } from '@/core/library/query'
import type { Plan } from '@/core/domain/schema'

interface DiversityStats {
  distinct: number
  blocks: number
  maxRepeat: number
  hollowCount: number
  coreDistinct: number
  counts: Record<string, number>
}

function stats(plan: Plan): DiversityStats {
  const counts: Record<string, number> = {}
  const core = new Set<string>()
  let blocks = 0
  for (const week of plan.weeks) {
    for (const day of week.days) {
      for (const block of day.blocks) {
        if (block.role === 'warmup' || block.role === 'cooldown') continue
        blocks += 1
        counts[block.exerciseId] = (counts[block.exerciseId] ?? 0) + 1
        const exercise = getExerciseById(block.exerciseId)
        if (exercise?.capability === 'core_strength') core.add(block.exerciseId)
      }
    }
  }
  return {
    distinct: Object.keys(counts).length,
    blocks,
    maxRepeat: Math.max(0, ...Object.values(counts)),
    hollowCount: counts['strength.core.hollow_hold'] ?? 0,
    coreDistinct: core.size,
    counts,
  }
}

describe('动作多样性', () => {
  it('墙 + 抱石器械下动作池足够大，且没有 Hollow hold', () => {
    const profile = demoProfile({ equipment: ['wall', 'boulder'], level: 'intermediate' })
    const plan = generatePlan(profile, { now: DEMO_NOW })
    const s = stats(plan)
    expect(validatePlan(plan, profile).hardCount).toBe(0)
    expect(s.distinct).toBeGreaterThanOrEqual(18)
    expect(s.coreDistinct).toBeGreaterThanOrEqual(3)
    expect(s.hollowCount).toBe(0)
    expect(s.maxRepeat).toBeLessThanOrEqual(8)
  })

  it('完全无器械也能生成自重计划，且没有 Hollow hold', () => {
    const profile = demoProfile({
      equipment: ['none'],
      level: 'beginner',
      planWeeks: 4,
      daysPerWeek: 3,
    })
    const plan = generatePlan(profile, { now: DEMO_NOW })
    const s = stats(plan)
    expect(validatePlan(plan, profile).hardCount).toBe(0)
    expect(plan.weeks).toHaveLength(4)
    expect(s.distinct).toBeGreaterThanOrEqual(8)
    expect(s.coreDistinct).toBeGreaterThanOrEqual(3)
    expect(s.hollowCount).toBe(0)
    expect(s.maxRepeat).toBeLessThanOrEqual(12)

    for (const week of plan.weeks) {
      for (const day of week.days) {
        for (const block of day.blocks) {
          const exercise = getExerciseById(block.exerciseId)
          expect(exercise).toBeDefined()
          expect(isEquipmentSubset(exercise!.equipment, ['none'])).toBe(true)
        }
      }
    }
  })

  it('完整器械下动作池更大，且没有 Hollow hold', () => {
    const profile = demoProfile()
    const plan = generatePlan(profile, { now: DEMO_NOW })
    const s = stats(plan)
    expect(validatePlan(plan, profile).hardCount).toBe(0)
    expect(s.distinct).toBeGreaterThanOrEqual(25)
    expect(s.hollowCount).toBe(0)
    expect(s.coreDistinct).toBeGreaterThanOrEqual(5)
  })
})
