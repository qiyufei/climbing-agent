import {
  PlanSchema,
  ProfileSchema,
  type Block,
  type Day,
  type Dose,
  type PainArea,
  type Plan,
  type PlanWarning,
  type Profile,
  type Role,
  type SessionTemplate,
  type Week,
} from '../domain/schema'
import { LIBRARY_VERSION, RULE_VERSION } from '../constants'
import { formatDate, startOfWeek } from '../utils/date'
import { fnv1a32, hashObject, mulberry32 } from '../utils/rng'
import { EXERCISES, getExerciseById } from '../library/exercises'
import {
  isEquipmentSubset,
  maxLevelForProfile,
  queryExercises,
  querySlotCandidates,
} from '../library/query'
import {
  assignTemplatesToDays,
  chooseSessionTemplateIds,
  SESSION_TEMPLATE_BY_ID,
} from './sessions'
import { getMesocycle, getPhaseForWeek, isDeloadWeek, weekVolumeFactor } from './mesocycles'
import { selectTopExercises } from './scoring'
import { computeWeekVolume } from './volume'
import { validatePlan } from './validator'
import { repairPlan } from './repair'

export interface GeneratePlanOptions {
  version?: number
  seedSalt?: string
  painArea?: PainArea
  now?: string
  /** 重新生成时沿用原计划的第 1 周周一，避免历史打卡失去锚点 */
  startDate?: string
}

interface WeekBuildContext {
  profile: Profile
  phaseFocus: ReturnType<typeof getPhaseForWeek>['focus']
  templateQuality: SessionTemplate['quality']
  factor: number
  familyUsage: Map<string, number>
  exerciseUsage: Map<string, number>
  weekExerciseUsage: Set<string>
  lastUsedWeek: Map<string, number>
  weekIndex: number
  random: () => number
  painArea: PainArea
  warnings: PlanWarning[]
}

function profileFingerprint(profile: Profile): string {
  return hashObject({
    goal: profile.goal,
    level: profile.level,
    boulderGrade: profile.boulderGrade ?? null,
    routeGrade: profile.routeGrade ?? null,
    daysPerWeek: profile.daysPerWeek,
    sessionMinutes: profile.sessionMinutes,
    planWeeks: profile.planWeeks,
    equipment: [...profile.equipment].sort(),
    injuries: [...profile.injuries].sort(),
    painAreas: [...profile.painAreas].sort(),
    preferences: [...profile.preferences].sort(),
    heightCm: profile.heightCm,
    armSpanCm: profile.armSpanCm,
    weightKg: profile.weightKg ?? null,
  })
}

function fallbackCandidates(
  slot: SessionTemplate['slots'][number],
  profile: Profile,
  painArea: PainArea,
): ReturnType<typeof queryExercises> {
  let candidates = querySlotCandidates({
    pool: slot.pool,
    qualities: slot.qualities,
    role: slot.role,
    profile,
    painArea,
  })
  if (candidates.length === 0) {
    candidates = queryExercises({
      role: slot.role,
      maxLevel: maxLevelForProfile(profile),
      painArea,
      equipment: profile.equipment,
      limit: 100,
    })
  }
  if (candidates.length === 0) {
    candidates = queryExercises({
      maxLevel: maxLevelForProfile(profile),
      painArea,
      equipment: profile.equipment,
      limit: 100,
    })
  }
  if (candidates.length === 0) {
    candidates = EXERCISES.filter(
      (exercise) =>
        exercise.level === 1 &&
        isEquipmentSubset(exercise.equipment, profile.equipment) &&
        !(painArea !== 'none' && exercise.avoidIf.includes(painArea)) &&
        (slot.role !== 'main' || exercise.role !== 'warmup'),
    )
  }
  if (candidates.length === 0) {
    const fallback = getExerciseById('strength.core.plank') ?? EXERCISES[0]
    candidates = [fallback]
  }
  return candidates
}

function templateUsable(
  template: SessionTemplate,
  profile: Profile,
  painArea: PainArea,
): boolean {
  return template.slots.every(
    (slot) =>
      querySlotCandidates({
        pool: slot.pool,
        qualities: slot.qualities,
        role: slot.role,
        profile,
        painArea,
      }).length > 0,
  )
}

function pickEquipmentFallback(
  template: SessionTemplate,
  profile: Profile,
  painArea: PainArea,
): SessionTemplate {
  const candidates = template.fingerIntensive
    ? ['session.bodyweight_strength', 'session.technique', 'session.arc', 'session.mobility_recovery']
    : ['session.bodyweight_strength', 'session.mobility_recovery', 'session.technique', 'session.arc']
  for (const id of candidates) {
    const candidate = SESSION_TEMPLATE_BY_ID.get(id)
    if (candidate && templateUsable(candidate, profile, painArea)) return candidate
  }
  return SESSION_TEMPLATE_BY_ID.get('session.mobility_recovery')!
}

function scaledDose(exerciseDose: Dose, minutes: number, factor: number, role: Role): Dose {
  const dose: Dose = { ...exerciseDose }
  const scaleWeak = role === 'main' || role === 'accessory'
  if (dose.durationMin != null) dose.durationMin = Math.max(3, minutes)
  if (scaleWeak && dose.sets != null) {
    dose.sets = Math.max(1, Math.round(dose.sets * factor))
  }
  if (dose.holdSec == null && dose.sets == null && dose.reps == null && dose.durationMin == null) {
    dose.durationMin = Math.max(3, minutes)
  }
  return dose
}

function buildDay(
  template: SessionTemplate,
  dayOfWeek: number,
  context: WeekBuildContext,
): Day {
  const blocks: Block[] = []

  for (const slot of template.slots) {
    if (slot.count <= 0) continue
    const candidates = fallbackCandidates(slot, context.profile, context.painArea)
    if (candidates.length === 0) {
      context.warnings.push({
        code: 'empty_slot',
        message: `${template.name} 的 ${slot.role} 槽位没有候选动作`,
        severity: 'warning',
      })
      continue
    }

    // 主项/补强：优先用整个计划里没出现过的动作；其次用本周没出现过的动作。
    const unused = candidates.filter(
      (exercise) => (context.exerciseUsage.get(exercise.id) ?? 0) === 0,
    )
    const unusedThisWeek = candidates.filter(
      (exercise) => !context.weekExerciseUsage.has(exercise.id),
    )
    const notRecent = candidates.filter(
      (exercise) =>
        context.weekIndex - (context.lastUsedWeek.get(exercise.id) ?? -99) > 2,
    )
    let pool = candidates
    if (slot.role === 'main' || slot.role === 'accessory') {
      if (unused.length >= slot.count) pool = unused
      else if (notRecent.length >= slot.count) pool = notRecent
      else if (unusedThisWeek.length >= slot.count) pool = unusedThisWeek
    }

    const selected = selectTopExercises(pool, slot.count, {
      profile: context.profile,
      phaseFocus: context.phaseFocus,
      templateQuality: context.templateQuality,
      role: slot.role,
      slotMinutes: slot.minutes,
      slotCount: slot.count,
      familyUsage: context.familyUsage,
      exerciseUsage: context.exerciseUsage,
      random: context.random,
    })

    const baseMinutes = Math.floor(slot.minutes / slot.count)
    const remainder = slot.minutes % slot.count
    selected.forEach((exercise, index) => {
      const rawMinutes = baseMinutes + (index < remainder ? 1 : 0)
      const effectiveFactor = slot.role === 'main' || slot.role === 'accessory' ? context.factor : 1
      const minutes = Math.max(4, Math.round(rawMinutes * effectiveFactor))
      const dose = scaledDose(exercise.dose, minutes, effectiveFactor, slot.role)

      blocks.push({
        role: slot.role,
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        dose,
        minutes,
        intensity: exercise.intensity,
        quality: exercise.quality,
        capability: exercise.capability,
        family: exercise.family,
      })

      context.exerciseUsage.set(
        exercise.id,
        (context.exerciseUsage.get(exercise.id) ?? 0) + 1,
      )
      if (slot.role !== 'warmup' && slot.role !== 'cooldown') {
        context.weekExerciseUsage.add(exercise.id)
        context.lastUsedWeek.set(exercise.id, context.weekIndex)
        context.familyUsage.set(exercise.family, (context.familyUsage.get(exercise.family) ?? 0) + 1)
      }
    })
  }

  return {
    dayOfWeek,
    templateId: template.id,
    title: template.name,
    blocks,
    totalMinutes: blocks.reduce((sum, block) => sum + block.minutes, 0),
  }
}

export function generatePlan(profileInput: Profile, options: GeneratePlanOptions = {}): Plan {
  const profile = ProfileSchema.parse(profileInput)
  const version = options.version ?? 1
  const profileHash = profileFingerprint(profile)
  const seed = fnv1a32(`${profileHash}|v${version}|${options.seedSalt ?? 'initial'}`)
  const random = mulberry32(seed)

  const meso = getMesocycle(profile.goal, profile.level, profile.planWeeks, profile.daysPerWeek)
  const warnings: PlanWarning[] = []
  const familyUsage = new Map<string, number>()
  const exerciseUsage = new Map<string, number>()
  const lastUsedWeek = new Map<string, number>()
  const weeks: Week[] = []

  for (let weekIndex = 1; weekIndex <= profile.planWeeks; weekIndex++) {
    const phase = getPhaseForWeek(meso, weekIndex)
    const isDeload = isDeloadWeek(meso, weekIndex)
    const factor = weekVolumeFactor(meso, weekIndex)
    const templateIds = chooseSessionTemplateIds(phase.name, profile.daysPerWeek)
    const assignments = assignTemplatesToDays(templateIds, profile.daysPerWeek)
    const weekExerciseUsage = new Set<string>()

    const days = assignments.map(({ dayOfWeek, templateId }) => {
      let template =
        SESSION_TEMPLATE_BY_ID.get(templateId) ??
        SESSION_TEMPLATE_BY_ID.get('session.technique')!
      if (!SESSION_TEMPLATE_BY_ID.has(templateId)) {
        warnings.push({
          code: 'missing_template',
          message: `第 ${weekIndex} 周缺少课模板 ${templateId}，已用技术课替代`,
          severity: 'warning',
          week: weekIndex,
        })
      }
      const painArea = options.painArea ?? 'none'
      if (!templateUsable(template, profile, painArea)) {
        const fallback = pickEquipmentFallback(template, profile, painArea)
        warnings.push({
          code: 'equipment_fallback',
          message: `第 ${weekIndex} 周 ${template.name} 的器械/动作不可用，已用 ${fallback.name} 替代`,
          severity: 'info',
          week: weekIndex,
        })
        template = fallback
      }
      return buildDay(template, dayOfWeek, {
        profile,
        phaseFocus: phase.focus,
        templateQuality: template.quality,
        factor,
        familyUsage,
        exerciseUsage,
        weekExerciseUsage,
        lastUsedWeek,
        weekIndex,
        random,
        painArea,
        warnings,
      })
    })

    weeks.push({
      index: weekIndex,
      phase: phase.name,
      focus: phase.focus,
      targetVolume: computeWeekVolume({ days }),
      isDeload,
      days,
    })
  }

  const plan = PlanSchema.parse({
    planId: `p_${profileHash.slice(0, 8)}_v${version}`,
    version,
    profileHash,
    mesoId: meso.id,
    libraryVersion: LIBRARY_VERSION,
    ruleVersion: RULE_VERSION,
    seed,
    weeks,
    warnings,
    startDate: options.startDate ?? startOfWeek(options.now ?? new Date()),
    generatedAt: options.now ?? new Date().toISOString(),
  })

  const repaired = repairPlan(plan, profile, options.painArea)
  const validation = validatePlan(repaired.plan, profile, { painAreas: options.painArea ? [options.painArea] : [] })
  const validationWarnings: PlanWarning[] = validation.violations
    .filter((violation) => violation.severity === 'hard')
    .map((violation) => ({
      code: `validation_${violation.property}`,
      message: violation.message,
      severity: 'warning',
    }))

  return PlanSchema.parse({
    ...repaired.plan,
    warnings: [...repaired.plan.warnings, ...repaired.warnings, ...validationWarnings],
    generatedAt: options.now ?? repaired.plan.generatedAt ?? new Date().toISOString(),
  })
}

export function planDateLabel(plan: Plan): string {
  return formatDate(plan.generatedAt)
}
