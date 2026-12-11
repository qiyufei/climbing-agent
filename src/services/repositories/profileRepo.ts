import { ProfileSchema, type Profile } from '../../core/domain/schema'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

export class ProfileRepo {
  constructor(private readonly store: KeyValueStore) {}

  get(): Profile | undefined {
    const raw = this.store.get<unknown>(STORAGE_KEYS.profile)
    if (!raw) return undefined
    const parsed = ProfileSchema.safeParse(raw)
    return parsed.success ? parsed.data : undefined
  }

  save(profile: Profile): Profile {
    const parsed = ProfileSchema.parse(profile)
    this.store.set(STORAGE_KEYS.profile, parsed)
    return parsed
  }

  update(patch: Partial<Profile>): Profile | undefined {
    const current = this.get()
    if (!current) return undefined
    return this.save({
      ...current,
      ...patch,
      id: current.id,
      updatedAt: new Date().toISOString(),
    })
  }

  clear(): void {
    this.store.remove(STORAGE_KEYS.profile)
  }
}
