import type { BudgetSettings, UsageRecord } from '../domain/schema'
import { formatDate } from '../utils/date'

export interface UsageTotals {
  calls: number
  searchCalls: number
  promptTokens: number
  completionTokens: number
  totalTokens: number
  costRmb: number
  budgetRmb: number
  remainingRmb: number
  budgetExceeded: boolean
}

export function estimateLlmCost(
  promptTokens: number,
  completionTokens: number,
  budget: Pick<BudgetSettings, 'inputPricePer1M' | 'outputPricePer1M'>,
): number {
  const cost =
    (promptTokens / 1_000_000) * budget.inputPricePer1M +
    (completionTokens / 1_000_000) * budget.outputPricePer1M
  return Math.round(cost * 1_000_000) / 1_000_000
}

export function isSameLocalDay(iso: string, now: Date | string = new Date()): boolean {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return false
  return formatDate(date) === formatDate(now)
}

export function summarizeUsage(
  records: UsageRecord[],
  budget: BudgetSettings,
  now: Date | string = new Date(),
): UsageTotals {
  const today = records.filter((record) => isSameLocalDay(record.createdAt, now))
  const total = today.reduce(
    (acc, record) => {
      acc.promptTokens += record.promptTokens
      acc.completionTokens += record.completionTokens
      acc.totalTokens += record.totalTokens
      acc.costRmb += record.costRmb
      if (record.kind === 'search') acc.searchCalls += 1
      else acc.calls += 1
      return acc
    },
    {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      costRmb: 0,
      calls: 0,
      searchCalls: 0,
    },
  )
  const costRmb = Math.round(total.costRmb * 1_000_000) / 1_000_000
  const remaining = Math.max(0, budget.dailyBudgetRmb - costRmb)
  return {
    ...total,
    costRmb,
    budgetRmb: budget.dailyBudgetRmb,
    remainingRmb: Math.round(remaining * 1_000_000) / 1_000_000,
    budgetExceeded: budget.enabled && costRmb >= budget.dailyBudgetRmb,
  }
}
