import { useEffect, useState } from 'react'
import { View, Text } from '@tarojs/components'
import type { Block, Day, Week } from '../core/domain/schema'
import { ROLE_LABELS } from '../core/constants'
import { weekdayLabel } from '../core/utils/date'
import { formatDoseWithMinutes, formatMinutes } from '../utils/format'

interface WeekViewProps {
  week: Week
  onBlockTap?: (day: Day, block: Block) => void
}

export function WeekView({ week, onBlockTap }: WeekViewProps) {
  const [openDays, setOpenDays] = useState<number[]>(
    week.days[0] ? [week.days[0].dayOfWeek] : [],
  )

  useEffect(() => {
    setOpenDays(week.days[0] ? [week.days[0].dayOfWeek] : [])
  }, [week.index])

  const toggleDay = (dayOfWeek: number) => {
    setOpenDays((previous) =>
      previous.includes(dayOfWeek)
        ? previous.filter((item) => item !== dayOfWeek)
        : [...previous, dayOfWeek].sort((a, b) => a - b),
    )
  }

  return (
    <View>
      {week.days.map((day) => {
        const open = openDays.includes(day.dayOfWeek)
        const mainCount = day.blocks.filter((block) => block.role === 'main').length
        return (
          <View key={day.dayOfWeek} className='day-card'>
            <View
              className='day-head'
              onClick={() => toggleDay(day.dayOfWeek)}
            >
              <View className='day-title-line'>
                <Text className='day-weekday'>{weekdayLabel(day.dayOfWeek)}</Text>
                <Text className='day-title'>{day.title}</Text>
                <Text className='tag tag-accent'>{mainCount} 主项</Text>
              </View>
              <View className='row'>
                <Text className='day-meta'>{formatMinutes(day.totalMinutes)}</Text>
                <Text className='day-chevron'>{open ? '⌃' : '⌄'}</Text>
              </View>
            </View>

            {open ? (
              <View className='day-blocks'>
                {day.blocks.map((block, index) => (
                  <View
                    key={`${block.exerciseId}-${index}`}
                    className='block-row'
                    onClick={() => onBlockTap?.(day, block)}
                  >
                    <View className={`role-bar role-${block.role}`} />
                    <View className='block-main'>
                      <Text className={`role-tag tag-${block.role}`}>
                        {ROLE_LABELS[block.role]}
                      </Text>
                      <Text className='block-name'>{block.exerciseName}</Text>
                      <Text className='block-dose'>
                        {formatDoseWithMinutes(block.dose, block.minutes)}
                      </Text>
                    </View>
                    <Text className='block-minutes'>{block.minutes}′</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        )
      })}
    </View>
  )
}
