import { UsageRecordSchema, type UsageRecord } from '../../core/domain/schema'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

const MAX_RECORDS = 200

export class UsageRepo {
  constructor(private readonly store: KeyValueStore) {}

  list(): UsageRecord[] {
    const raw = this.store.get<unknown>(STORAGE_KEYS.usage)
    if (!raw) return []
    const parsed = UsageRecordSchema.array().safeParse(raw)
    return parsed.success ? parsed.data : []
  }

  append(record: UsageRecord): UsageRecord[] {
    const parsed = UsageRecordSchema.parse(record)
    const all = [...this.list(), parsed].slice(-MAX_RECORDS)
    this.store.set(STORAGE_KEYS.usage, all)
    return all
  }

  clear(): void {
    this.store.remove(STORAGE_KEYS.usage)
  }
}
