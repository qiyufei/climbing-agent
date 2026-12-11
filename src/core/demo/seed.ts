import type { Checkin, Decision, Plan, Profile } from '../domain/schema'
import { generatePlan } from '../plan/generator'
import { evaluateWeek } from '../decision/kernel'
import { applyDecision } from '../decision/apply'
import { addDays } from '../utils/date'

export const DEMO_NOW = '2026-12-11T08:00:00.000Z'
export const DEMO_FIRST_WEEK = '2026-11-02'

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
    createdAt: DEMO_NOW,
    updatedAt: DEMO_NOW,
    ...overrides,
  }
}

function makeCheckin(
  partial: Partial<Checkin> & Pick<Checkin, 'weekStart'>,
): Checkin {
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

export function demoCheckins(): Checkin[] {
  return [
    makeCheckin({
      weekStart: DEMO_FIRST_WEEK,
      plannedSessions: 3,
      completedSessions: 3,
      avgRpe: 7,
      painMax: 0,
      sleepHours: 7.5,
    }),
    makeCheckin({
      weekStart: addDays(DEMO_FIRST_WEEK, 7),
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
    makeCheckin({
      weekStart: addDays(DEMO_FIRST_WEEK, 14),
      plannedSessions: 3,
      completedSessions: 3,
      avgRpe: 6,
      painMax: 0,
      sleepHours: 7,
    }),
    makeCheckin({
      weekStart: addDays(DEMO_FIRST_WEEK, 21),
      plannedSessions: 3,
      completedSessions: 3,
      avgRpe: 6.5,
      painMax: 0,
      sleepHours: 7.2,
    }),
  ]
}

export interface DemoStep {
  week: number
  weekStart: string
  planBefore: Plan
  decision: Decision
  planAfter?: Plan
}

export interface DemoScenarioResult {
  profile: Profile
  checkins: Checkin[]
  plan: Plan
  versions: Plan[]
  steps: DemoStep[]
  decisions: Decision[]
}

function stepNow(week: number): string {
  return new Date(Date.parse(DEMO_NOW) + week * 86_400_000).toISOString()
}

/** 纯函数演示：W1 hold / W2 deload / W3 ramp 80% / W4 ramp 90% */
export function runDemoScenario(): DemoScenarioResult {
  const profile = demoProfile()
  const checkins = demoCheckins()
  let plan = generatePlan(profile, { now: DEMO_NOW })
  const versions: Plan[] = [plan]
  const decisions: Decision[] = []
  const steps: DemoStep[] = []

  for (let week = 1; week <= checkins.length; week++) {
    const planBefore = plan
    const decision = evaluateWeek({
      profile,
      plan: planBefore,
      currentWeek: week,
      checkins: checkins.slice(0, week),
      previousDecisions: [...decisions],
      previousDecision: decisions[decisions.length - 1],
      now: stepNow(week),
    })
    decisions.push(decision)

    let planAfter: Plan | undefined
    if (decision.action !== 'hold' && decision.action !== 'escalate') {
      planAfter = applyDecision(planBefore, decision, profile, {
        previousDecision: decisions[decisions.length - 2],
        baselinePlan: versions[0],
        now: stepNow(week),
      })
      plan = planAfter
      versions.push(planAfter)
    }

    steps.push({
      week,
      weekStart: checkins[week - 1].weekStart,
      planBefore,
      decision,
      planAfter,
    })
  }

  return { profile, checkins, plan, versions, steps, decisions }
}
