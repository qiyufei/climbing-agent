import type {
  DailyCheckinDraft,
  Equipment,
  Goal,
  Level,
  PainArea,
  Profile,
} from '../../core/domain/schema'
import { formatDate, addDays } from '../../core/utils/date'
import { newId } from '../../core/utils/ids'

const CN_DIGITS: Record<string, number> = {
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
}

export function parseChineseNumber(value: string): number | undefined {
  const trimmed = value.trim()
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed)
  if (trimmed === '十') return 10
  if (trimmed.startsWith('十')) {
    const rest = CN_DIGITS[trimmed.slice(1)]
    return rest ? 10 + rest : undefined
  }
  if (trimmed.includes('十')) {
    const [tens, ones] = trimmed.split('十')
    const tensValue = CN_DIGITS[tens] ?? (tens === '' ? 1 : undefined)
    const onesValue = ones ? CN_DIGITS[ones] : 0
    if (tensValue == null || onesValue == null) return undefined
    return tensValue * 10 + onesValue
  }
  return CN_DIGITS[trimmed]
}

const EQUIPMENT_KEYWORDS: Array<[RegExp, Equipment]> = [
  [/无器械|自重|徒手|在家/, 'none'],
  [/岩馆|岩壁/, 'wall'],
  [/抱石墙/, 'boulder'],
  [/指力板|fingerboard|hangboard/i, 'hangboard'],
  [/引体架|单杠|引体向上杆/, 'pullup_bar'],
  [/哑铃/, 'dumbbell'],
  [/壶铃/, 'kettlebell'],
  [/吊环/, 'rings'],
  [/弹力带|阻力带/, 'bands'],
  [/系统板/, 'system_board'],
  [/校园板/, 'campus_board'],
  [/户外|野攀/, 'outdoor'],
]

const PAIN_KEYWORDS: Array<[RegExp, PainArea]> = [
  [/手指|指屈肌|指头/, 'finger'],
  [/肩膀|肩部|肩/, 'shoulder'],
  [/手肘|肘/, 'elbow'],
  [/手腕|腕/, 'wrist'],
  [/膝盖|膝/, 'knee'],
  [/腰背|腰/, 'back'],
  [/髋/, 'hip'],
  [/脚踝|踝/, 'ankle'],
]

export interface ProfileSlots {
  nickname?: string
  heightCm?: number
  armSpanCm?: number
  weightKg?: number
  goal?: Goal
  level?: Level
  boulderGrade?: string
  routeGrade?: string
  daysPerWeek?: number
  sessionMinutes?: number
  planWeeks?: 4 | 8 | 12
  equipment?: Equipment[]
  painAreas?: PainArea[]
  preferences?: string[]
}

export function extractProfileSlots(text: string): ProfileSlots {
  const slots: ProfileSlots = {}
  const value = text.toLowerCase()

  if (/抱石(?!墙)/.test(text)) slots.goal = 'boulder'
  else if (/路线|难度攀|先锋/.test(text)) slots.goal = 'route'

  if (/入门|新手|初学|刚开始/.test(text)) slots.level = 'beginner'
  else if (/进阶|中级/.test(text)) slots.level = 'intermediate'
  else if (/高级|高手|资深/.test(text)) slots.level = 'advanced'

  const daysMatch = /(?:每周|一周|周)\s*(?:练|训练)?\s*([一二两三四五六七八九十\d]+)\s*(?:天|次|练)/.exec(text)
  if (daysMatch) {
    const days = parseChineseNumber(daysMatch[1])
    if (days && days >= 1 && days <= 7) slots.daysPerWeek = Math.round(days)
  }

  const hourMatch = /(?:每次|一次|单次|时长)?\s*(\d+(?:\.\d+)?)\s*小时/.exec(text)
  const minuteMatch = /(?:每次|一次|单次|时长)?\s*(\d+)\s*分钟/.exec(text)
  if (minuteMatch) {
    const minutes = Number(minuteMatch[1])
    if (minutes >= 20 && minutes <= 240) slots.sessionMinutes = minutes
  } else if (hourMatch) {
    const hours = Number(hourMatch[1])
    if (hours > 0 && hours <= 5) slots.sessionMinutes = Math.round(hours * 60)
  }

  for (const match of text.matchAll(/([一二三四五六七八九十\d]+)\s*周/g)) {
    const weeks = parseChineseNumber(match[1])
    if (weeks === 4 || weeks === 8 || weeks === 12) {
      slots.planWeeks = weeks
      break
    }
  }

  const equipment = new Set<Equipment>()
  for (const [pattern, item] of EQUIPMENT_KEYWORDS) {
    if (pattern.test(value) || pattern.test(text)) equipment.add(item)
  }
  if (equipment.size > 0) {
    if (equipment.has('none')) {
      slots.equipment = ['none']
    } else {
      slots.equipment = [...equipment]
    }
  }

  const painAreas = new Set<PainArea>()
  const explicitNoPain = /没有?\s*(伤|疼痛|不舒服|不适)|无伤|不疼|不痛|没伤|没疼|没有疼痛/.test(text)
  const painText = text.replace(/不疼|不痛|没疼|没有疼|没有伤|无伤|没有疼痛/g, '')
  const hasPainWord = /疼|痛|酸|不适|不舒服|受伤|拉伤|扭伤/.test(painText)
  if (explicitNoPain) {
    slots.painAreas = []
  } else if (hasPainWord) {
    for (const [pattern, area] of PAIN_KEYWORDS) {
      if (pattern.test(painText)) painAreas.add(area)
    }
  }
  if (painAreas.size > 0) slots.painAreas = [...painAreas]

  const heightMatch = /身高\s*(\d{3})/.exec(text)
  if (heightMatch) slots.heightCm = Number(heightMatch[1])
  const armMatch = /臂长\s*(\d{3})/.exec(text)
  if (armMatch) slots.armSpanCm = Number(armMatch[1])
  const weightMatch = /体重\s*(\d{2,3})/.exec(text)
  if (weightMatch) slots.weightKg = Number(weightMatch[1])

  const nicknameMatch = /(?:我叫|叫我|昵称是?)\s*([一-龥A-Za-z0-9_]{1,12})/.exec(text)
  if (nicknameMatch) slots.nickname = nicknameMatch[1]

  const boulderMatch = /\b(V\d{1,2})\b/i.exec(text)
  if (boulderMatch) slots.boulderGrade = boulderMatch[1].toUpperCase()
  const routeMatch = /\b(5\.\d{1,2}[a-d]?)\b/i.exec(text)
  if (routeMatch) slots.routeGrade = routeMatch[1]

  if (/不\s*campus|不做\s*campus|不跳/i.test(text)) slots.preferences = ['no_campus']
  return slots
}


/**
 * 解析用户对“当前正在追问的槽位”的直接回答。
 * 支持点击选项后的短回答（如「3 天」「无」「肩」「60 分钟」），
 * 避免纯自然语言抽取漏掉省略了上下文的回答。
 */
export function extractSlotAnswer(slot: PlanSlotKey, text: string): unknown {
  const value = text.trim()
  const parsed = extractProfileSlots(value)

  switch (slot) {
    case 'goal':
      return parsed.goal
    case 'level':
      return parsed.level
    case 'daysPerWeek': {
      if (parsed.daysPerWeek !== undefined) return parsed.daysPerWeek
      const bare = /^([一二两三四五六七八九十\d]+)\s*(?:天|次|练)?\s*$/.exec(value)
      if (bare) {
        const days = parseChineseNumber(bare[1])
        if (days && days >= 1 && days <= 7) return Math.round(days)
      }
      return undefined
    }
    case 'sessionMinutes': {
      if (parsed.sessionMinutes !== undefined) return parsed.sessionMinutes
      const bare = /^(\d{2,3})\s*(?:分钟|min)?\s*$/i.exec(value)
      if (bare) {
        const minutes = Number(bare[1])
        if (minutes >= 20 && minutes <= 240) return minutes
      }
      return undefined
    }
    case 'planWeeks': {
      if (parsed.planWeeks !== undefined) return parsed.planWeeks
      const bare = /^(\d+)\s*(?:周|星期)?\s*$/.exec(value)
      if (bare) {
        const weeks = Number(bare[1])
        if (weeks === 4 || weeks === 8 || weeks === 12) return weeks
      }
      return undefined
    }
    case 'equipment':
      return parsed.equipment
    case 'painAreas': {
      if (parsed.painAreas !== undefined) return parsed.painAreas
      if (/^(无|没有|没伤|无伤|不疼|不痛|没有疼痛|都没有)[。.!！]?$/.test(value)) return []
      const areas = new Set<PainArea>()
      for (const [pattern, area] of PAIN_KEYWORDS) {
        if (pattern.test(value)) areas.add(area)
      }
      return areas.size > 0 ? [...areas] : undefined
    }
    default:
      return undefined
  }
}

export const PLAN_REQUIRED_SLOTS = [
  'goal',
  'level',
  'daysPerWeek',
  'sessionMinutes',
  'planWeeks',
  'equipment',
  'painAreas',
] as const

export type PlanSlotKey = (typeof PLAN_REQUIRED_SLOTS)[number]

export interface PlanSlotInput {
  slots: Record<string, unknown> | ProfileSlots
  existing?: Profile
  pendingProfile?: Profile
}

function hasValue(value: unknown): boolean {
  return value !== undefined && value !== null && !(Array.isArray(value) && value.length === 0 && false)
}

export function mergedPlanSlots(input: PlanSlotInput): ProfileSlots {
  const fromExisting: ProfileSlots = input.existing
    ? {
        nickname: input.existing.nickname,
        heightCm: input.existing.heightCm,
        armSpanCm: input.existing.armSpanCm,
        weightKg: input.existing.weightKg,
        goal: input.existing.goal,
        level: input.existing.level,
        boulderGrade: input.existing.boulderGrade,
        routeGrade: input.existing.routeGrade,
        daysPerWeek: input.existing.daysPerWeek,
        sessionMinutes: input.existing.sessionMinutes,
        planWeeks: input.existing.planWeeks as 4 | 8 | 12,
        equipment: input.existing.equipment,
        painAreas: input.existing.painAreas,
        preferences: input.existing.preferences,
      }
    : {}
  const slotValues = input.slots as ProfileSlots
  const merged: ProfileSlots = { ...fromExisting }
  for (const key of Object.keys(slotValues) as Array<keyof ProfileSlots>) {
    const value = slotValues[key]
    if (hasValue(value)) (merged as any)[key] = value
  }
  return merged
}

export function missingPlanSlots(slots: ProfileSlots): PlanSlotKey[] {
  return PLAN_REQUIRED_SLOTS.filter((key) => {
    const value = (slots as any)[key]
    if (key === 'painAreas') return value === undefined
    return value === undefined || value === null || (Array.isArray(value) && value.length === 0)
  })
}

export function nextPlanSlotQuestion(missing: PlanSlotKey[]): {
  question: string
  options: string[]
} {
  const first = missing[0]
  switch (first) {
    case 'goal':
      return { question: '你当前的主要目标是抱石还是路线？', options: ['抱石', '路线'] }
    case 'level':
      return { question: '你的攀岩水平更接近哪一档？', options: ['入门', '进阶', '高级'] }
    case 'daysPerWeek':
      return { question: '你每周能训练几天？', options: ['2 天', '3 天', '4 天'] }
    case 'sessionMinutes':
      return { question: '每次训练大概能安排多久？', options: ['60 分钟', '90 分钟', '120 分钟'] }
    case 'planWeeks':
      return { question: '想先排多长的计划周期？', options: ['4 周', '8 周', '12 周'] }
    case 'equipment':
      return { question: '你有哪些训练条件/器械？', options: ['只有岩馆/抱石墙', '岩馆 + 指力板', '在家自重，无器械'] }
    case 'painAreas':
    default:
      return { question: '有没有需要避开的疼痛或伤病部位？', options: ['无', '肩', '手指/指屈肌'] }
  }
}

export function buildProfileFromSlots(slots: ProfileSlots, now: Date | string = new Date()): Profile {
  const timestamp = new Date(now).toISOString()
  const goal = slots.goal ?? 'boulder'
  const equipment =
    slots.equipment && slots.equipment.length > 0 ? slots.equipment : (['wall', 'boulder'] as Equipment[])
  const painAreas = slots.painAreas ?? []
  return {
    id: newId('u'),
    nickname: slots.nickname?.trim() || '岩友',
    heightCm: slots.heightCm ?? 175,
    armSpanCm: slots.armSpanCm ?? 180,
    weightKg: slots.weightKg,
    goal,
    level: slots.level ?? 'beginner',
    boulderGrade: slots.boulderGrade,
    routeGrade: slots.routeGrade,
    daysPerWeek: slots.daysPerWeek ?? 3,
    sessionMinutes: slots.sessionMinutes ?? 90,
    planWeeks: slots.planWeeks ?? 8,
    equipment,
    injuries: [],
    painAreas,
    preferences: slots.preferences ?? [],
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

export interface CheckinSlots {
  mentionedDate?: 'today' | 'yesterday' | 'dayBefore' | 'other'
  trained?: boolean
  completedSessions?: number
  avgRpe?: number
  painMax?: number
  painLocation?: PainArea
  painNature?: DailyCheckinDraft['painNature']
  sleepHours?: number
  lowSleep?: boolean
  maxGrade?: string
  note?: string
}

export function extractCheckinSlots(text: string): CheckinSlots {
  const slots: CheckinSlots = {}
  if (/前天/.test(text)) slots.mentionedDate = 'dayBefore'
  else if (/昨天|昨日/.test(text)) slots.mentionedDate = 'yesterday'
  else if (/今天|今日|刚才|刚刚|今晚/.test(text)) slots.mentionedDate = 'today'

  if (/休息|没练|没有练|未训练|今天不练/.test(text)) {
    slots.trained = false
    slots.completedSessions = 0
  } else if (/练了|练完|训练了|完成.{0,4}(训练|课)|去了岩馆|完成/.test(text)) {
    slots.trained = true
    slots.completedSessions = 1
  }

  const rpeMatch = /(?:用力|努力|rpe|RPE|强度)(?:程度)?\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*分/.exec(text)
  if (rpeMatch) {
    const value = Number(rpeMatch[1] ?? rpeMatch[2])
    if (value >= 0 && value <= 10) slots.avgRpe = value
  }

  const painMatch = /(?:疼痛|痛|疼)\s*(?:程度|评分|分)?\s*(\d+(?:\.\d+)?)(?:\s*\/\s*10)?|(\d+(?:\.\d+)?)\s*\/\s*10/.exec(text)
  if (painMatch) {
    const value = Number(painMatch[1] ?? painMatch[2])
    if (value >= 0 && value <= 10) slots.painMax = Math.round(value)
  }
  for (const [pattern, area] of PAIN_KEYWORDS) {
    if (pattern.test(text)) {
      slots.painLocation = area
      break
    }
  }
  if (/没疼|不疼|无痛|没有疼痛/.test(text)) {
    slots.painMax = 0
    slots.painLocation = 'none'
  }
  if (/锐痛|刺痛/.test(text)) slots.painNature = ['sharp']
  else if (/钝痛|酸痛/.test(text)) slots.painNature = ['dull']
  if (/麻木/.test(text)) slots.painNature = [...(slots.painNature ?? []), 'numb']
  if (/夜间痛|晚上疼/.test(text)) slots.painNature = [...(slots.painNature ?? []), 'night']

  const sleepMatch = /睡(?:眠)?\s*(?:了)?\s*(\d+(?:\.\d+)?)\s*(?:个)?小时/.exec(text)
  if (sleepMatch) {
    const hours = Number(sleepMatch[1])
    if (hours >= 0 && hours <= 16) {
      slots.sleepHours = hours
      slots.lowSleep = hours < 6
    }
  }
  if (/睡眠不足|没睡好|熬夜/.test(text) && slots.sleepHours == null) {
    slots.lowSleep = true
  }

  const gradeMatch = /\b(V\d{1,2}|5\.\d{1,2}[a-d]?)\b/i.exec(text)
  if (gradeMatch) slots.maxGrade = gradeMatch[1]
  return slots
}

export function checkinQuestions(slots: CheckinSlots): string[] {
  const questions: string[] = []
  if (slots.trained === undefined) questions.push('今天训练了吗？')
  if (slots.trained && slots.avgRpe === undefined) questions.push('今天训练的主观用力程度大概几分（1–10）？')
  if (slots.painLocation && slots.painLocation !== 'none' && slots.painMax === undefined) {
    questions.push('疼痛大概几分（0–10）？')
  }
  if (slots.sleepHours === undefined) questions.push('昨晚大约睡了几个小时？')
  return questions.slice(0, 2)
}

export function buildCheckinDraft(
  slots: CheckinSlots,
  now: Date | string = new Date(),
): DailyCheckinDraft {
  const trained = slots.trained ?? false
  const painMax = slots.painMax ?? 0
  return {
    date: formatDate(now),
    trained,
    completedSessions: trained ? Math.max(1, slots.completedSessions ?? 1) : 0,
    avgRpe: slots.avgRpe,
    painMax,
    painLocation: painMax > 0 ? (slots.painLocation ?? 'none') : 'none',
    painNature: painMax > 0 ? (slots.painNature ?? []) : [],
    sleepHours: slots.sleepHours,
    lowSleep: slots.lowSleep ?? (slots.sleepHours != null ? slots.sleepHours < 6 : false),
    maxGrade: slots.maxGrade,
    note: slots.note ?? '',
    source: 'chat',
  }
}

export function resolveMentionedDate(
  mentioned: CheckinSlots['mentionedDate'],
  now: Date | string = new Date(),
): { date: string; error?: string } {
  if (mentioned === 'yesterday') {
    return { date: addDays(now, -1), error: '只能记录今天的打卡，不能补打昨天。' }
  }
  if (mentioned === 'dayBefore') {
    return { date: addDays(now, -2), error: '只能记录今天的打卡，不能补打前天。' }
  }
  return { date: formatDate(now) }
}
