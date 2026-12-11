import type { Category, Exercise, PainArea } from '../domain/schema'
import { EXERCISES, getExerciseById } from './exercises'
import { PAIN_SUBSTITUTIONS } from './families'
import { LIBRARY_META } from './meta'

export interface LibraryLintResult {
  ok: boolean
  errors: string[]
  warnings: string[]
  stats: {
    total: number
    byCategory: Record<string, number>
    byCapability: Record<string, number>
  }
}

const PAIN_AREAS: Exclude<PainArea, 'none'>[] = [
  'finger',
  'shoulder',
  'elbow',
  'wrist',
  'knee',
  'back',
  'hip',
  'ankle',
]

export function lintLibrary(exercises: Exercise[] = EXERCISES): LibraryLintResult {
  const errors: string[] = []
  const warnings: string[] = []

  const byCategory: Record<string, number> = {}
  const byCapability: Record<string, number> = {}
  const ids = new Set<string>()
  const names = new Set<string>()

  for (const exercise of exercises) {
    byCategory[exercise.category] = (byCategory[exercise.category] ?? 0) + 1
    byCapability[exercise.capability] = (byCapability[exercise.capability] ?? 0) + 1

    const lowerName = exercise.name.toLowerCase()
    if (ids.has(exercise.id)) errors.push(`动作 id 重复：${exercise.id}`)
    if (names.has(lowerName)) errors.push(`动作名称重复：${exercise.name}`)
    ids.add(exercise.id)
    names.add(lowerName)

    if (exercise.id.split('.')[0] !== exercise.category) {
      errors.push(`${exercise.id} 的 id 前缀与 category=${exercise.category} 不一致`)
    }

    if (exercise.equipment.includes('none') && exercise.equipment.length !== 1) {
      errors.push(`${exercise.id} 含 none 时 equipment 必须只有一项`)
    }

    const hasDose =
      Boolean(exercise.dose.text) ||
      exercise.dose.sets != null ||
      exercise.dose.reps != null ||
      exercise.dose.holdSec != null ||
      exercise.dose.durationMin != null
    if (!hasDose) errors.push(`${exercise.id} 缺少剂量`)

    if (!exercise.regression) errors.push(`${exercise.id} 缺少 regression/退阶`)

    const hasContraindication =
      exercise.avoidIf.length > 0 || exercise.contraindications.length > 0 || exercise.regression != null
    if (exercise.capability === 'finger_strength' && !hasContraindication) {
      errors.push(`${exercise.id} 指力类必须有禁忌或退阶`)
    }
    if (
      exercise.capability === 'finger_strength' &&
      ['hard', 'max'].includes(exercise.intensity) &&
      exercise.avoidIf.length === 0
    ) {
      errors.push(`${exercise.id} 高强度指力动作必须标注 avoidIf`)
    }

    if (
      ['warmup', 'mobility', 'recovery'].includes(exercise.category) &&
      exercise.avoidIf.length > 0
    ) {
      warnings.push(`${exercise.id} 是非高风险类别，却标了 avoidIf，请确认`)
    }

    for (const media of exercise.media) {
      if (!/^https?:\/\//.test(media.url)) errors.push(`${exercise.id} 的 media URL 不是 http(s)`)
    }
    if (!exercise.source) errors.push(`${exercise.id} 缺少 source`)
  }

  const expectedCategory = LIBRARY_META.categories as Record<Category, number>
  for (const [category, expected] of Object.entries(expectedCategory)) {
    const actual = byCategory[category] ?? 0
    if (actual !== expected) {
      errors.push(`类别 ${category} 数量应为 ${expected}，实际 ${actual}`)
    }
  }

  for (const [capability, expected] of Object.entries(LIBRARY_META.capabilities)) {
    const actual = byCapability[capability] ?? 0
    if (actual !== expected) {
      errors.push(`能力 ${capability} 数量应为 ${expected}，实际 ${actual}`)
    }
  }

  if (exercises.length !== LIBRARY_META.total) {
    errors.push(`动作总数应为 ${LIBRARY_META.total}，实际 ${exercises.length}`)
  }

  for (const category of Object.keys(expectedCategory) as Category[]) {
    const hasLevelOne = exercises.some((exercise) => exercise.category === category && exercise.level === 1)
    if (!hasLevelOne) errors.push(`类别 ${category} 至少需要 1 条 level 1 动作`)
  }

  for (const painArea of PAIN_AREAS) {
    const substitutes = PAIN_SUBSTITUTIONS[painArea] ?? []
    if (substitutes.length < 2) {
      errors.push(`疼痛部位 ${painArea} 至少需要 2 条替代动作`)
      continue
    }
    for (const id of substitutes) {
      const substitute = getExerciseById(id)
      if (!substitute) {
        errors.push(`疼痛部位 ${painArea} 的替代动作不存在：${id}`)
        continue
      }
      if (substitute.avoidIf.includes(painArea)) {
        errors.push(`替代动作 ${id} 自身又避开了疼痛部位 ${painArea}`)
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      total: exercises.length,
      byCategory,
      byCapability,
    },
  }
}
