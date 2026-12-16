import type { BudgetSettings, Intent, UsageRecord } from '../core/domain/schema'
import { estimateLlmCost, summarizeUsage, type UsageTotals } from '../core/cost/budget'
import { newId } from '../core/utils/ids'
import type { Repositories } from '../services/repositories'
import { LlmError } from './types'
import type { ChatProvider, LlmMessage, LlmResponse, ToolDefinition } from './types'

export interface CostMeta {
  intent?: Intent
  skill?: string
}

export class CostGuard {
  private meta: CostMeta = {}

  constructor(
    private readonly repos: Repositories,
    private readonly budget: BudgetSettings,
    private readonly now: Date | string = new Date(),
  ) {}

  setMeta(meta: CostMeta): void {
    this.meta = meta
  }

  totals(): UsageTotals {
    return summarizeUsage(this.repos.usage.list(), this.budget, this.now)
  }

  checkBudget(): void {
    if (!this.budget.enabled) return
    const totals = this.totals()
    if (totals.costRmb >= this.budget.dailyBudgetRmb) {
      throw new LlmError(
        `已达到今日预算上限（¥${this.budget.dailyBudgetRmb.toFixed(2)}），已停止本次模型调用。可在设置页调整预算或明天再试。`,
        'budget_exceeded',
        false,
      )
    }
  }

  recordLlm(usage: LlmResponse['usage'], model: string): UsageRecord {
    const promptTokens = usage?.promptTokens ?? 0
    const completionTokens = usage?.completionTokens ?? 0
    const totalTokens = usage?.totalTokens ?? promptTokens + completionTokens
    const costRmb = estimateLlmCost(promptTokens, completionTokens, this.budget)
    const record: UsageRecord = {
      id: newId('use'),
      kind: 'llm',
      model,
      promptTokens,
      completionTokens,
      totalTokens,
      costRmb,
      intent: this.meta.intent,
      skill: this.meta.skill,
      createdAt: new Date(this.now).toISOString(),
    }
    this.repos.usage.append(record)
    return record
  }

  recordSearch(input: {
    provider?: string
    costRmb?: number
    promptTokens?: number
    completionTokens?: number
    totalTokens?: number
  }): UsageRecord {
    const record: UsageRecord = {
      id: newId('use'),
      kind: 'search',
      provider: input.provider ?? 'search',
      promptTokens: input.promptTokens ?? 0,
      completionTokens: input.completionTokens ?? 0,
      totalTokens: input.totalTokens ?? 0,
      costRmb: input.costRmb ?? 0,
      intent: this.meta.intent,
      skill: this.meta.skill,
      createdAt: new Date(this.now).toISOString(),
    }
    this.repos.usage.append(record)
    return record
  }

  wrap(provider: ChatProvider, model: string): ChatProvider {
    return {
      chat: async (messages: LlmMessage[], tools?: ToolDefinition[]): Promise<LlmResponse> => {
        this.checkBudget()
        const response = await provider.chat(messages, tools)
        this.recordLlm(response.usage, model)
        return response
      },
    }
  }
}
