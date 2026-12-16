import {
  CheckinSchema,
  type Checkin,
  type DailyCheckin,
  type DailyCheckinDraft,
} from '../domain/schema'
import { formatDate, startOfWeek } from '../utils/date'

export function dateIssue(date: string, now: Date | string = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '日期格式不正确，应为 YYYY-MM-DD。'
  const today = formatDate(now)
  if (date > today) return '不能预填未来日期的打卡。'
  if (date < today) return '只能记录今天的打卡，不能补打过去日期。'
  return null
}

export function computeDailyDataQuality(input: DailyCheckinDraft): number {
  let score = 0.55
  if (input.trained) score += 0.1
  if (input.avgRpe != null) score += 0.1
  if (input.painMax >= 0) score += 0.1
  if (input.sleepHours != null) score += 0.1
  if (input.note?.trim()) score += 0.05
  return Math.round(Math.min(1, score) * 100) / 100
}

function mean(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, item) => sum + item, 0) / values.length
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function weekStartOfDate(date: string): string {
  return startOfWeek(`${date}T12:00:00`)
}

/** 将一周的每日打卡聚合为现有决策内核使用的周 Checkin */
export function aggregateDailyToWeekly(
  daily: DailyCheckin[],
  weekStart: string,
  plannedSessions: number,
): Checkin | undefined {
  const sorted = [...daily]
    .filter((item) => weekStartOfDate(item.date) === weekStart)
    .sort((a, b) => a.date.localeCompare(b.date))
  if (sorted.length === 0) return undefined

  const trained = sorted.filter((item) => item.trained)
  const rpeValues = trained
    .map((item) => item.avgRpe)
    .filter((value): value is number => value != null)
  const sleepValues = sorted
    .map((item) => item.sleepHours)
    .filter((value): value is number => value != null)
  const latestNonNonePain = [...sorted]
    .reverse()
    .find((item) => item.painLocation !== 'none')
  const latestWithGrade = [...sorted].reverse().find((item) => item.maxGrade)
  const latestWithNote = [...sorted].reverse().find((item) => item.performanceNote)
  const lastSubmitted = [...sorted].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt)).slice(-1)[0]
  const lowSleepDays = sorted.filter((item) => item.lowSleep).length
  const completedSessions = Math.min(
    Math.max(plannedSessions, 1),
    trained.reduce((sum, item) => sum + Math.max(1, item.completedSessions), 0),
  )

  return CheckinSchema.parse({
    id: `ci_daily_${weekStart}`,
    weekStart,
    plannedSessions: Math.max(0, plannedSessions),
    completedSessions,
    avgRpe: round2(mean(rpeValues)),
    painMax: sorted.reduce((max, item) => Math.max(max, item.painMax), 0),
    painLocation: latestNonNonePain?.painLocation ?? 'none',
    painNature: [...new Set(sorted.flatMap((item) => item.painNature))],
    sleepHours: round2(mean(sleepValues)),
    lowSleepDays,
    maxGrade: latestWithGrade?.maxGrade,
    performanceNote: latestWithNote?.performanceNote,
    note: sorted
      .map((item) => item.note?.trim())
      .filter(Boolean)
      .join('；'),
    dataQuality: round2(mean(sorted.map(computeDailyDataQuality))),
    submittedAt: lastSubmitted.submittedAt,
  })
}
