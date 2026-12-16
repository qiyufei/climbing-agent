import { UserExerciseSchema, type Exercise, type UserExercise } from '../../core/domain/schema'
import { ExerciseSchema } from '../../core/domain/schema'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

export class UserLibraryRepo {
  constructor(private readonly store: KeyValueStore) {}

  list(): UserExercise[] {
    const raw = this.store.get<unknown>(STORAGE_KEYS.userLibrary)
    if (!raw) return []
    const parsed = UserExerciseSchema.array().safeParse(raw)
    return parsed.success ? parsed.data.filter((item) => item.status === 'active') : []
  }

  listAll(): UserExercise[] {
    const raw = this.store.get<unknown>(STORAGE_KEYS.userLibrary)
    if (!raw) return []
    const parsed = UserExerciseSchema.array().safeParse(raw)
    return parsed.success ? parsed.data : []
  }

  save(exercises: Exercise[], meta: { importedAt: string; sourceUrl?: string; sourceTitle?: string }): UserExercise[] {
    const existing = this.listAll()
    const byId = new Map(existing.map((item) => [item.id, item]))
    for (const exercise of exercises) {
      const parsed = ExerciseSchema.parse(exercise)
      const userExercise = UserExerciseSchema.parse({
        ...parsed,
        source: parsed.source || '用户导入',
        sourceUrl: meta.sourceUrl,
        sourceTitle: meta.sourceTitle,
        importedAt: meta.importedAt,
        status: 'active',
      })
      byId.set(userExercise.id, userExercise)
    }
    const all = [...byId.values()]
    this.store.set(STORAGE_KEYS.userLibrary, all)
    return all.filter((item) => item.status === 'active')
  }

  clear(): void {
    this.store.remove(STORAGE_KEYS.userLibrary)
  }
}
