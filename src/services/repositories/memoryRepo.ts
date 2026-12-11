import { MemorySchema, type Memory } from '../../core/domain/schema'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

export function emptyMemory(now = new Date().toISOString()): Memory {
  return MemorySchema.parse({
    athlete: { strengths: [], weaknesses: [], responsePatterns: [], notes: [] },
    updatedAt: now,
  })
}

export class MemoryRepo {
  constructor(private readonly store: KeyValueStore) {}

  get(): Memory {
    const raw = this.store.get<unknown>(STORAGE_KEYS.memory)
    if (!raw) return emptyMemory()
    const parsed = MemorySchema.safeParse(raw)
    return parsed.success ? parsed.data : emptyMemory()
  }

  save(memory: Memory): Memory {
    const parsed = MemorySchema.parse(memory)
    this.store.set(STORAGE_KEYS.memory, parsed)
    return parsed
  }

  clear(): void {
    this.store.remove(STORAGE_KEYS.memory)
  }
}
