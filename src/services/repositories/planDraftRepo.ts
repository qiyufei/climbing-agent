import { PlanDraftSchema, type PlanDraft } from '../../core/domain/schema'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

export class PlanDraftRepo {
  constructor(private readonly store: KeyValueStore) {}

  get(): PlanDraft | undefined {
    const raw = this.store.get<unknown>(STORAGE_KEYS.planDraft)
    if (!raw) return undefined
    const parsed = PlanDraftSchema.safeParse(raw)
    return parsed.success ? parsed.data : undefined
  }

  save(draft: PlanDraft): PlanDraft {
    const parsed = PlanDraftSchema.parse(draft)
    this.store.set(STORAGE_KEYS.planDraft, parsed)
    return parsed
  }

  clear(): void {
    this.store.remove(STORAGE_KEYS.planDraft)
  }
}
