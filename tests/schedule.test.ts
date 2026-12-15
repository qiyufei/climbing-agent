import { describe, expect, it } from 'vitest'
import { demoCheckins, demoFirstWeek, demoProfile, DEMO_NOW, runDemoScenario } from '@/core/demo/seed'
import { generatePlan } from '@/core/plan/generator'
import {
  currentPlanWeek,
  planStartDate,
  planWeekForDate,
  planWeekStart,
} from '@/core/plan/schedule'
import { diffPlans } from '@/core/plan/diff'
import { evaluateAndRecordWeek } from '@/services/decisionService'
import { createRepositories } from '@/services/repositories'
import { MemoryKeyValueStore } from '@/services/memoryStore'
import { checkin } from './fixtures'

describe('计划周锚点', () => {
  const profile = demoProfile()
  const now = '2026-12-14T08:00:00.000Z'
  const plan = generatePlan(profile, { now })

  it('计划记录第 1 周周一，并能按日期反查周次', () => {
    expect(plan.startDate).toBe('2026-12-14')
    expect(planStartDate(plan)).toBe('2026-12-14')
    expect(planWeekStart(plan, 1)).toBe('2026-12-14')
    expect(planWeekStart(plan, 3)).toBe('2026-12-28')
    expect(planWeekForDate(plan, '2026-12-14')).toBe(1)
    expect(planWeekForDate(plan, '2026-12-28')).toBe(3)
    expect(planWeekForDate(plan, '2026-12-07')).toBeUndefined()
    expect(planWeekForDate(plan, '2027-03-01')).toBeUndefined()
  })

  it('当前周由日期决定，而不是打卡条数', () => {
    expect(currentPlanWeek(plan, '2026-12-14T20:00:00.000Z')).toBe(1)
    expect(currentPlanWeek(plan, '2026-12-21T08:00:00.000Z')).toBe(2)
    expect(currentPlanWeek(plan, '2027-03-01T08:00:00.000Z')).toBe(plan.weeks.length)
  })

  it('旧计划没有 startDate 时回退到生成时间所在周', () => {
    const legacy = { ...plan, startDate: undefined }
    expect(planStartDate(legacy)).toBe('2026-12-14')
  })
})

describe('演示数据按今天动态生成', () => {
  it('第 1 周是今天往前 4 周，当前处于第 5 周', () => {
    const result = runDemoScenario(new Date('2026-12-14T08:00:00.000Z'))
    expect(demoFirstWeek(new Date('2026-12-14T08:00:00.000Z'))).toBe('2026-11-16')
    expect(result.checkins[0].weekStart).toBe('2026-11-16')
    expect(result.plan.startDate).toBe('2026-11-16')
    expect(currentPlanWeek(result.plan, '2026-12-14T08:00:00.000Z')).toBe(5)
  })
})

describe('修改打卡后重新评估', () => {
  it('同一周打卡内容变化时，决策不再复用缓存', () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    const profile = demoProfile()
    repos.profile.save(profile)
    const firstWeek = demoCheckins()[0].weekStart
    const plan = generatePlan(profile, { now: `${firstWeek}T08:00:00.000Z` })
    repos.plans.saveVersion(plan, { createdAt: plan.generatedAt, note: 'v1' })

    repos.checkins.upsert(
      checkin({ weekStart: firstWeek, completedSessions: 3, painMax: 0 }),
    )
    const first = evaluateAndRecordWeek(repos, firstWeek, { now: DEMO_NOW })
    expect(first.cached).toBe(false)
    expect(first.decision.action).toBe('hold')

    repos.checkins.upsert(
      checkin({
        weekStart: firstWeek,
        completedSessions: 1,
        avgRpe: 8,
        painMax: 5,
        painLocation: 'shoulder',
        sleepHours: 5.5,
        submittedAt: '2026-12-14T10:00:00.000Z',
      }),
    )
    const second = evaluateAndRecordWeek(repos, firstWeek, { now: DEMO_NOW })
    expect(second.cached).toBe(false)
    expect(second.decision.action).toBe('deload')
    expect(repos.decisions.list()).toHaveLength(1)

    const third = evaluateAndRecordWeek(repos, firstWeek, { now: DEMO_NOW })
    expect(third.cached).toBe(true)
    expect(third.decision.action).toBe('deload')
  })
})

describe('计划 diff 只报告真实变化', () => {
  it('不出现前后完全相同的行，也不使用英文单位', () => {
    const result = runDemoScenario(new Date('2026-12-14T08:00:00.000Z'))
    const step = result.steps[3]
    const diff = diffPlans(step.planBefore, step.planAfter!)
    expect(diff.changes.length).toBeGreaterThan(0)
    const noop = diff.changes.filter(
      (change) => change.before != null && change.before === change.after,
    )
    expect(noop).toHaveLength(0)
    for (const change of diff.changes) {
      expect(change.text).not.toMatch(/\d+min\b/)
      expect(change.text).not.toMatch(/\d+s\b/)
    }
  })
})
