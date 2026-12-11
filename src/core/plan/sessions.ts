import { SessionTemplateSchema, type PhaseName, type SessionTemplate } from '../domain/schema'

const rawTemplates: SessionTemplate[] = [
  SessionTemplateSchema.parse({
    id: 'session.limit_boulder',
    name: '极限抱石',
    quality: 'power',
    durationMin: 90,
    fingerIntensive: true,
    slots: [
      { role: 'warmup', count: 2, minutes: 15, pool: ['warmup'], qualities: ['warmup'] },
      { role: 'main', count: 2, minutes: 45, pool: ['technique.movement', 'technique.footwork', 'technique.balance'], qualities: ['power', 'skill'] },
      { role: 'accessory', count: 2, minutes: 20, pool: ['strength.core', 'strength.pull', 'strength.push', 'strength.lower'], qualities: ['core', 'antagonist', 'strength_endurance', 'max_strength'] },
      { role: 'cooldown', count: 1, minutes: 10, pool: ['mobility', 'recovery'], qualities: ['mobility', 'recovery'] },
    ],
  }),
  SessionTemplateSchema.parse({
    id: 'session.technique',
    name: '技术练习',
    quality: 'skill',
    durationMin: 75,
    slots: [
      { role: 'warmup', count: 1, minutes: 12, pool: ['warmup'], qualities: ['warmup'] },
      { role: 'main', count: 2, minutes: 40, pool: ['technique'], qualities: ['skill'] },
      { role: 'accessory', count: 1, minutes: 15, pool: ['strength.core', 'strength.push', 'strength.lower', 'technique'], qualities: ['core', 'antagonist', 'strength_endurance', 'skill'] },
      { role: 'cooldown', count: 1, minutes: 8, pool: ['mobility', 'recovery'], qualities: ['mobility', 'recovery'] },
    ],
  }),
  SessionTemplateSchema.parse({
    id: 'session.hangboard',
    name: '指力板',
    quality: 'max_strength',
    durationMin: 60,
    fingerIntensive: true,
    slots: [
      { role: 'warmup', count: 1, minutes: 12, pool: ['warmup'], qualities: ['warmup'] },
      { role: 'main', count: 2, minutes: 28, pool: ['strength.finger.max', 'strength.finger.endurance', 'strength.finger.pull'], qualities: ['max_strength', 'strength_endurance'] },
      { role: 'accessory', count: 1, minutes: 12, pool: ['strength.pull.scap', 'strength.push.rotation', 'strength.core', 'strength.push'], qualities: ['antagonist', 'core'] },
      { role: 'cooldown', count: 1, minutes: 8, pool: ['mobility', 'recovery'], qualities: ['mobility', 'recovery'] },
    ],
  }),
  SessionTemplateSchema.parse({
    id: 'session.pull_antagonist',
    name: '拉力与对抗',
    quality: 'antagonist',
    durationMin: 60,
    slots: [
      { role: 'warmup', count: 1, minutes: 10, pool: ['warmup'], qualities: ['warmup'] },
      { role: 'main', count: 2, minutes: 30, pool: ['strength.pull', 'strength.push'], qualities: ['max_strength', 'antagonist'] },
      { role: 'accessory', count: 1, minutes: 12, pool: ['strength.core', 'strength.push', 'strength.lower'], qualities: ['core', 'antagonist', 'strength_endurance'] },
      { role: 'cooldown', count: 1, minutes: 8, pool: ['mobility', 'recovery'], qualities: ['mobility', 'recovery'] },
    ],
  }),
  SessionTemplateSchema.parse({
    id: 'session.pe_4x4',
    name: '力量耐力间歇',
    quality: 'power_endurance',
    durationMin: 75,
    slots: [
      { role: 'warmup', count: 2, minutes: 15, pool: ['warmup'], qualities: ['warmup'] },
      { role: 'main', count: 1, minutes: 40, pool: ['endurance.pe'], qualities: ['power_endurance'] },
      { role: 'accessory', count: 1, minutes: 12, pool: ['strength.core', 'strength.push', 'strength.lower'], qualities: ['core', 'antagonist', 'strength_endurance'] },
      { role: 'cooldown', count: 1, minutes: 8, pool: ['mobility', 'recovery'], qualities: ['mobility', 'recovery'] },
    ],
  }),
  SessionTemplateSchema.parse({
    id: 'session.arc',
    name: '有氧耐力',
    quality: 'aerobic_capacity',
    durationMin: 60,
    slots: [
      { role: 'warmup', count: 1, minutes: 10, pool: ['warmup'], qualities: ['warmup'] },
      { role: 'main', count: 1, minutes: 40, pool: ['endurance.arc'], qualities: ['aerobic_capacity'] },
      { role: 'cooldown', count: 1, minutes: 10, pool: ['mobility', 'recovery'], qualities: ['mobility', 'recovery'] },
    ],
  }),
  SessionTemplateSchema.parse({
    id: 'session.project',
    name: '项目/户外',
    quality: 'skill',
    durationMin: 120,
    slots: [
      { role: 'warmup', count: 2, minutes: 20, pool: ['warmup'], qualities: ['warmup'] },
      { role: 'main', count: 2, minutes: 70, pool: ['technique', 'endurance.arc'], qualities: ['skill', 'power'] },
      { role: 'accessory', count: 2, minutes: 20, pool: ['strength.core', 'strength.pull', 'strength.push', 'strength.lower'], qualities: ['core', 'antagonist', 'strength_endurance'] },
      { role: 'cooldown', count: 1, minutes: 10, pool: ['mobility', 'recovery'], qualities: ['mobility', 'recovery'] },
    ],
  }),
  SessionTemplateSchema.parse({
    id: 'session.bodyweight_strength',
    name: '自重力量与核心',
    quality: 'max_strength',
    durationMin: 60,
    slots: [
      { role: 'warmup', count: 1, minutes: 10, pool: ['warmup'], qualities: ['warmup'] },
      { role: 'main', count: 2, minutes: 28, pool: ['strength.push', 'strength.pull', 'strength.lower'], qualities: ['max_strength', 'antagonist', 'strength_endurance'] },
      { role: 'accessory', count: 2, minutes: 14, pool: ['strength.core', 'strength.lower', 'strength.push'], qualities: ['core', 'strength_endurance', 'antagonist'] },
      { role: 'cooldown', count: 1, minutes: 8, pool: ['mobility', 'recovery'], qualities: ['mobility', 'recovery'] },
    ],
  }),
  SessionTemplateSchema.parse({
    id: 'session.mobility_recovery',
    name: '活动度与恢复',
    quality: 'recovery',
    durationMin: 50,
    slots: [
      { role: 'warmup', count: 1, minutes: 10, pool: ['warmup'], qualities: ['warmup'] },
      { role: 'main', count: 2, minutes: 30, pool: ['mobility', 'recovery'], qualities: ['mobility', 'recovery'] },
      { role: 'cooldown', count: 1, minutes: 10, pool: ['mobility', 'recovery'], qualities: ['mobility', 'recovery'] },
    ],
  }),
]

export const SESSION_TEMPLATES = rawTemplates
export const SESSION_TEMPLATE_BY_ID = new Map(
  SESSION_TEMPLATES.map((template) => [template.id, template]),
)

export const FINGER_INTENSIVE_TEMPLATE_IDS = new Set(
  SESSION_TEMPLATES.filter((template) => template.fingerIntensive).map((template) => template.id),
)

export const PHASE_SESSION_ORDER: Record<PhaseName, string[]> = {
  base: [
    'session.technique',
    'session.arc',
    'session.limit_boulder',
    'session.bodyweight_strength',
    'session.pull_antagonist',
    'session.mobility_recovery',
  ],
  strength: [
    'session.limit_boulder',
    'session.hangboard',
    'session.pull_antagonist',
    'session.bodyweight_strength',
    'session.technique',
    'session.mobility_recovery',
  ],
  pe: [
    'session.pe_4x4',
    'session.arc',
    'session.technique',
    'session.project',
    'session.bodyweight_strength',
    'session.mobility_recovery',
  ],
  taper: [
    'session.technique',
    'session.project',
    'session.mobility_recovery',
    'session.bodyweight_strength',
    'session.pull_antagonist',
    'session.arc',
  ],
}

export const WEEK_DAY_PATTERNS: Record<number, number[]> = {
  1: [3],
  2: [2, 5],
  3: [1, 3, 5],
  4: [1, 3, 5, 6],
  5: [1, 2, 4, 5, 6],
  6: [1, 2, 3, 4, 5, 6],
  7: [1, 2, 3, 4, 5, 6, 7],
}

export function chooseSessionTemplateIds(phase: PhaseName, daysPerWeek: number): string[] {
  const days = Math.max(1, Math.min(7, daysPerWeek))
  const order = PHASE_SESSION_ORDER[phase]
  const fingerMax = phase === 'strength' ? (days >= 3 ? 2 : 1) : phase === 'base' ? 1 : 0

  const selected: string[] = []
  let fingerCount = 0
  for (const id of order) {
    if (selected.length >= days) break
    const template = SESSION_TEMPLATE_BY_ID.get(id)
    if (!template) continue
    if (template.fingerIntensive) {
      if (fingerCount >= fingerMax) continue
      fingerCount += 1
    }
    selected.push(id)
  }

  if (selected.length < days) {
    const fillers = [
      'session.technique',
      'session.mobility_recovery',
      'session.arc',
      'session.pull_antagonist',
      'session.project',
    ]
    for (const id of fillers) {
      if (selected.length >= days) break
      if (!selected.includes(id)) selected.push(id)
    }
  }
  while (selected.length < days) selected.push('session.technique')

  return selected.slice(0, days)
}

/**
 * 把指力高强度课优先放到相隔 ≥2 天的日期；其余课填剩余日期。
 */
export function assignTemplatesToDays(
  templateIds: string[],
  daysPerWeek: number,
): { dayOfWeek: number; templateId: string }[] {
  const pattern = WEEK_DAY_PATTERNS[Math.max(1, Math.min(7, daysPerWeek))] ?? WEEK_DAY_PATTERNS[3]
  const days = pattern.slice(0, templateIds.length)
  const fingerTemplates = templateIds.filter((id) => FINGER_INTENSIVE_TEMPLATE_IDS.has(id))
  const otherTemplates = templateIds.filter((id) => !FINGER_INTENSIVE_TEMPLATE_IDS.has(id))

  const fingerSlots: number[] = []
  for (let i = 0; i < days.length; i += 2) fingerSlots.push(i)
  const usedSlots = new Set<number>()
  const assigned: (string | undefined)[] = new Array(days.length).fill(undefined)

  fingerTemplates.forEach((id, index) => {
    const slot = fingerSlots[index]
    if (slot != null && !usedSlots.has(slot)) {
      assigned[slot] = id
      usedSlots.add(slot)
    }
  })

  const otherSlots = days.map((_, index) => index).filter((index) => !usedSlots.has(index))
  otherTemplates.forEach((id, index) => {
    const slot = otherSlots[index]
    if (slot != null) assigned[slot] = id
  })

  return days.map((dayOfWeek, index) => ({
    dayOfWeek,
    templateId: assigned[index] ?? otherTemplates[0] ?? 'session.technique',
  }))
}
