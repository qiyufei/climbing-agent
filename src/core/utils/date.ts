import dayjs from 'dayjs'
import isoWeek from 'dayjs/plugin/isoWeek'

dayjs.extend(isoWeek)

export type DateInput = string | number | Date

export function toDayjs(input: DateInput = new Date()) {
  return dayjs(input)
}

export function formatDate(input: DateInput = new Date()): string {
  return dayjs(input).format('YYYY-MM-DD')
}

export function todayStr(): string {
  return formatDate(new Date())
}

/** 周一作为一周起点 */
export function startOfWeek(input: DateInput = new Date()): string {
  return dayjs(input).startOf('isoWeek').format('YYYY-MM-DD')
}

export function endOfWeek(input: DateInput = new Date()): string {
  return dayjs(input).endOf('isoWeek').format('YYYY-MM-DD')
}

export function addDays(input: DateInput, days: number): string {
  return dayjs(input).add(days, 'day').format('YYYY-MM-DD')
}

export function diffDays(a: DateInput, b: DateInput): number {
  return dayjs(a).startOf('day').diff(dayjs(b).startOf('day'), 'day')
}

export function weekdayNumber(input: DateInput = new Date()): number {
  // dayjs: 0=Sunday ... 6=Saturday -> 1=Monday ... 7=Sunday
  const d = dayjs(input).day()
  return d === 0 ? 7 : d
}

const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

export function weekdayLabel(dayOfWeek: number): string {
  return WEEKDAY_LABELS[((dayOfWeek - 1) % 7 + 7) % 7]
}

export function weekLabel(weekStart: string): string {
  return dayjs(weekStart).format('M月D日')
}

export function weekRangeLabel(weekStart: string): string {
  return `${dayjs(weekStart).format('M.D')} - ${dayjs(weekStart).endOf('isoWeek').format('M.D')}`
}

export function weekStartForIndex(baseWeekStart: string, index: number): string {
  return addDays(baseWeekStart, (index - 1) * 7)
}

export function isBeforeToday(input: DateInput): boolean {
  return dayjs(input).isBefore(dayjs(), 'day')
}
