import { DailyCheckinSchema, type DailyCheckin } from '../../core/domain/schema'
import { addDays } from '../../core/utils/date'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

export class DailyCheckinRepo {
  constructor(private readonly store: KeyValueStore) {}

  list(): DailyCheckin[] {
    const raw = this.store.get<unknown>(STORAGE_KEYS.dailyCheckins)
    if (!raw) return []
    const parsed = DailyCheckinSchema.array().safeParse(raw)
    return parsed.success
      ? [...parsed.data].sort((a, b) => a.date.localeCompare(b.date))
      : []
  }

  getByDate(date: string): DailyCheckin | undefined {
    return this.list().find((item) => item.date === date)
  }

  listByWeek(weekStart: string): DailyCheckin[] {
    const endStr = addDays(weekStart, 6)
    return this.list().filter((item) => item.date >= weekStart && item.date <= endStr)
  }

  upsert(checkin: DailyCheckin): DailyCheckin {
    const parsed = DailyCheckinSchema.parse(checkin)
    const all = this.list().filter((item) => item.date !== parsed.date)
    all.push(parsed)
    all.sort((a, b) => a.date.localeCompare(b.date))
    this.store.set(STORAGE_KEYS.dailyCheckins, all)
    return parsed
  }

  clear(): void {
    this.store.remove(STORAGE_KEYS.dailyCheckins)
  }
}
