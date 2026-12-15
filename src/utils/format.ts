import type {
  DecisionAction,
  DecisionChange,
  Dose,
  PlanVersionMeta,
} from '../core/domain/schema'
import {
  ACTION_LABELS,
  INTENSITY_LABELS,
  PAIN_NATURE_LABELS,
  QUALITY_LABELS,
} from '../core/constants'
import { formatDate, weekdayLabel } from '../core/utils/date'

export function formatDose(dose: Dose, minutes?: number): string {
  if (dose.sets != null && dose.holdSec != null) return `${dose.sets} 组 × ${dose.holdSec} 秒`
  if (dose.sets != null && dose.reps != null) return `${dose.sets} 组 × ${dose.reps} 次`
  if (dose.sets != null) return `${dose.sets} 组`
  if (dose.durationMin != null) return `${dose.durationMin} 分钟`
  if (minutes != null) return `${minutes} 分钟`
  return dose.text || '按计划'
}

/** 剂量 + 时长；时长已经在剂量里时只显示一次 */
export function formatDoseWithMinutes(dose: Dose, minutes: number): string {
  const doseText = formatDose(dose, minutes)
  const minutesText = `${minutes} 分钟`
  return doseText.includes(minutesText) ? doseText : `${doseText} · ${minutesText}`
}

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} 分钟`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m > 0 ? `${h} 小时 ${m} 分钟` : `${h} 小时`
}

export function formatDateShort(iso: string): string {
  return formatDate(iso).slice(5)
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function weekday(dateStr: string): string {
  const date = new Date(`${dateStr}T12:00:00`)
  if (Number.isNaN(date.getTime())) return ''
  const day = date.getDay()
  return weekdayLabel(day === 0 ? 7 : day)
}

export function actionBadgeClass(action: DecisionAction): string {
  if (action === 'hold') return 'badge badge-green'
  if (action === 'deload') return 'badge badge-blue'
  if (action === 'escalate') return 'badge badge-danger'
  return 'badge'
}

export function actionLabel(action: DecisionAction): string {
  return ACTION_LABELS[action] ?? action
}

export function qualityLabel(quality: string): string {
  return QUALITY_LABELS[quality as keyof typeof QUALITY_LABELS] ?? quality
}

export function intensityLabel(intensity: string): string {
  return INTENSITY_LABELS[intensity as keyof typeof INTENSITY_LABELS] ?? intensity
}

export function painNatureLabel(nature: string): string {
  return PAIN_NATURE_LABELS[nature as keyof typeof PAIN_NATURE_LABELS] ?? nature
}

export function formatChange(change: DecisionChange): string {
  if (change.note) return change.note
  switch (change.type) {
    case 'volume':
      return `容量 ${change.from ?? 1} → ${change.to ?? 1}`
    case 'load':
      return `负荷 ${change.from ?? 1} → ${change.to ?? 1}`
    case 'ramp':
      return `逐步恢复到 ${Math.round((change.to ?? 0.8) * 100)}%`
    case 'remove':
      return `移除 ${change.target}`
    case 'frequency':
      return `训练次数 ${change.from ?? '-'} → ${change.to ?? '-'}`
    case 'stimulus':
      return '更换训练刺激'
    default:
      return `${change.target} ${change.from ?? ''} → ${change.to ?? ''}`
  }
}

export function versionLabel(meta: PlanVersionMeta): string {
  const action = meta.action ? ` · ${meta.action}` : ''
  return `v${meta.version}${action}`
}
