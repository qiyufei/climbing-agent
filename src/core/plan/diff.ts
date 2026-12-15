import type { Block, Day, DiffChange, Plan, PlanDiff, Week } from '../domain/schema'
import { PlanDiffSchema } from '../domain/schema'
import { INTENSITY_LABELS } from '../constants'
import { weekdayLabel } from '../utils/date'

function round(value: number): number {
  return Math.round(value * 10) / 10
}

function dayMap(week: Week): Map<number, Day> {
  return new Map(week.days.map((day) => [day.dayOfWeek, day]))
}

function blockMap(day: Day): Map<string, Block[]> {
  const map = new Map<string, Block[]>()
  for (const block of day.blocks) {
    const list = map.get(block.exerciseId) ?? []
    list.push(block)
    map.set(block.exerciseId, list)
  }
  return map
}

interface FieldChange {
  label: string
  before: string
  after: string
}

/** 只比较真正展示给用户的字段，避免出现「3×30s → 3×30s」这种空变化 */
function blockFieldChanges(before: Block, after: Block): FieldChange[] {
  const fields: FieldChange[] = []
  const add = (label: string, from: string | number, to: string | number, unit = '') => {
    if (String(from) === String(to)) return
    // 同一字段只保留一次，避免 durationMin 与 minutes 重复展示
    if (fields.some((item) => item.label === label)) return
    fields.push({ label, before: `${from}${unit}`, after: `${to}${unit}` })
  }

  add('组数', before.dose.sets ?? '-', after.dose.sets ?? '-', ' 组')
  add('次数', before.dose.reps ?? '-', after.dose.reps ?? '-', ' 次')
  add('保持', before.dose.holdSec ?? '-', after.dose.holdSec ?? '-', ' 秒')
  add('休息', before.dose.restSec ?? '-', after.dose.restSec ?? '-', ' 秒')
  add('时长', before.dose.durationMin ?? '-', after.dose.durationMin ?? '-', ' 分钟')
  add('时长', before.minutes, after.minutes, ' 分钟')
  if (before.dose.text !== after.dose.text) {
    fields.push({
      label: '剂量说明',
      before: before.dose.text ?? '-',
      after: after.dose.text ?? '-',
    })
  }
  if (before.intensity !== after.intensity) {
    fields.push({
      label: '强度',
      before: INTENSITY_LABELS[before.intensity] ?? before.intensity,
      after: INTENSITY_LABELS[after.intensity] ?? after.intensity,
    })
  }
  if (before.exerciseName !== after.exerciseName) {
    fields.push({
      label: '动作名',
      before: before.exerciseName,
      after: after.exerciseName,
    })
  }
  return fields
}

function describeFields(fields: FieldChange[]): string {
  return fields.map((item) => `${item.label} ${item.before} → ${item.after}`).join('，')
}

function describeBefore(fields: FieldChange[]): string {
  return fields.map((item) => `${item.label} ${item.before}`).join('，')
}

function diffBlockLists(
  week: Week,
  day: Day,
  oldBlocks: Block[],
  newBlocks: Block[],
  changes: DiffChange[],
): void {
  const oldMap = blockMap({ ...day, blocks: oldBlocks })
  const newMap = blockMap({ ...day, blocks: newBlocks })
  const ids = new Set([...oldMap.keys(), ...newMap.keys()])

  for (const id of ids) {
    const oldList = oldMap.get(id) ?? []
    const newList = newMap.get(id) ?? []
    const count = Math.max(oldList.length, newList.length)
    for (let index = 0; index < count; index++) {
      const before = oldList[index]
      const after = newList[index]
      if (before && !after) {
        changes.push({
          scope: 'block',
          type: 'remove',
          week: week.index,
          dayOfWeek: day.dayOfWeek,
          exerciseId: id,
          text: `第 ${week.index} 周 ${weekdayLabel(day.dayOfWeek)} 移除 ${before.exerciseName}`,
        })
      } else if (!before && after) {
        changes.push({
          scope: 'block',
          type: 'add',
          week: week.index,
          dayOfWeek: day.dayOfWeek,
          exerciseId: id,
          text: `第 ${week.index} 周 ${weekdayLabel(day.dayOfWeek)} 新增 ${after.exerciseName}`,
        })
      } else if (before && after) {
        const fields = blockFieldChanges(before, after)
        if (fields.length > 0) {
          changes.push({
            scope: 'block',
            type: 'modify',
            week: week.index,
            dayOfWeek: day.dayOfWeek,
            exerciseId: id,
            field: 'dose',
            before: describeBefore(fields),
            after: describeFields(fields),
            text: `第 ${week.index} 周 ${weekdayLabel(day.dayOfWeek)} ${
              after.exerciseName
            }：${describeFields(fields)}`,
          })
        }
      }
    }
  }
}

export function diffPlans(from: Plan, to: Plan): PlanDiff {
  const changes: DiffChange[] = []
  const fromWeeks = new Map(from.weeks.map((week) => [week.index, week]))
  const toWeeks = new Map(to.weeks.map((week) => [week.index, week]))
  const weekIndexes = new Set([...fromWeeks.keys(), ...toWeeks.keys()])

  for (const weekIndex of [...weekIndexes].sort((a, b) => a - b)) {
    const oldWeek = fromWeeks.get(weekIndex)
    const newWeek = toWeeks.get(weekIndex)

    if (!oldWeek && newWeek) {
      changes.push({
        scope: 'week',
        type: 'add',
        week: weekIndex,
        text: `新增第 ${weekIndex} 周`,
      })
      continue
    }
    if (oldWeek && !newWeek) {
      changes.push({
        scope: 'week',
        type: 'remove',
        week: weekIndex,
        text: `移除第 ${weekIndex} 周`,
      })
      continue
    }
    if (!oldWeek || !newWeek) continue

    if (round(oldWeek.targetVolume) !== round(newWeek.targetVolume)) {
      changes.push({
        scope: 'week',
        type: 'volume',
        week: weekIndex,
        before: String(round(oldWeek.targetVolume)),
        after: String(round(newWeek.targetVolume)),
        text: `第 ${weekIndex} 周训练容量 ${round(oldWeek.targetVolume)} → ${round(newWeek.targetVolume)}`,
      })
    }

    if (oldWeek.isDeload !== newWeek.isDeload) {
      changes.push({
        scope: 'week',
        type: 'modify',
        week: weekIndex,
        field: 'isDeload',
        before: String(oldWeek.isDeload),
        after: String(newWeek.isDeload),
        text: `第 ${weekIndex} 周${newWeek.isDeload ? '改为减量周' : '取消减量'}`,
      })
    }

    if (oldWeek.days.length !== newWeek.days.length) {
      changes.push({
        scope: 'week',
        type: 'frequency',
        week: weekIndex,
        before: String(oldWeek.days.length),
        after: String(newWeek.days.length),
        text: `第 ${weekIndex} 周训练次数 ${oldWeek.days.length} → ${newWeek.days.length}`,
      })
    }

    const oldDays = dayMap(oldWeek)
    const newDays = dayMap(newWeek)
    for (const dayOfWeek of new Set([...oldDays.keys(), ...newDays.keys()])) {
      const oldDay = oldDays.get(dayOfWeek)
      const newDay = newDays.get(dayOfWeek)
      if (!oldDay && newDay) {
        changes.push({
          scope: 'day',
          type: 'add',
          week: weekIndex,
          dayOfWeek,
          text: `第 ${weekIndex} 周 ${weekdayLabel(dayOfWeek)} 新增训练`,
        })
      } else if (oldDay && !newDay) {
        changes.push({
          scope: 'day',
          type: 'remove',
          week: weekIndex,
          dayOfWeek,
          text: `第 ${weekIndex} 周 ${weekdayLabel(dayOfWeek)} 取消训练`,
        })
      } else if (oldDay && newDay) {
        if (oldDay.templateId !== newDay.templateId) {
          changes.push({
            scope: 'day',
            type: 'modify',
            week: weekIndex,
            dayOfWeek,
            field: 'templateId',
            before: oldDay.title,
            after: newDay.title,
            text: `第 ${weekIndex} 周 ${weekdayLabel(dayOfWeek)} 课型：${oldDay.title} → ${newDay.title}`,
          })
        }
        diffBlockLists(newWeek, newDay, oldDay.blocks, newDay.blocks, changes)
      }
    }
  }

  const summary = changes.slice(0, 10).map((change) => change.text)
  if (summary.length === 0) summary.push('计划未发生变化')

  return PlanDiffSchema.parse({
    fromVersion: from.version,
    toVersion: to.version,
    changes,
    summary,
  })
}
