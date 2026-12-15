import { useState } from 'react'
import Taro from '@tarojs/taro'
import { View, Text, Button, Input, ScrollView } from '@tarojs/components'
import type { Block } from '../core/domain/schema'
import { getExerciseById } from '../core/library/exercises'
import {
  CATEGORY_LABELS,
  EQUIPMENT_LABELS,
  INTENSITY_LABELS,
  PAIN_AREA_LABELS,
  QUALITY_LABELS,
  ROLE_LABELS,
} from '../core/constants'
import { useAppStore } from '../store/app'
import { formatDoseWithMinutes } from '../utils/format'

interface ExerciseSheetProps {
  exerciseId: string
  block: Block
  week: number
  dayOfWeek: number
  onClose: () => void
}

export function ExerciseSheet({
  exerciseId,
  block,
  week,
  dayOfWeek,
  onClose,
}: ExerciseSheetProps) {
  const exercise = getExerciseById(exerciseId)
  const [sets, setSets] = useState(block.dose.sets != null ? String(block.dose.sets) : '')
  const [holdSec, setHoldSec] = useState(
    block.dose.holdSec != null ? String(block.dose.holdSec) : '',
  )
  const [minutes, setMinutes] = useState(String(block.minutes))
  const [saving, setSaving] = useState(false)
  const hasSets = block.dose.sets != null || block.dose.reps != null || block.dose.holdSec != null
  const hasHold = block.dose.holdSec != null

  const keyword =
    exercise?.searchKeyword ?? `${exercise?.name ?? block.exerciseName} 攀岩 教学`
  const searchUrl = `https://search.bilibili.com/all?keyword=${encodeURIComponent(keyword)}`

  const openVideo = async () => {
    if (Taro.getEnv() === Taro.ENV_TYPE.WEB && typeof window !== 'undefined') {
      window.open(searchUrl, '_blank')
      return
    }
    await Taro.setClipboardData({ data: searchUrl })
    Taro.showToast({ title: '搜索链接已复制', icon: 'none' })
  }

  const submitAdjust = () => {
    if (!exercise) return
    const nextSets = sets.trim() ? Number(sets) : undefined
    const nextHold = holdSec.trim() ? Number(holdSec) : undefined
    const nextMinutes = minutes.trim() ? Number(minutes) : undefined
    if (
      nextSets === block.dose.sets &&
      nextHold === block.dose.holdSec &&
      nextMinutes === block.minutes
    ) {
      Taro.showToast({ title: '没有改动', icon: 'none' })
      return
    }
    setSaving(true)
    const result = useAppStore.getState().manualAdjust({
      week,
      dayOfWeek,
      exerciseId,
      sets: nextSets,
      holdSec: nextHold,
      minutes: nextMinutes,
      reason: '手动微调训练剂量',
    })
    setSaving(false)
    if (result.error) {
      Taro.showToast({ title: result.error.slice(0, 24), icon: 'none' })
      return
    }
    Taro.showToast({ title: '已生成调整提案', icon: 'none' })
    onClose()
  }

  return (
    <View className='overlay' onClick={onClose}>
      <ScrollView
        scrollY
        className='sheet'
        style={{ maxHeight: '88vh' }}
        onClick={(event: any) => event.stopPropagation()}
      >
        <View className='sheet-handle' />
        <View className='between sheet-head'>
          <View className='col flex1'>
            <Text className='h1' style={{ fontSize: '38px' }}>
              {exercise?.name ?? block.exerciseName}
            </Text>
            <Text className='muted small'>
              {exercise ? CATEGORY_LABELS[exercise.category] : '动作库中未找到'}
            </Text>
          </View>
          <View className='row'>
            <Button className='btn btn-ghost btn-sm' onClick={openVideo} style={{ marginRight: '10px' }}>
              教学视频
            </Button>
            <Button className='btn btn-ghost btn-sm' onClick={onClose}>
              关闭
            </Button>
          </View>
        </View>

        <View className='card'>
          <View className='between'>
            <Text className='badge tag-accent'>{ROLE_LABELS[block.role]}</Text>
            {QUALITY_LABELS[block.quality] !== ROLE_LABELS[block.role] ? (
              <Text className='badge'>{QUALITY_LABELS[block.quality]}</Text>
            ) : null}
          </View>
          <View style={{ marginTop: '12px' }}>
            <Text className='label'>当前安排</Text>
            <Text>
              {formatDoseWithMinutes(block.dose, block.minutes)} ·{' '}
              {INTENSITY_LABELS[block.intensity]}
            </Text>
          </View>
          {exercise ? (
            <>
              <View style={{ marginTop: '12px' }}>
                <Text className='label'>器械</Text>
                <Text className='small'>
                  {exercise.equipment.map((item) => EQUIPMENT_LABELS[item] ?? item).join('、')}
                </Text>
              </View>
              {exercise.cues.length > 0 ? (
                <View style={{ marginTop: '12px' }}>
                  <Text className='label'>要领</Text>
                  {exercise.cues.map((cue) => (
                    <Text key={cue} className='small' style={{ display: 'block' }}>
                      · {cue}
                    </Text>
                  ))}
                </View>
              ) : null}
              {exercise.regression ? (
                <View style={{ marginTop: '12px' }}>
                  <Text className='label'>退阶</Text>
                  <Text className='small'>{exercise.regression}</Text>
                </View>
              ) : null}
              {exercise.avoidIf.length > 0 ? (
                <View style={{ marginTop: '12px' }}>
                  <Text className='label'>疼痛时避开</Text>
                  <View className='row wrap'>
                    {exercise.avoidIf.map((item) => (
                      <Text key={item} className='tag'>
                        {PAIN_AREA_LABELS[item]}
                      </Text>
                    ))}
                  </View>
                </View>
              ) : null}
            </>
          ) : null}
        </View>

        <View className='card'>
          <Text className='h3'>手动微调本周剂量</Text>
          <Text className='small muted' style={{ display: 'block', marginTop: '6px' }}>
            调整会先生成提案，确认后才生成新版本。
          </Text>
          <View className='row' style={{ marginTop: '16px' }}>
            {hasSets ? (
              <View className='field flex1' style={{ marginRight: '12px' }}>
                <Text className='label'>组数</Text>
                <Input
                  className='input'
                  type='number'
                  value={sets}
                  onInput={(event: any) => setSets(event.detail.value)}
                  placeholder='例如 3'
                />
              </View>
            ) : null}
            {hasHold ? (
              <View className='field flex1' style={{ marginRight: '12px' }}>
                <Text className='label'>保持秒数</Text>
                <Input
                  className='input'
                  type='number'
                  value={holdSec}
                  onInput={(event: any) => setHoldSec(event.detail.value)}
                  placeholder='例如 10'
                />
              </View>
            ) : null}
            <View className='field flex1'>
              <Text className='label'>时长（分）</Text>
              <Input
                className='input'
                type='number'
                value={minutes}
                onInput={(event: any) => setMinutes(event.detail.value)}
                placeholder='例如 15'
              />
            </View>
          </View>
          <Button
            className='btn btn-primary btn-sm'
            disabled={saving}
            onClick={submitAdjust}
            style={{ marginTop: '8px' }}
          >
            生成调整提案
          </Button>
        </View>

        <View style={{ height: '30px' }} />
      </ScrollView>
    </View>
  )
}
