import {
  CheckinSchema,
  type Checkin,
  type PainArea,
  type PainNature,
} from '../core/domain/schema'
import { newId } from '../core/utils/ids'
import { diffDays } from '../core/utils/date'

export interface CheckinInput {
  weekStart: string
  plannedSessions: number
  completedSessions: number
  avgRpe: number
  painMax: number
  painLocation: PainArea
  painNature: PainNature[]
  sleepHours: number
  lowSleepDays: number
  performanceNote?: string
  maxGrade?: string
  note?: string
}

export function computeDataQuality(input: CheckinInput): number {
  let present = 0
  if (input.plannedSessions > 0) present += 1
  if (input.completedSessions >= 0) present += 1
  if (input.avgRpe > 0) present += 1
  if (input.sleepHours > 0) present += 1
  if (input.painMax >= 0) present += 1
  const completeness = present / 5
  const timeliness = Math.abs(diffDays(new Date(), input.weekStart)) <= 8 ? 1 : 0.8
  return Math.round(completeness * timeliness * 100) / 100
}

export function buildCheckin(input: CheckinInput, existing?: Checkin): Checkin {
  return CheckinSchema.parse({
    id: existing?.id ?? newId('ci'),
    weekStart: input.weekStart,
    plannedSessions: Math.max(0, input.plannedSessions),
    completedSessions: Math.max(0, input.completedSessions),
    avgRpe: input.avgRpe,
    painMax: input.painMax,
    painLocation: input.painLocation,
    painNature: input.painNature,
    sleepHours: input.sleepHours,
    lowSleepDays: input.lowSleepDays,
    performanceNote: input.performanceNote,
    maxGrade: input.maxGrade,
    note: input.note ?? '',
    dataQuality: computeDataQuality(input),
    submittedAt: new Date().toISOString(),
  })
}
