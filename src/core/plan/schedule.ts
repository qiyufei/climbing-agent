import type { Plan } from '../domain/schema'
import { addDays, diffDays, startOfWeek } from '../utils/date'

/**
 * 计划第 1 周的周一。
 * 旧数据没有 startDate 时，回退到生成时间所在周的周一，保证仍可读取。
 */
export function planStartDate(plan: Plan): string {
  return plan.startDate ?? startOfWeek(plan.generatedAt)
}

/** 第 index 周（1-based）的周一 */
export function planWeekStart(plan: Plan, index: number): string {
  return addDays(planStartDate(plan), (Math.max(1, index) - 1) * 7)
}

/** 某个 weekStart 对应计划的第几周；不在计划范围内时返回 undefined */
export function planWeekForDate(plan: Plan, weekStart: string): number | undefined {
  const diff = diffDays(weekStart, planStartDate(plan))
  if (diff < 0) return undefined
  const index = Math.floor(diff / 7) + 1
  return index >= 1 && index <= plan.weeks.length ? index : undefined
}

/** 今天所处的计划周：计划开始前算第 1 周，结束后停在最后一周 */
export function currentPlanWeek(plan: Plan, now: Date | string = new Date()): number {
  const diff = diffDays(startOfWeek(now), planStartDate(plan))
  const index = Math.floor(diff / 7) + 1
  return Math.min(plan.weeks.length, Math.max(1, index))
}

/** 计划中已经开始的周（用于打卡页周选择） */
export function startedPlanWeeks(
  plan: Plan,
  now: Date | string = new Date(),
): { index: number; weekStart: string }[] {
  const current = currentPlanWeek(plan, now)
  return plan.weeks
    .filter((week) => week.index <= current)
    .map((week) => ({ index: week.index, weekStart: planWeekStart(plan, week.index) }))
}
