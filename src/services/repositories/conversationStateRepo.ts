import { ConversationStateSchema, type ConversationState } from '../../core/domain/schema'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

export class ConversationStateRepo {
  constructor(private readonly store: KeyValueStore) {}

  get(): ConversationState | undefined {
    const raw = this.store.get<unknown>(STORAGE_KEYS.conversationState)
    if (!raw) return undefined
    const parsed = ConversationStateSchema.safeParse(raw)
    return parsed.success ? parsed.data : undefined
  }

  save(state: ConversationState): ConversationState {
    const parsed = ConversationStateSchema.parse(state)
    this.store.set(STORAGE_KEYS.conversationState, parsed)
    return parsed
  }

  clear(): void {
    this.store.remove(STORAGE_KEYS.conversationState)
  }
}
