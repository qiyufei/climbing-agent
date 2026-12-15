import { View, Text } from '@tarojs/components'
import type { DecisionRecord } from '../core/versioning/types'
import type { Checkin, Week } from '../core/domain/schema'
import {
  ACTION_COLORS,
  ACTION_LABELS,
  PHASE_LABELS,
  QUALITY_LABELS,
} from '../core/constants'

interface WeekRowProps {
  week: Week
  currentWeek: number
  active: boolean
  dateLabel?: string
  decision?: DecisionRecord
  checkin?: Checkin
  onSelect: () => void
}

export function WeekRow({
  week,
  currentWeek,
  active,
  dateLabel,
  decision,
  checkin,
  onSelect,
}: WeekRowProps) {
  const planned = checkin?.plannedSessions ?? week.days.length
  const completed = checkin?.completedSessions ?? 0
  const hasCheckin = Boolean(checkin)
  const pct =
    hasCheckin && planned > 0
      ? Math.max(0, Math.min(100, Math.round((completed / planned) * 100)))
      : 0
  const progressColor = !hasCheckin
    ? '#6f7a87'
    : pct >= 80
      ? '#7ee2a8'
      : pct >= 50
        ? '#ffd166'
        : '#ff5c5c'

  const action = decision?.decision.action
  const statusLabel = action
    ? ACTION_LABELS[action]
    : week.isDeload
      ? '减量'
      : week.index === currentWeek
        ? '当前'
        : '计划'
  const statusColor = action ? ACTION_COLORS[action] : week.isDeload ? '#5aa9ff' : '#8d96a3'

  return (
    <View
      className={`week-row ${active ? 'active' : ''} ${week.isDeload ? 'deload' : ''} ${
        week.index === currentWeek ? 'current' : ''
      }`}
      onClick={onSelect}
    >
      <View className='week-index'>
        <Text className='week-index-label'>W{String(week.index).padStart(2, '0')}</Text>
      </View>

      <View className='week-main'>
        <View className='week-title-line'>
          <Text className='week-phase'>{PHASE_LABELS[week.phase]}</Text>
          {week.index === currentWeek ? <Text className='week-current-dot' /> : null}
          <Text className='week-focus'>
            {week.focus.map((focus) => QUALITY_LABELS[focus]).join(' · ')}
          </Text>
        </View>
        <View className='week-sub-line'>
          <Text className='week-sub'>{dateLabel ? `${dateLabel} · ` : ''}{planned} 练</Text>
          {week.isDeload ? <Text className='week-sub week-deload-text'>主动减量</Text> : null}
        </View>
      </View>

      <View className='week-status' style={{ color: statusColor, borderColor: statusColor }}>
        {statusLabel}
      </View>

      <View className='week-progress'>
        <View className='week-bar'>
          <View
            className='week-bar-fill'
            style={{ width: `${pct}%`, backgroundColor: progressColor }}
          />
        </View>
        <Text
          className='week-num'
          style={{ color: hasCheckin ? '#c7ced8' : '#6f7a87' }}
        >
          {hasCheckin ? `${completed}/${planned}` : '待打卡'}
        </Text>
      </View>

      <Text className='week-chevron'>{active ? '⌄' : '›'}</Text>
    </View>
  )
}
