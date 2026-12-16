import { describe, expect, it } from 'vitest'
import { aggregateDailyToWeekly, dateIssue } from '@/core/checkin/daily'
import { generatePlan } from '@/core/plan/generator'
import type { DailyCheckinDraft } from '@/core/domain/schema'
import { MemoryKeyValueStore } from '@/services/memoryStore'
import { createRepositories } from '@/services/repositories'
import { saveDailyCheckin, effectiveWeeklyCheckins } from '@/services/dailyCheckinService'
import { demoProfile } from './fixtures'

const NOW = '2026-12-16T10:00:00.000Z'

function draft(partial: Partial<DailyCheckinDraft> = {}): DailyCheckinDraft {
  return {
    date: '2026-12-16',
    trained: true,
    completedSessions: 1,
    avgRpe: 7,
    painMax: 0,
    painLocation: 'none',
    painNature: [],
    sleepHours: 7,
    lowSleep: false,
    note: '',
    source: 'manual',
    ...partial,
  }
}

describe('每日打卡严格日期', () => {
  it('只能记录今天，不能补打过去或预填未来', () => {
    expect(dateIssue('2026-12-16', NOW)).toBeNull()
    expect(dateIssue('2026-12-15', NOW)).toContain('不能补打')
    expect(dateIssue('2026-12-17', NOW)).toContain('未来')
  })

  it('今天只能新建一次；重复提交返回已有记录', () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    const first = saveDailyCheckin(repos, draft({ avgRpe: 6 }), { now: NOW })
    expect(first.ok).toBe(true)
    expect(first.created).toBe(true)
    expect(first.checkin?.avgRpe).toBe(6)

    const second = saveDailyCheckin(repos, draft({ avgRpe: 9 }), { now: NOW })
    expect(second.ok).toBe(true)
    expect(second.duplicate).toBe(true)
    expect(second.checkin?.avgRpe).toBe(6)
    expect(repos.dailyCheckins.list()).toHaveLength(1)

    const edited = saveDailyCheckin(repos, draft({ avgRpe: 8 }), {
      now: '2026-12-16T12:00:00.000Z',
      allowEdit: true,
    })
    expect(edited.ok).toBe(true)
    expect(edited.checkin?.avgRpe).toBe(8)
    expect(edited.checkin?.id).toBe(first.checkin?.id)
    expect(repos.dailyCheckins.list()).toHaveLength(1)
  })

  it('拒绝过去日期和缺少疼痛部位', () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    const past = saveDailyCheckin(repos, draft({ date: '2026-12-10' }), { now: NOW })
    expect(past.ok).toBe(false)

    const painNoLocation = saveDailyCheckin(
      repos,
      draft({ painMax: 4, painLocation: 'none' }),
      { now: NOW },
    )
    expect(painNoLocation.ok).toBe(false)
  })
})

describe('每日打卡聚合为周数据', () => {
  it('按周汇总完成次数、主观用力、疼痛、睡眠与低睡眠天数', () => {
    const items = [
      {
        id: 'a',
        date: '2026-12-14',
        trained: true,
        completedSessions: 1,
        avgRpe: 7,
        painMax: 0,
        painLocation: 'none' as const,
        painNature: [],
        sleepHours: 7,
        lowSleep: false,
        note: '',
        source: 'manual' as const,
        submittedAt: '2026-12-14T20:00:00.000Z',
      },
      {
        id: 'b',
        date: '2026-12-15',
        trained: true,
        completedSessions: 1,
        avgRpe: 8,
        painMax: 4,
        painLocation: 'shoulder' as const,
        painNature: ['dull' as const],
        sleepHours: 5,
        lowSleep: true,
        maxGrade: 'V3',
        note: '',
        source: 'chat' as const,
        submittedAt: '2026-12-15T20:00:00.000Z',
      },
    ]
    const weekly = aggregateDailyToWeekly(items, '2026-12-14', 3)
    expect(weekly).toBeDefined()
    expect(weekly?.weekStart).toBe('2026-12-14')
    expect(weekly?.plannedSessions).toBe(3)
    expect(weekly?.completedSessions).toBe(2)
    expect(weekly?.avgRpe).toBe(7.5)
    expect(weekly?.painMax).toBe(4)
    expect(weekly?.painLocation).toBe('shoulder')
    expect(weekly?.sleepHours).toBe(6)
    expect(weekly?.lowSleepDays).toBe(1)
    expect(weekly?.maxGrade).toBe('V3')
  })

  it('effectiveWeeklyCheckins 合并每日聚合与旧周打卡', () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    const profile = demoProfile()
    const plan = generatePlan(profile, { now: '2026-12-14T08:00:00.000Z' })
    saveDailyCheckin(repos, draft({ date: '2026-12-14', avgRpe: 6 }), { now: '2026-12-14T10:00:00.000Z' })
    saveDailyCheckin(repos, draft({ date: '2026-12-15', avgRpe: 8 }), { now: '2026-12-15T10:00:00.000Z' })
    const effective = effectiveWeeklyCheckins(repos, plan)
    expect(effective).toHaveLength(1)
    expect(effective[0].weekStart).toBe('2026-12-14')
    expect(effective[0].completedSessions).toBe(2)
    expect(effective[0].avgRpe).toBe(7)
  })
})
