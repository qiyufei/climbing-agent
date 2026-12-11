import { CheckinSchema, type Checkin } from '../../core/domain/schema'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

export class CheckinRepo {
  constructor(private readonly store: KeyValueStore) {}

  list(): Checkin[] {
    const raw = this.store.get<unknown>(STORAGE_KEYS.checkins)
    if (!raw) return []
    const parsed = CheckinSchema.array().safeParse(raw)
    return parsed.success
      ? [...parsed.data].sort((a, b) => a.weekStart.localeCompare(b.weekStart))
      : []
  }

  getByWeek(weekStart: string): Checkin | undefined {
    return this.list().find((checkin) => checkin.weekStart === weekStart)
  }

  latest(count = 1): Checkin[] {
    return this.list().slice(-Math.max(1, count))
  }

  upsert(checkin: Checkin): Checkin {
    const parsed = CheckinSchema.parse(checkin)
    const all = this.list().filter((item) => item.weekStart !== parsed.weekStart)
    all.push(parsed)
    all.sort((a, b) => a.weekStart.localeCompare(b.weekStart))
    this.store.set(STORAGE_KEYS.checkins, all)
    return parsed
  }

  clear(): void {
    this.store.remove(STORAGE_KEYS.checkins)
  }
}
