import { describe, expect, it } from 'vitest'
import { runDemoScenario } from '@/core/demo/seed'
import { computeWeekVolume } from '@/core/plan/volume'
import { MemoryKeyValueStore } from '@/services/memoryStore'
import { createRepositories } from '@/services/repositories'
import { seedDemoData } from '@/services/demo'

describe('W1–W4 演示剧本', () => {
  it('动作序列为 hold / deload / ramp 80% / ramp 90%', () => {
    const result = runDemoScenario()
    expect(result.decisions.map((decision) => decision.action)).toEqual([
      'hold',
      'deload',
      'adjust',
      'adjust',
    ])
    expect(result.versions.map((plan) => plan.version)).toEqual([1, 2, 3, 4])

    const w2 = result.steps[1]
    expect(w2.decision.changes.some((change) => change.type === 'remove')).toBe(true)
    expect(w2.planAfter).toBeDefined()
    expect(computeWeekVolume(w2.planAfter!.weeks[2])).toBeLessThan(
      computeWeekVolume(w2.planBefore.weeks[2]),
    )

    const w3 = result.steps[2]
    expect(w3.decision.changes.find((change) => change.type === 'ramp')?.to).toBe(0.8)
    const baselineWeek4 = computeWeekVolume(w3.planBefore.weeks[3])
    const rampedWeek4 = computeWeekVolume(w3.planAfter!.weeks[3])
    expect(rampedWeek4).toBeGreaterThan(baselineWeek4 * 0.55)
    expect(rampedWeek4).toBeLessThan(baselineWeek4 * 0.95)

    const w4 = result.steps[3]
    expect(w4.decision.changes.find((change) => change.type === 'ramp')?.to).toBe(0.9)
    const baselineWeek5 = computeWeekVolume(w4.planBefore.weeks[4])
    const rampedWeek5 = computeWeekVolume(w4.planAfter!.weeks[4])
    expect(rampedWeek5).toBeGreaterThan(baselineWeek5 * 0.7)
    expect(rampedWeek5).toBeLessThan(baselineWeek5 * 1.05)
  })

  it('一键载入演示数据后，版本、打卡、决策都落库', () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    const result = seedDemoData(repos)
    expect(result.decisions).toBe(4)
    expect(result.versions).toBe(4)
    expect(repos.profile.get()?.nickname).toBe('小岩')
    expect(repos.checkins.list()).toHaveLength(4)
    expect(repos.decisions.list()).toHaveLength(4)
    expect(repos.plans.getCurrent()?.version).toBe(4)
    expect(repos.plans.listVersions()).toHaveLength(4)
  })
})
