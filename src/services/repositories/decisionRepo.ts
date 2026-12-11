import type { Decision } from '../../core/domain/schema'
import { DecisionRecordSchema, type DecisionRecord } from '../../core/versioning/types'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

export class DecisionRepo {
  constructor(private readonly store: KeyValueStore) {}

  list(): DecisionRecord[] {
    const raw = this.store.get<unknown>(STORAGE_KEYS.decisions)
    if (!raw) return []
    const parsed = DecisionRecordSchema.array().safeParse(raw)
    return parsed.success
      ? [...parsed.data].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      : []
  }

  getByWeek(weekStart: string): DecisionRecord | undefined {
    return this.list().find((record) => record.weekStart === weekStart)
  }

  getById(decisionId: string): DecisionRecord | undefined {
    return this.list().find((record) => record.decision.decision_id === decisionId)
  }

  latest(): DecisionRecord | undefined {
    const all = this.list()
    return all[all.length - 1]
  }

  latestDecision(): Decision | undefined {
    return this.latest()?.decision
  }

  upsert(record: DecisionRecord): DecisionRecord {
    const parsed = DecisionRecordSchema.parse(record)
    const all = this.list().filter((item) => item.weekStart !== parsed.weekStart)
    all.push(parsed)
    all.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    this.store.set(STORAGE_KEYS.decisions, all)
    return parsed
  }

  updateOutcome(
    weekStart: string,
    outcome: DecisionRecord['outcome'],
    planVersionAfter?: number,
    userNote?: string,
  ): DecisionRecord | undefined {
    const record = this.getByWeek(weekStart)
    if (!record) return undefined
    return this.upsert({
      ...record,
      outcome,
      planVersionAfter,
      userNote,
    })
  }

  clear(): void {
    this.store.remove(STORAGE_KEYS.decisions)
  }
}
