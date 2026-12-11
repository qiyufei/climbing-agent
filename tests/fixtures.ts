import type { Checkin, Profile } from '@/core/domain/schema'

export const NOW = '2026-12-11T08:00:00.000Z'

export function demoProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: 'u_demo',
    nickname: '小岩',
    heightCm: 175,
    armSpanCm: 180,
    weightKg: 68,
    sleepHabit: '通常 7 小时',
    dietNote: '',
    activityHabit: '每周 3 次岩馆',
    fitnessNotes: '',
    goal: 'boulder',
    level: 'intermediate',
    boulderGrade: 'V4',
    routeGrade: '5.10c',
    daysPerWeek: 3,
    sessionMinutes: 90,
    planWeeks: 8,
    equipment: ['wall', 'boulder', 'hangboard', 'pullup_bar', 'dumbbell', 'bands'],
    injuries: [],
    painAreas: [],
    preferences: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function checkin(partial: Partial<Checkin> & Pick<Checkin, 'weekStart'>): Checkin {
  return {
    id: `ci_${partial.weekStart}`,
    plannedSessions: 3,
    completedSessions: 3,
    avgRpe: 7,
    painMax: 0,
    painLocation: 'none',
    painNature: [],
    sleepHours: 7.5,
    lowSleepDays: 0,
    note: '',
    dataQuality: 0.9,
    submittedAt: `${partial.weekStart}T20:00:00.000Z`,
    ...partial,
  }
}

/** W1–W4 演示剧本（周一为 weekStart） */
export function demoCheckins(): Checkin[] {
  return [
    checkin({
      weekStart: '2026-11-02',
      plannedSessions: 3,
      completedSessions: 3,
      avgRpe: 7,
      painMax: 0,
      sleepHours: 7.5,
    }),
    checkin({
      weekStart: '2026-11-09',
      plannedSessions: 2,
      completedSessions: 1,
      avgRpe: 8,
      painMax: 4,
      painLocation: 'shoulder',
      painNature: ['dull'],
      sleepHours: 5.5,
      lowSleepDays: 2,
      dataQuality: 0.85,
    }),
    checkin({
      weekStart: '2026-11-16',
      plannedSessions: 3,
      completedSessions: 3,
      avgRpe: 6,
      painMax: 0,
      sleepHours: 7,
    }),
    checkin({
      weekStart: '2026-11-23',
      plannedSessions: 3,
      completedSessions: 3,
      avgRpe: 6.5,
      painMax: 0,
      sleepHours: 7.2,
    }),
  ]
}
