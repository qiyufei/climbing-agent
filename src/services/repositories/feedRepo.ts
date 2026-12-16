import { DailyV2FeedSchema, type DailyV2Feed } from '../../core/domain/schema'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

export class FeedRepo {
  constructor(private readonly store: KeyValueStore) {}

  get(): DailyV2Feed | undefined {
    const raw = this.store.get<unknown>(STORAGE_KEYS.feed)
    if (!raw) return undefined
    const parsed = DailyV2FeedSchema.safeParse(raw)
    return parsed.success ? parsed.data : undefined
  }

  save(feed: DailyV2Feed): DailyV2Feed {
    const parsed = DailyV2FeedSchema.parse(feed)
    this.store.set(STORAGE_KEYS.feed, parsed)
    return parsed
  }

  clear(): void {
    this.store.remove(STORAGE_KEYS.feed)
  }
}
