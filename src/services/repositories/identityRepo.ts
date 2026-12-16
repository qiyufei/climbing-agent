import { UserIdentitySchema, type UserIdentity } from '../../core/domain/schema'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

export class IdentityRepo {
  constructor(private readonly store: KeyValueStore) {}

  get(): UserIdentity | undefined {
    const raw = this.store.get<unknown>(STORAGE_KEYS.identity)
    if (!raw) return undefined
    const parsed = UserIdentitySchema.safeParse(raw)
    return parsed.success ? parsed.data : undefined
  }

  save(nickname: string, now = new Date().toISOString()): UserIdentity {
    const existing = this.get()
    const parsed = UserIdentitySchema.parse({
      nickname: nickname.trim(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    })
    this.store.set(STORAGE_KEYS.identity, parsed)
    return parsed
  }

  clear(): void {
    this.store.remove(STORAGE_KEYS.identity)
  }
}
