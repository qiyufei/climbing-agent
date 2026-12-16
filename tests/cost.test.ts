import { describe, expect, it } from 'vitest'
import { estimateLlmCost, summarizeUsage } from '@/core/cost/budget'
import { CostGuard } from '@/agent/costGuard'
import { filterSearchResults, searchPolicyFor } from '@/core/search/policy'
import { SettingsSchema, type SearchSource, type UsageRecord } from '@/core/domain/schema'
import { MemoryKeyValueStore } from '@/services/memoryStore'
import { createRepositories } from '@/services/repositories'
import type { ChatProvider } from '@/agent/types'

const NOW = '2026-12-16T10:00:00.000Z'

describe('成本与预算', () => {
  it('按 Token 单价估算费用并汇总当日用量', () => {
    const budget = { inputPricePer1M: 2, outputPricePer1M: 8 }
    expect(estimateLlmCost(1_000_000, 0, budget)).toBe(2)
    expect(estimateLlmCost(0, 1_000_000, budget)).toBe(8)
    expect(estimateLlmCost(1000, 500, budget)).toBeCloseTo(0.006, 6)

    const records: UsageRecord[] = [
      {
        id: 'u1',
        kind: 'llm',
        promptTokens: 1000,
        completionTokens: 500,
        totalTokens: 1500,
        costRmb: 0.006,
        createdAt: NOW,
      },
      {
        id: 'u2',
        kind: 'search',
        provider: 'bocha',
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costRmb: 0.03,
        createdAt: '2026-12-15T10:00:00.000Z',
      },
    ]
    const settings = SettingsSchema.parse({ llm: {} })
    const summary = summarizeUsage(records, settings.budget, NOW)
    expect(summary.calls).toBe(1)
    expect(summary.costRmb).toBeCloseTo(0.006, 4)
    expect(summary.remainingRmb).toBeCloseTo(settings.budget.dailyBudgetRmb - 0.006, 4)
  })

  it('CostGuard 在预算用尽时熔断，并记录模型 usage', async () => {
    const repos = createRepositories(new MemoryKeyValueStore())
    const settings = SettingsSchema.parse({ llm: {} })
    repos.usage.append({
      id: 'exist',
      kind: 'llm',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      costRmb: settings.budget.dailyBudgetRmb,
      createdAt: NOW,
    })
    const guard = new CostGuard(repos, settings.budget, NOW)
    expect(() => guard.checkBudget()).toThrow('预算上限')

    const repos2 = createRepositories(new MemoryKeyValueStore())
    const guard2 = new CostGuard(repos2, settings.budget, NOW)
    let calls = 0
    const provider: ChatProvider = {
      chat: async () => {
        calls += 1
        return { content: 'ok', toolCalls: [], usage: { promptTokens: 1000, completionTokens: 500, totalTokens: 1500 } }
      },
    }
    const wrapped = guard2.wrap(provider, 'deepseek-chat')
    await wrapped.chat([{ role: 'user', content: 'hi' }])
    expect(calls).toBe(1)
    expect(repos2.usage.list()).toHaveLength(1)
    expect(repos2.usage.list()[0].totalTokens).toBe(1500)
    expect(repos2.usage.list()[0].costRmb).toBeGreaterThan(0)
  })
})

describe('搜索治理策略', () => {
  const sources: SearchSource[] = [
    { title: 'A', url: 'https://example.com/a', source: 'example.com', snippet: 'a'.repeat(400) },
    { title: 'B', url: 'https://spam.example.net/b', source: 'spam.example.net', snippet: 'b' },
    { title: 'C', url: 'https://example.com/a', source: 'example.com', snippet: 'duplicate' },
    { title: 'D', url: 'ftp://example.com/d', source: 'example.com', snippet: 'bad scheme' },
  ]

  it('过滤非 http 链接、重复链接、拒绝域名并截断摘要', () => {
    const policy = { ...searchPolicyFor('climbing_qa'), deniedDomains: ['spam.example.net'] }
    const filtered = filterSearchResults(sources, policy)
    expect(filtered).toHaveLength(1)
    expect(filtered[0].url).toBe('https://example.com/a')
    expect(filtered[0].snippet.length).toBeLessThanOrEqual(321)
  })

  it('只允许白名单域名且默认禁止未配置技能搜索', () => {
    const policy = { ...searchPolicyFor('climbing_qa'), allowedDomains: ['example.com'], maxResults: 5 }
    expect(filterSearchResults(sources, policy)).toHaveLength(1)
    expect(searchPolicyFor('plan_generate').enabled).toBe(false)
    expect(searchPolicyFor('climbing_qa').enabled).toBe(true)
  })
})
