import { describe, expect, it } from 'vitest'
import { generatePlan } from '@/core/plan/generator'
import { DecisionRecordSchema } from '@/core/versioning/types'
import { MemoryKeyValueStore } from '@/services/memoryStore'
import { createRepositories } from '@/services/repositories'
import { MAX_PLAN_VERSIONS } from '@/core/constants'
import { checkin, demoProfile, NOW } from './fixtures'

function repo() {
  return createRepositories(new MemoryKeyValueStore())
}

describe('仓库与版本管理', () => {
  it('计划版本不可变、可回滚且回滚是追加新版本', () => {
    const repos = repo()
    const profile = demoProfile()
    const v1 = generatePlan(profile, { now: NOW })
    repos.plans.saveVersion(v1, { note: '初版', createdAt: NOW })
    expect(repos.plans.getCurrent()?.version).toBe(1)

    const v2 = generatePlan(profile, { version: 2, seedSalt: 'b', now: NOW })
    repos.plans.saveVersion(v2, { note: '调整', createdAt: NOW })
    expect(repos.plans.getCurrent()?.version).toBe(2)
    expect(repos.plans.getVersion(1)?.plan.version).toBe(1)

    const rolled = repos.plans.rollback(1, NOW)
    expect(rolled?.version).toBe(3)
    expect(repos.plans.getCurrent()?.version).toBe(3)
    expect(repos.plans.getCurrent()?.baseVersion).toBe(1)
    expect(repos.plans.getCurrent()?.note).toContain('回滚自 v1')
    expect(repos.plans.listVersions().map((item) => item.version)).toEqual([1, 2, 3])
  })

  it('版本数量超过上限时清理最旧版本，但保留当前版本', () => {
    const repos = repo()
    const profile = demoProfile()
    for (let version = 1; version <= MAX_PLAN_VERSIONS + 3; version++) {
      const plan = generatePlan(profile, { version, now: NOW })
      repos.plans.saveVersion(plan, { createdAt: NOW })
    }
    const versions = repos.plans.listVersions()
    expect(versions.length).toBeLessThanOrEqual(MAX_PLAN_VERSIONS)
    expect(versions.some((item) => item.version === MAX_PLAN_VERSIONS + 3)).toBe(true)
    expect(repos.plans.getVersion(versions[0].version)).toBeDefined()
  })

  it('打卡按周幂等，重复提交是更新而不是追加', () => {
    const repos = repo()
    const first = checkin({ weekStart: '2026-11-02', completedSessions: 2 })
    const second = { ...first, completedSessions: 3, avgRpe: 7.5 }
    repos.checkins.upsert(first)
    repos.checkins.upsert(second)
    expect(repos.checkins.list()).toHaveLength(1)
    expect(repos.checkins.getByWeek('2026-11-02')?.completedSessions).toBe(3)
  })

  it('决策记录按周幂等，并可更新结果', () => {
    const repos = repo()
    const record = DecisionRecordSchema.parse({
      weekStart: '2026-11-09',
      decision: {
        decision_id: 'dec_w2_to3_deload',
        week: 2,
        target_week: 3,
        action: 'deload',
        changes: [],
        reason: 'test',
        evidence: [],
        confidence: 0.9,
        rollback_to: 'plan_v1',
        what_would_change_mind: [],
        safety_flags: [],
        hit_rules: [],
        policy_version: 'v0.3',
        created_at: NOW,
      },
      planVersionBefore: 1,
      outcome: 'proposed',
      createdAt: NOW,
    })
    repos.decisions.upsert(record)
    repos.decisions.upsert({ ...record, outcome: 'applied', planVersionAfter: 2 })
    expect(repos.decisions.list()).toHaveLength(1)
    expect(repos.decisions.getByWeek('2026-11-09')?.outcome).toBe('applied')
    expect(repos.decisions.getByWeek('2026-11-09')?.planVersionAfter).toBe(2)
  })

  it('设置与画像持久化', () => {
    const repos = repo()
    expect(repos.settings.get().llm.model).toBeTruthy()
    repos.settings.save({
      ...repos.settings.get(),
      llm: { ...repos.settings.get().llm, model: 'deepseek-chat', apiKey: 'sk-test' },
    })
    expect(repos.settings.get().llm.apiKey).toBe('sk-test')

    expect(repos.profile.get()).toBeUndefined()
    const profile = demoProfile()
    repos.profile.save(profile)
    expect(repos.profile.get()?.nickname).toBe('小岩')
  })
})
