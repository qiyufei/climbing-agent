import {
  DailyCheckinSchema,
  type Checkin,
  type DailyCheckin,
  type DailyCheckinDraft,
  type Plan,
} from '../core/domain/schema'
import {
  aggregateDailyToWeekly,
  dateIssue,
  weekStartOfDate,
} from '../core/checkin/daily'
import { planWeekForDate, planWeekStart } from '../core/plan/schedule'
import { newId } from '../core/utils/ids'
import { formatDate } from '../core/utils/date'
import type { Repositories } from './repositories'

export interface SaveDailyCheckinOptions {
  now?: Date | string
  allowEdit?: boolean
  source?: 'manual' | 'chat'
}

export interface SaveDailyCheckinResult {
  ok: boolean
  created?: boolean
  duplicate?: boolean
  checkin?: DailyCheckin
  error?: string
}

export function saveDailyCheckin(
  repos: Repositories,
  input: DailyCheckinDraft,
  options: SaveDailyCheckinOptions = {},
): SaveDailyCheckinResult {
  const now = options.now ?? new Date()
  const issue = dateIssue(input.date, now)
  if (issue) return { ok: false, error: issue }

  if (input.painMax > 0 && input.painLocation === 'none') {
    return { ok: false, error: '疼痛大于 0 时请选择疼痛部位。' }
  }

  const existing = repos.dailyCheckins.getByDate(input.date)
  if (existing && !options.allowEdit) {
    return {
      ok: true,
      created: false,
      duplicate: true,
      checkin: existing,
    }
  }

  const trained = input.trained
  const normalized = {
    ...input,
    trained,
    completedSessions: trained ? Math.max(1, input.completedSessions || 1) : 0,
    painLocation: input.painMax > 0 ? input.painLocation : ('none' as const),
    painNature: input.painMax > 0 ? input.painNature : [],
    lowSleep: input.sleepHours != null ? input.sleepHours < 6 : input.lowSleep,
    source: options.source ?? input.source ?? 'manual',
  }

  const checkin = DailyCheckinSchema.parse({
    ...normalized,
    id: existing?.id ?? newId('dci'),
    submittedAt: new Date(now).toISOString(),
  })
  repos.dailyCheckins.upsert(checkin)
  return { ok: true, created: !existing, checkin }
}

export function deleteTodayCheckinForTest(repos: Repositories): void {
  repos.dailyCheckins.clear()
}

/**
 * 合并旧版周打卡与新版每日打卡聚合结果。
 * 没有每日记录的周继续使用旧版周打卡；有每日记录的周以每日聚合为准。
 */
export function effectiveWeeklyCheckins(repos: Repositories, plan?: Plan): Checkin[] {
  const legacy = repos.checkins.list()
  const daily = repos.dailyCheckins.list()
  if (daily.length === 0) return legacy

  const dailyByWeek = new Map<string, DailyCheckin[]>()
  for (const item of daily) {
    const weekStart = weekStartOfDate(item.date)
    const list = dailyByWeek.get(weekStart) ?? []
    list.push(item)
    dailyByWeek.set(weekStart, list)
  }

  const result = new Map<string, Checkin>()
  for (const checkin of legacy) result.set(checkin.weekStart, checkin)

  for (const [weekStart, items] of dailyByWeek) {
    let planned = items.length
    if (plan) {
      const planWeek = planWeekForDate(plan, weekStart)
      const week = planWeek ? plan.weeks.find((item) => item.index === planWeek) : undefined
      if (week) planned = week.days.length
    } else {
      const legacyCheckin = result.get(weekStart)
      if (legacyCheckin) planned = legacyCheckin.plannedSessions
    }
    const aggregate = aggregateDailyToWeekly(items, weekStart, planned)
    if (aggregate) result.set(weekStart, aggregate)
  }

  return [...result.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart))
}

export function currentPlanWeekStart(plan: Plan | undefined, now = new Date()): string {
  if (!plan) return formatDate(now)
  const week = plan.weeks.find((item) => item.index === 1)
  return week ? planWeekStart(plan, 1) : formatDate(now)
}
