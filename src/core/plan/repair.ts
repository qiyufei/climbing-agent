import {
  PlanSchema,
  type Block,
  type Day,
  type Exercise,
  type PainArea,
  type Plan,
  type PlanWarning,
  type Profile,
  type Week,
} from '../domain/schema'
import { getExerciseById } from '../library/exercises'
import {
  isExerciseEligible,
  isEquipmentSubset,
  maxLevelForProfile,
  queryExercises,
} from '../library/query'
import { baselineVolume, computeWeekVolume } from './volume'

export interface RepairResult {
  plan: Plan
  warnings: PlanWarning[]
}

function activePainAreas(
  profile: Profile,
  extra: PainArea | undefined,
  extraWeek: number | undefined,
  weekIndex: number,
): PainArea[] {
  const set = new Set<PainArea>(profile.painAreas)
  if (extra && extra !== 'none' && (extraWeek == null || extraWeek === weekIndex)) {
    set.add(extra)
  }
  return [...set].filter((pain) => pain !== 'none')
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function leastUsed(
  candidates: Exercise[],
  usage: Map<string, number>,
): Exercise | undefined {
  return [...candidates].sort((a, b) => {
    const usageA = usage.get(a.id) ?? 0
    const usageB = usage.get(b.id) ?? 0
    if (usageA !== usageB) return usageA - usageB
    if (a.level !== b.level) return a.level - b.level
    return a.id.localeCompare(b.id)
  })[0]
}

function safeReplacement(
  block: Block,
  profile: Profile,
  pains: PainArea[],
  usage: Map<string, number>,
): Exercise | undefined {
  const original = getExerciseById(block.exerciseId)
  const painArea = pains[0] ?? 'none'
  const candidates = queryExercises({
    category: original?.category,
    maxLevel: maxLevelForProfile(profile),
    painArea,
    equipment: profile.equipment,
    limit: 200,
  }).filter(
    (exercise) =>
      exercise.id !== block.exerciseId &&
      pains.every((pain) => !exercise.avoidIf.includes(pain)) &&
      isExerciseEligible(exercise, profile, painArea) &&
      isEquipmentSubset(exercise.equipment, profile.equipment),
  )

  const sameRoleAndQuality = candidates.filter(
    (exercise) =>
      exercise.role === (original?.role ?? block.role) &&
      exercise.quality === (original?.quality ?? block.quality),
  )
  const sameRole = candidates.filter(
    (exercise) => exercise.role === (original?.role ?? block.role),
  )
  const pool =
    sameRoleAndQuality.length > 0
      ? sameRoleAndQuality
      : sameRole.length > 0
        ? sameRole
        : candidates

  const chosen = leastUsed(pool, usage)
  if (chosen) usage.set(chosen.id, (usage.get(chosen.id) ?? 0) + 1)
  return chosen
}

function clampBlockDose(block: Block, exercise: Exercise): void {
  const bounds = exercise.doseBounds
  if (!bounds) return
  if (bounds.sets && block.dose.sets != null) {
    block.dose.sets = clamp(block.dose.sets, bounds.sets[0], bounds.sets[1])
  }
  if (bounds.holdSec && block.dose.holdSec != null) {
    block.dose.holdSec = clamp(block.dose.holdSec, bounds.holdSec[0], bounds.holdSec[1])
  }
  if (bounds.minutes && block.dose.durationMin != null) {
    block.dose.durationMin = clamp(block.dose.durationMin, bounds.minutes[0], bounds.minutes[1])
  }
}

export function repairPlan(
  planInput: Plan,
  profile: Profile,
  extraPainArea?: PainArea,
  extraPainWeek?: number,
): RepairResult {
  const plan = PlanSchema.parse(JSON.parse(JSON.stringify(planInput)))
  const warnings: PlanWarning[] = []
  const baseline = baselineVolume(plan)
  const usage = new Map<string, number>()
  for (const week of plan.weeks) {
    for (const day of week.days) {
      for (const block of day.blocks) {
        usage.set(block.exerciseId, (usage.get(block.exerciseId) ?? 0) + 1)
      }
    }
  }

  for (const week of plan.weeks) {
    const pains = activePainAreas(profile, extraPainArea, extraPainWeek, week.index)
    const primaryPain = pains[0] ?? 'none'
    for (const day of week.days) {
      const repairedBlocks: Block[] = []
      for (const block of day.blocks) {
        let exercise = getExerciseById(block.exerciseId)

        if (!exercise) {
          const replacement = safeReplacement(block, profile, pains, usage)
          if (replacement) {
            warnings.push({
              code: 'repair_missing_exercise',
              message: `第 ${week.index} 周替换了不存在的动作 ${block.exerciseId}`,
              severity: 'warning',
              week: week.index,
            })
            exercise = replacement
            block.exerciseId = replacement.id
            block.exerciseName = replacement.name
            block.intensity = replacement.intensity
            block.quality = replacement.quality
            block.capability = replacement.capability
            block.family = replacement.family
          } else {
            warnings.push({
              code: 'repair_drop_exercise',
              message: `第 ${week.index} 周移除了不存在的动作 ${block.exerciseId}`,
              severity: 'warning',
              week: week.index,
            })
            continue
          }
        }

        const violatesPain = pains.some((pain) => exercise!.avoidIf.includes(pain))
        const violatesEquipment = !isEquipmentSubset(exercise.equipment, profile.equipment)
        if (violatesPain || violatesEquipment) {
          const replacement = safeReplacement(block, profile, pains, usage)
          if (replacement) {
            warnings.push({
              code: violatesPain ? 'repair_pain_exclusion' : 'repair_equipment',
              message: `第 ${week.index} 周替换了不合规动作 ${exercise.name} → ${replacement.name}`,
              severity: 'warning',
              week: week.index,
            })
            block.exerciseId = replacement.id
            block.exerciseName = replacement.name
            block.intensity = replacement.intensity
            block.quality = replacement.quality
            block.capability = replacement.capability
            block.family = replacement.family
            exercise = replacement
          } else {
            warnings.push({
              code: 'repair_drop_block',
              message: `第 ${week.index} 周移除了没有安全替代的动作 ${exercise.name}`,
              severity: 'warning',
              week: week.index,
            })
            continue
          }
        }

        block.family = block.family ?? exercise.family
        block.capability = block.capability ?? exercise.capability
        clampBlockDose(block, exercise)
        repairedBlocks.push(block)
      }

      day.blocks = repairedBlocks

      // P8：至少一个主项
      if (!day.blocks.some((block) => block.role === 'main')) {
        const candidates = queryExercises({
          role: 'main',
          maxLevel: maxLevelForProfile(profile),
          painArea: primaryPain,
          equipment: profile.equipment,
          limit: 100,
        }).filter(
          (exercise) =>
            isExerciseEligible(exercise, profile, primaryPain) &&
            isEquipmentSubset(exercise.equipment, profile.equipment),
        )
        const replacement = leastUsed(candidates, usage)
        if (replacement) {
          usage.set(replacement.id, (usage.get(replacement.id) ?? 0) + 1)
          day.blocks.push({
            role: 'main',
            exerciseId: replacement.id,
            exerciseName: replacement.name,
            dose: { ...replacement.dose, durationMin: replacement.dose.durationMin ?? 15 },
            minutes: Math.min(15, Math.max(8, replacement.dose.durationMin ?? 15)),
            intensity: replacement.intensity,
            quality: replacement.quality,
            capability: replacement.capability,
            family: replacement.family,
          })
          warnings.push({
            code: 'repair_add_main',
            message: `第 ${week.index} 周 周${day.dayOfWeek} 补充了主项 ${replacement.name}`,
            severity: 'warning',
            week: week.index,
          })
        }
      }

      // P1：热身至少 10 分钟
      const warmupMinutes = day.blocks
        .filter((block) => block.role === 'warmup')
        .reduce((sum, block) => sum + block.minutes, 0)
      if (warmupMinutes < 10) {
        const warmupCandidates = queryExercises({
          category: 'warmup',
          maxLevel: 1,
          painArea: primaryPain,
          equipment: profile.equipment,
          limit: 30,
        }).filter(
          (exercise) =>
            isExerciseEligible(exercise, profile, primaryPain) &&
            isEquipmentSubset(exercise.equipment, profile.equipment),
        )
        const warmup = leastUsed(warmupCandidates, usage)
        if (warmup) {
          usage.set(warmup.id, (usage.get(warmup.id) ?? 0) + 1)
          day.blocks.unshift({
            role: 'warmup',
            exerciseId: warmup.id,
            exerciseName: warmup.name,
            dose: { ...warmup.dose, durationMin: 10 },
            minutes: 10,
            intensity: warmup.intensity,
            quality: warmup.quality,
            capability: warmup.capability,
            family: warmup.family,
          })
          warnings.push({
            code: 'repair_add_warmup',
            message: `第 ${week.index} 周 周${day.dayOfWeek} 补充了热身`,
            severity: 'warning',
            week: week.index,
          })
        }
      }

      // P9：主项品质 ≤2
      const mainBlocks = day.blocks.filter((block) => block.role === 'main')
      const qualities = [...new Set(mainBlocks.map((block) => block.quality))]
      if (qualities.length > 2) {
        const allowed = new Set(qualities.slice(0, 2))
        for (const block of mainBlocks) {
          if (allowed.has(block.quality)) continue
          const candidates = queryExercises({
            quality: qualities[0],
            role: 'main',
            maxLevel: maxLevelForProfile(profile),
            painArea: primaryPain,
            equipment: profile.equipment,
            limit: 30,
          }).filter(
            (exercise) =>
              isExerciseEligible(exercise, profile, primaryPain) &&
              isEquipmentSubset(exercise.equipment, profile.equipment),
          )
          const replacement = leastUsed(candidates, usage)
          if (replacement) {
            usage.set(replacement.id, (usage.get(replacement.id) ?? 0) + 1)
            block.exerciseId = replacement.id
            block.exerciseName = replacement.name
            block.dose = { ...replacement.dose }
            block.intensity = replacement.intensity
            block.quality = replacement.quality
            block.capability = replacement.capability
            block.family = replacement.family
          }
        }
        warnings.push({
          code: 'repair_main_quality',
          message: `第 ${week.index} 周 周${day.dayOfWeek} 主项品质收敛到 2 种`,
          severity: 'warning',
          week: week.index,
        })
      }

      day.totalMinutes = day.blocks.reduce((sum, block) => sum + block.minutes, 0)
    }

    // P4：指力日间隔；把后一个相邻日的指力主项替换为技术主项
    repairFingerGap(week, profile, primaryPain, warnings, usage)
    week.targetVolume = computeWeekVolume(week)
  }

  // P6：减量周若仍偏高，再压一次
  for (const week of plan.weeks) {
    if (!week.isDeload) continue
    let volume = computeWeekVolume(week)
    if (baseline > 0 && volume > baseline * 0.6) {
      for (const day of week.days) {
        for (const block of day.blocks) {
          if (block.role === 'warmup' || block.role === 'cooldown') continue
          block.minutes = Math.max(4, Math.round(block.minutes * 0.8))
          if (block.dose.sets != null) {
            block.dose.sets = Math.max(1, Math.round(block.dose.sets * 0.8))
          }
        }
        day.totalMinutes = day.blocks.reduce((sum, block) => sum + block.minutes, 0)
      }
      volume = computeWeekVolume(week)
      week.targetVolume = volume
      warnings.push({
        code: 'repair_deload_volume',
        message: `第 ${week.index} 周进一步压缩了减量容量`,
        severity: 'warning',
        week: week.index,
      })
    }
  }

  return {
    plan: PlanSchema.parse(plan),
    warnings,
  }
}

function repairFingerGap(
  week: Week,
  profile: Profile,
  painArea: PainArea,
  warnings: PlanWarning[],
  usage: Map<string, number>,
): void {
  const fingerDays = week.days
    .filter((day) => {
      const hasFinger = day.blocks.some((block) => {
        const exercise = getExerciseById(block.exerciseId)
        return exercise?.capability === 'finger_strength'
      })
      return hasFinger
    })
    .map((day) => day.dayOfWeek)
    .sort((a, b) => a - b)

  for (let i = 1; i < fingerDays.length; i++) {
    if (fingerDays[i] - fingerDays[i - 1] >= 2) continue
    const day = week.days.find((item) => item.dayOfWeek === fingerDays[i])
    if (!day) continue
    const alternatives = queryExercises({
      role: 'main',
      maxLevel: maxLevelForProfile(profile),
      painArea,
      equipment: profile.equipment,
      limit: 100,
    }).filter(
      (exercise) =>
        exercise.capability !== 'finger_strength' &&
        isExerciseEligible(exercise, profile, painArea) &&
        isEquipmentSubset(exercise.equipment, profile.equipment),
    )
    const alternative = leastUsed(alternatives, usage)
    if (!alternative) continue
    usage.set(alternative.id, (usage.get(alternative.id) ?? 0) + 1)
    day.blocks = day.blocks.map((block) => {
      const exercise = getExerciseById(block.exerciseId)
      if (exercise?.capability !== 'finger_strength') return block
      return {
        ...block,
        exerciseId: alternative.id,
        exerciseName: alternative.name,
        dose: { ...alternative.dose },
        intensity: alternative.intensity,
        quality: alternative.quality,
        capability: alternative.capability,
        family: alternative.family,
      }
    })
    day.totalMinutes = day.blocks.reduce((sum, block) => sum + block.minutes, 0)
    warnings.push({
      code: 'repair_finger_gap',
      message: `第 ${week.index} 周 周${day.dayOfWeek} 的指力主项已替换以拉开间隔`,
      severity: 'warning',
      week: week.index,
    })
  }
}
