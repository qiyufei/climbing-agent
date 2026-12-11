import type { Exercise, Profile, Quality, Role } from '../domain/schema'
import { maxLevelForProfile } from '../library/query'
import { INTENSITY_FACTOR } from '../constants'

export interface ScoreContext {
  profile: Profile
  phaseFocus: Quality[]
  templateQuality: Quality
  role: Role
  slotMinutes: number
  slotCount: number
  familyUsage: Map<string, number>
  exerciseUsage: Map<string, number>
  random: () => number
}

export function estimateExerciseMinutes(exercise: Exercise): number {
  if (exercise.dose.durationMin) return exercise.dose.durationMin
  if (exercise.dose.holdSec) {
    const sets = exercise.dose.sets ?? 1
    const rest = exercise.dose.restSec ?? 60
    return (sets * (exercise.dose.holdSec + rest)) / 60
  }
  if (exercise.dose.sets && exercise.dose.reps) {
    return Math.max(3, exercise.dose.sets * 0.8)
  }
  if (exercise.dose.sets) return Math.max(3, exercise.dose.sets * 0.8)
  return 8
}

function goalFit(exercise: Exercise, context: ScoreContext): number {
  if (context.phaseFocus.includes(exercise.quality)) return 1
  if (exercise.quality === context.templateQuality) return 1
  if (
    context.role === 'accessory' &&
    ['core', 'antagonist', 'strength_endurance', 'max_strength'].includes(exercise.quality)
  ) {
    return 0.75
  }
  return 0.35
}

function levelFit(exercise: Exercise, profile: Profile): number {
  const target = maxLevelForProfile(profile)
  return Math.max(0, 1 - Math.abs(exercise.level - target) * 0.25)
}

function noveltyFit(
  exercise: Exercise,
  familyUsage: Map<string, number>,
  exerciseUsage: Map<string, number>,
): number {
  const familyUsed = familyUsage.get(exercise.family) ?? 0
  const exerciseUsed = exerciseUsage.get(exercise.id) ?? 0
  const familyScore = familyUsed === 0 ? 1 : familyUsed === 1 ? 0.5 : 0
  const exerciseScore = exerciseUsed === 0 ? 1 : exerciseUsed === 1 ? 0.5 : 0
  return 0.55 * familyScore + 0.45 * exerciseScore
}

function timeFit(exercise: Exercise, context: ScoreContext): number {
  const target = context.slotCount > 0 ? context.slotMinutes / context.slotCount : context.slotMinutes
  const estimate = estimateExerciseMinutes(exercise)
  const diff = Math.abs(estimate - target)
  return Math.max(0, 1 - diff / Math.max(target, 1))
}

function preferenceFit(exercise: Exercise, profile: Profile): number {
  for (const preference of profile.preferences) {
    if (preference === 'no_campus' && exercise.equipment.includes('campus_board')) return 0
    if (preference === exercise.id || preference === exercise.family) return 0
    if (preference === exercise.capability) return 0.5
  }
  return 1
}

export function scoreExercise(exercise: Exercise, context: ScoreContext): number {
  const equipmentFit = 1 // 已在候选过滤阶段保证
  const score =
    0.3 * goalFit(exercise, context) +
    0.2 * levelFit(exercise, context.profile) +
    0.15 * equipmentFit +
    0.1 * noveltyFit(exercise, context.familyUsage, context.exerciseUsage) +
    0.1 * timeFit(exercise, context) +
    0.15 * preferenceFit(exercise, context.profile)
  // 明确抑制“同一个动作反复出现”（例如 Hollow hold 刷屏）
  const repeatPenalty = Math.min(
    0.24,
    (context.exerciseUsage.get(exercise.id) ?? 0) * 0.06,
  )
  // 只用于打破同分，不改变确定性
  return score - repeatPenalty + context.random() * 0.001
}

export interface ScoredExercise {
  exercise: Exercise
  score: number
}

export function selectTopExercises(
  candidates: Exercise[],
  count: number,
  context: ScoreContext,
): Exercise[] {
  const scored: ScoredExercise[] = candidates.map((exercise) => ({
    exercise,
    score: scoreExercise(exercise, context),
  }))

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    if (a.exercise.level !== b.exercise.level) return a.exercise.level - b.exercise.level
    const usageA = context.familyUsage.get(a.exercise.family) ?? 0
    const usageB = context.familyUsage.get(b.exercise.family) ?? 0
    if (usageA !== usageB) return usageA - usageB
    return a.exercise.id.localeCompare(b.exercise.id)
  })

  const selected: Exercise[] = []
  const usedFamilies = new Set<string>()
  for (const item of scored) {
    if (selected.length >= count) break
    if (usedFamilies.has(item.exercise.family)) continue
    selected.push(item.exercise)
    usedFamilies.add(item.exercise.family)
  }
  for (const item of scored) {
    if (selected.length >= count) break
    if (selected.some((exercise) => exercise.id === item.exercise.id)) continue
    selected.push(item.exercise)
  }

  return selected
}

export function intensityFactor(quality: Quality): number {
  switch (quality) {
    case 'max_strength':
    case 'power':
      return INTENSITY_FACTOR.hard
    case 'power_endurance':
    case 'strength_endurance':
      return INTENSITY_FACTOR.moderate
    default:
      return INTENSITY_FACTOR.easy
  }
}
