import type { PainArea, Plan, Profile, Week } from '../domain/schema'
import { getExerciseById } from '../library/exercises'
import { isEquipmentSubset } from '../library/query'
import { SESSION_TEMPLATE_BY_ID } from './sessions'
import { baselineVolume, computeWeekVolume } from './volume'

export interface ValidationViolation {
  property: 'P1' | 'P2' | 'P3' | 'P4' | 'P5' | 'P6' | 'P7' | 'P8' | 'P9' | 'P10' | 'P11' | 'P12'
  severity: 'hard' | 'soft'
  message: string
  week?: number
  dayOfWeek?: number
}

export interface ValidationResult {
  ok: boolean
  violations: ValidationViolation[]
  hardCount: number
}

export interface ValidateOptions {
  painAreas?: PainArea[]
  /** 仅在这些疼痛是临时状态时，限定只校验某一周 */
  painWeek?: number
  baseline?: number
}

function weekFingerDays(week: Week): number[] {
  return week.days
    .filter((day) => {
      const template = SESSION_TEMPLATE_BY_ID.get(day.templateId)
      return (
        template?.fingerIntensive ||
        day.blocks.some((block) => block.capability === 'finger_strength')
      )
    })
    .map((day) => day.dayOfWeek)
    .sort((a, b) => a - b)
}

export function validatePlan(
  plan: Plan,
  profile: Profile,
  options: ValidateOptions = {},
): ValidationResult {
  const violations: ValidationViolation[] = []
  const extraPainAreas = options.painAreas ?? []
  const baseline = options.baseline ?? baselineVolume(plan)

  for (const week of plan.weeks) {
    const weekPainAreas =
      options.painWeek == null || options.painWeek === week.index ? extraPainAreas : []
    const painAreas = new Set<PainArea>([...profile.painAreas, ...weekPainAreas])

    // P4 指力高强度日间隔
    const fingerDays = weekFingerDays(week)
    for (let i = 1; i < fingerDays.length; i++) {
      if (fingerDays[i] - fingerDays[i - 1] < 2) {
        violations.push({
          property: 'P4',
          severity: 'hard',
          message: `第 ${week.index} 周指力高强度日间隔不足（${fingerDays.join('、')}）`,
          week: week.index,
        })
      }
    }

    const weekVolume = computeWeekVolume(week)
    // P5 周容量偏离目标
    if (week.targetVolume > 0) {
      const ratio = weekVolume / week.targetVolume
      if (Math.abs(ratio - 1) > 0.15) {
        violations.push({
          property: 'P5',
          severity: 'hard',
          message: `第 ${week.index} 周容量偏离目标 ${Math.round((ratio - 1) * 100)}%`,
          week: week.index,
        })
      }
    }

    // P6 减量周
    if (week.isDeload && baseline > 0 && weekVolume > baseline * 0.61) {
      violations.push({
        property: 'P6',
        severity: 'hard',
        message: `第 ${week.index} 周没有明显减量（${weekVolume} / 基线 ${baseline}）`,
        week: week.index,
      })
    }

    const familyCount = new Map<string, number>()

    for (const day of week.days) {
      const template = SESSION_TEMPLATE_BY_ID.get(day.templateId)

      // P1 热身
      const warmupMinutes = day.blocks
        .filter((block) => block.role === 'warmup')
        .reduce((sum, block) => sum + block.minutes, 0)
      if (warmupMinutes < 10) {
        violations.push({
          property: 'P1',
          severity: 'hard',
          message: `第 ${week.index} 周 周${day.dayOfWeek} 热身不足 10 分钟`,
          week: week.index,
          dayOfWeek: day.dayOfWeek,
        })
      }

      // P3 时长
      if (template && day.totalMinutes > template.durationMin * 1.1) {
        violations.push({
          property: 'P3',
          severity: 'hard',
          message: `第 ${week.index} 周 周${day.dayOfWeek} 单课超时（${day.totalMinutes} 分钟）`,
          week: week.index,
          dayOfWeek: day.dayOfWeek,
        })
      }

      // P8 每节课至少 1 个 main
      const mainBlocks = day.blocks.filter((block) => block.role === 'main')
      if (mainBlocks.length === 0) {
        violations.push({
          property: 'P8',
          severity: 'hard',
          message: `第 ${week.index} 周 周${day.dayOfWeek} 没有主项`,
          week: week.index,
          dayOfWeek: day.dayOfWeek,
        })
      }

      // P9 main 品质 ≤2
      const mainQualities = new Set(mainBlocks.map((block) => block.quality))
      if (mainQualities.size > 2) {
        violations.push({
          property: 'P9',
          severity: 'hard',
          message: `第 ${week.index} 周 周${day.dayOfWeek} 主项品质超过 2 种`,
          week: week.index,
          dayOfWeek: day.dayOfWeek,
        })
      }

      for (const block of day.blocks) {
        const exercise = getExerciseById(block.exerciseId)
        if (!exercise) {
          violations.push({
            property: 'P12',
            severity: 'hard',
            message: `动作 ${block.exerciseId} 不在动作库中`,
            week: week.index,
            dayOfWeek: day.dayOfWeek,
          })
          continue
        }

        // P2 器械子集
        if (!isEquipmentSubset(exercise.equipment, profile.equipment)) {
          violations.push({
            property: 'P2',
            severity: 'hard',
            message: `第 ${week.index} 周 周${day.dayOfWeek} 使用了没有的器械：${exercise.name}`,
            week: week.index,
            dayOfWeek: day.dayOfWeek,
          })
        }

        // P7 疼痛禁忌
        for (const pain of painAreas) {
          if (pain !== 'none' && exercise.avoidIf.includes(pain)) {
            violations.push({
              property: 'P7',
              severity: 'hard',
              message: `第 ${week.index} 周 周${day.dayOfWeek} 含疼痛禁忌动作：${exercise.name}（${pain}）`,
              week: week.index,
              dayOfWeek: day.dayOfWeek,
            })
          }
        }

        // P12 剂量范围
        if (exercise.doseBounds) {
          if (
            exercise.doseBounds.sets &&
            block.dose.sets != null &&
            (block.dose.sets < exercise.doseBounds.sets[0] ||
              block.dose.sets > exercise.doseBounds.sets[1])
          ) {
            violations.push({
              property: 'P12',
              severity: 'hard',
              message: `第 ${week.index} 周 ${exercise.name} 组数超出剂量范围`,
              week: week.index,
              dayOfWeek: day.dayOfWeek,
            })
          }
          if (
            exercise.doseBounds.holdSec &&
            block.dose.holdSec != null &&
            (block.dose.holdSec < exercise.doseBounds.holdSec[0] ||
              block.dose.holdSec > exercise.doseBounds.holdSec[1])
          ) {
            violations.push({
              property: 'P12',
              severity: 'hard',
              message: `第 ${week.index} 周 ${exercise.name} 保持时间超出剂量范围`,
              week: week.index,
              dayOfWeek: day.dayOfWeek,
            })
          }
          if (
            exercise.doseBounds.minutes &&
            block.dose.durationMin != null &&
            (block.dose.durationMin < exercise.doseBounds.minutes[0] ||
              block.dose.durationMin > exercise.doseBounds.minutes[1])
          ) {
            violations.push({
              property: 'P12',
              severity: 'hard',
              message: `第 ${week.index} 周 ${exercise.name} 时长超出剂量范围`,
              week: week.index,
              dayOfWeek: day.dayOfWeek,
            })
          }
        }

        if (block.role !== 'warmup' && block.role !== 'cooldown') {
          const family = block.family ?? exercise.family
          familyCount.set(family, (familyCount.get(family) ?? 0) + 1)
        }
      }

      // P10 每周覆盖 ≥2 个 capability（软约束）
      if (day === week.days[week.days.length - 1]) {
        const capabilities = new Set(
          week.days.flatMap((item) => item.blocks.map((block) => block.capability).filter(Boolean)),
        )
        if (capabilities.size < 2) {
          violations.push({
            property: 'P10',
            severity: 'soft',
            message: `第 ${week.index} 周能力覆盖不足`,
            week: week.index,
          })
        }
      }
    }

    // P11 同 family 每周 ≤2（软约束，热身除外）
    for (const [family, count] of familyCount) {
      if (count > 2) {
        violations.push({
          property: 'P11',
          severity: 'soft',
          message: `第 ${week.index} 周 ${family} 出现 ${count} 次`,
          week: week.index,
        })
      }
    }
  }

  const hardCount = violations.filter((violation) => violation.severity === 'hard').length
  return { ok: hardCount === 0, violations, hardCount }
}
