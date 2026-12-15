import type {
  Category,
  Capability,
  Equipment,
  Exercise,
  Level,
  PainArea,
  Profile,
  Quality,
  Role,
} from '../domain/schema'
import { EXERCISES, getExerciseById } from './exercises'
import { getSubstitutionsForPain } from './families'

export interface ExerciseQuery {
  category?: Category
  capability?: Capability
  quality?: Quality
  role?: Role
  equipment?: Equipment[]
  maxLevel?: number
  painArea?: PainArea
  keyword?: string
  limit?: number
}

const LEVEL_ORDER: Record<Level, number> = {
  beginner: 1,
  intermediate: 2,
  advanced: 3,
}

export function maxLevelForProfile(profile: Pick<Profile, 'level'>): number {
  return LEVEL_ORDER[profile.level] ?? 2
}

export function isEquipmentSubset(required: Equipment[], available: Equipment[]): boolean {
  if (required.includes('none')) return required.length === 1
  return required.every((item) => available.includes(item))
}

export function isExerciseEligible(
  exercise: Exercise,
  profile: Pick<Profile, 'equipment' | 'level' | 'painAreas' | 'preferences'>,
  extraPainArea?: PainArea,
): boolean {
  if (!isEquipmentSubset(exercise.equipment, profile.equipment)) return false
  if (exercise.level > maxLevelForProfile(profile)) return false
  const painAreas = new Set<PainArea>(profile.painAreas)
  if (extraPainArea && extraPainArea !== 'none') painAreas.add(extraPainArea)
  for (const area of painAreas) {
    if (area !== 'none' && exercise.avoidIf.includes(area)) return false
  }
  if (profile.preferences.includes('no_campus') && exercise.equipment.includes('campus_board')) {
    return false
  }
  return true
}

export function queryExercises(query: ExerciseQuery = {}): Exercise[] {
  const {
    category,
    capability,
    quality,
    role,
    equipment,
    maxLevel = 3,
    painArea = 'none',
    keyword,
    limit = 50,
  } = query
  const normalizedKeyword = keyword?.trim().toLowerCase()

  return EXERCISES.filter((exercise) => {
    if (category && exercise.category !== category) return false
    if (capability && exercise.capability !== capability) return false
    if (quality && exercise.quality !== quality) return false
    if (role && exercise.role !== role) return false
    if (equipment && equipment.length > 0 && !isEquipmentSubset(exercise.equipment, equipment)) return false
    if (exercise.level > maxLevel) return false
    if (painArea !== 'none' && exercise.avoidIf.includes(painArea)) return false
    if (normalizedKeyword) {
      const haystack =
        `${exercise.id} ${exercise.name} ${exercise.aliases.join(' ')} ${exercise.family} ${exercise.cues.join(' ')}`.toLowerCase()
      if (!haystack.includes(normalizedKeyword)) return false
    }
    return true
  })
    .sort((a, b) => a.level - b.level || a.id.localeCompare(b.id))
    .slice(0, Math.max(1, limit))
}

export interface SlotQuery {
  pool: string[]
  qualities?: Quality[]
  role: Role
  profile: Profile
  painArea?: PainArea
  levelCap?: number
}

/** 槽位候选：pool 可匹配 capability 或 family 前缀 */
export function querySlotCandidates(input: SlotQuery): Exercise[] {
  const { pool, qualities, role, profile, painArea = 'none', levelCap } = input
  const maxLevel = Math.min(levelCap ?? 3, maxLevelForProfile(profile))

  return EXERCISES.filter((exercise) => {
    if (exercise.level > maxLevel) return false
    if (qualities && qualities.length > 0 && !qualities.includes(exercise.quality)) return false
    if (!matchesPool(exercise, pool)) return false
    if (!isExerciseEligible(exercise, profile, painArea)) return false
    // 主项尽量选 main；补强/热身允许对应 role，但不要拿 warmup 当 main
    if (role === 'main' && exercise.role === 'warmup') return false
    return true
  }).sort((a, b) => a.level - b.level || a.id.localeCompare(b.id))
}

export function matchesPool(exercise: Exercise, pool: string[]): boolean {
  if (pool.length === 0) return true
  return pool.some((token) => {
    if (exercise.capability === token) return true
    if (exercise.family === token) return true
    if (exercise.family.startsWith(`${token}.`)) return true
    if (exercise.category === token) return true
    return false
  })
}

export function getPainSubstituteExercises(painArea: PainArea): Exercise[] {
  return getSubstitutionsForPain(painArea)
    .map((id) => getExerciseById(id))
    .filter((exercise): exercise is Exercise => Boolean(exercise))
}

export function findSafeAlternative(
  exercise: Exercise,
  profile: Profile,
  painArea: PainArea,
): Exercise | undefined {
  const candidates = EXERCISES.filter(
    (item) =>
      item.id !== exercise.id &&
      item.category === exercise.category &&
      item.level <= maxLevelForProfile(profile) &&
      isEquipmentSubset(item.equipment, profile.equipment) &&
      (painArea === 'none' || !item.avoidIf.includes(painArea)),
  ).sort((a, b) => a.level - b.level || a.id.localeCompare(b.id))
  return candidates[0]
}
