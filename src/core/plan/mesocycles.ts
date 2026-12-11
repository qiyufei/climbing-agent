import {
  MesocycleSchema,
  type Goal,
  type Level,
  type Mesocycle,
  type PhaseName,
  type Quality,
} from '../domain/schema'

export interface PhaseTemplate {
  weeks: number[]
  name: PhaseName
  focus: Quality[]
  volume: number
}

export interface MesocycleTemplate {
  id: string
  goal: Goal
  level: Level
  weeks: 4 | 8 | 12
  phases: PhaseTemplate[]
  deloadWeeks: number[]
}

const PHASES: Record<4 | 8 | 12, PhaseTemplate[]> = {
  4: [
    { weeks: [1, 2], name: 'base', focus: ['skill', 'aerobic_capacity'], volume: 1.0 },
    { weeks: [3], name: 'strength', focus: ['max_strength', 'power'], volume: 0.95 },
    { weeks: [4], name: 'taper', focus: ['skill'], volume: 0.5 },
  ],
  8: [
    { weeks: [1, 2], name: 'base', focus: ['skill', 'aerobic_capacity'], volume: 1.0 },
    { weeks: [3, 4, 5, 6], name: 'strength', focus: ['max_strength', 'power'], volume: 0.95 },
    { weeks: [7], name: 'pe', focus: ['power_endurance'], volume: 1.0 },
    { weeks: [8], name: 'taper', focus: ['skill'], volume: 0.5 },
  ],
  12: [
    { weeks: [1, 2, 3, 4], name: 'base', focus: ['skill', 'aerobic_capacity'], volume: 1.0 },
    { weeks: [5, 6, 7, 8], name: 'strength', focus: ['max_strength', 'power'], volume: 0.95 },
    { weeks: [9, 10, 11], name: 'pe', focus: ['power_endurance'], volume: 1.0 },
    { weeks: [12], name: 'taper', focus: ['skill'], volume: 0.5 },
  ],
}

const DELOAD_WEEKS: Record<4 | 8 | 12, number[]> = {
  4: [4],
  8: [8],
  12: [4, 8, 12],
}

export function getMesocycle(
  goal: Goal,
  level: Level,
  weeks: 4 | 8 | 12,
  daysPerWeek: number,
): MesocycleTemplate {
  return {
    id: `meso.${goal}.${weeks}w.${level}`,
    goal,
    level,
    weeks,
    phases: PHASES[weeks],
    deloadWeeks: DELOAD_WEEKS[weeks],
  }
}

export function toMesocycleSchema(template: MesocycleTemplate, daysPerWeek: number): Mesocycle {
  return MesocycleSchema.parse({
    id: template.id,
    goal: template.goal,
    level: template.level,
    weeks: template.weeks,
    daysPerWeek,
    phases: template.phases.map((phase) => ({
      weeks: phase.weeks,
      name: phase.name,
      focus: phase.focus,
      volume: phase.volume,
    })),
    deloadWeeks: template.deloadWeeks,
  })
}

export function getPhaseForWeek(template: MesocycleTemplate, week: number): PhaseTemplate {
  return template.phases.find((phase) => phase.weeks.includes(week)) ?? template.phases[0]
}

export function isDeloadWeek(template: MesocycleTemplate, week: number): boolean {
  return template.deloadWeeks.includes(week)
}

export function weekVolumeFactor(template: MesocycleTemplate, week: number): number {
  const phase = getPhaseForWeek(template, week)
  if (!isDeloadWeek(template, week)) return phase.volume
  return phase.name === 'taper' ? 0.5 : 0.6
}
