import type { Block, Day, Plan, Week } from '../domain/schema'
import { INTENSITY_FACTOR } from '../constants'

/**
 * 相对容量：主项/补强按「分钟 × 强度系数」累计；热身/放松不计；
 * 同一训练日内同 family 只计一次（与参考文档口径一致）。
 */
export function computeBlockVolume(block: Block): number {
  if (block.role === 'warmup' || block.role === 'cooldown') return 0
  return block.minutes * INTENSITY_FACTOR[block.intensity]
}

export function computeDayVolume(day: Day): number {
  const seenFamilies = new Set<string>()
  let volume = 0
  for (const block of day.blocks) {
    const family = block.family ?? block.exerciseId.split('.').slice(0, 2).join('.')
    if (seenFamilies.has(family)) continue
    seenFamilies.add(family)
    volume += computeBlockVolume(block)
  }
  return Math.round(volume * 10) / 10
}

export function computeWeekVolume(week: Pick<Week, 'days'>): number {
  return Math.round(week.days.reduce((sum, day) => sum + computeDayVolume(day), 0) * 10) / 10
}

export function baselineVolume(plan: Pick<Plan, 'weeks'>): number {
  const values = plan.weeks.filter((week) => !week.isDeload).map((week) => week.targetVolume)
  return values.length > 0 ? Math.max(...values) : plan.weeks[0]?.targetVolume ?? 0
}

export function volumeRatio(volume: number, baseline: number): number {
  if (baseline <= 0) return 1
  return Math.round((volume / baseline) * 1000) / 1000
}
