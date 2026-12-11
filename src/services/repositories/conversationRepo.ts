import { ChatMessageSchema, type ChatMessage } from '../../core/domain/schema'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

const MAX_MESSAGES = 50

export class ConversationRepo {
  constructor(private readonly store: KeyValueStore) {}

  get(): ChatMessage[] {
    const raw = this.store.get<unknown>(STORAGE_KEYS.chat)
    if (!raw) return []
    const parsed = ChatMessageSchema.array().safeParse(raw)
    return parsed.success ? parsed.data : []
  }

  append(message: ChatMessage): ChatMessage[] {
    const parsed = ChatMessageSchema.parse(message)
    const all = [...this.get(), parsed].slice(-MAX_MESSAGES)
    this.store.set(STORAGE_KEYS.chat, all)
    return all
  }

  replace(messages: ChatMessage[]): void {
    this.store.set(STORAGE_KEYS.chat, messages.slice(-MAX_MESSAGES))
  }

  clear(): void {
    this.store.remove(STORAGE_KEYS.chat)
  }
}
