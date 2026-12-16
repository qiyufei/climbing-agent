import { useEffect, useState } from 'react'
import Taro from '@tarojs/taro'
import { View, Text, Button, Slider, Input, Textarea } from '@tarojs/components'
import type { DailyCheckin, DailyCheckinDraft, PainArea, PainNature } from '../core/domain/schema'
import {
  ACTION_LABELS,
  PAIN_AREA_LABELS,
  PAIN_NATURE_LABELS,
} from '../core/constants'
import { addDays, formatDate, startOfWeek, weekRangeLabel, weekdayLabel } from '../core/utils/date'
import { useAppStore } from '../store/app'
import { DecisionCard } from './DecisionCard'

const PAIN_OPTIONS: PainArea[] = [
  'none',
  'finger',
  'shoulder',
  'elbow',
  'wrist',
  'knee',
  'back',
  'hip',
  'ankle',
]
const NATURE_OPTIONS: PainNature[] = ['sharp', 'dull', 'night', 'numb']

function toggleNature(list: PainNature[], value: PainNature): PainNature[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

function daySummary(item: DailyCheckin): string {
  const parts: string[] = []
  parts.push(item.trained ? `训练 ${item.completedSessions} 次` : '休息')
  if (item.avgRpe != null && item.trained) parts.push(`用力 ${item.avgRpe}`)
  if (item.painMax > 0) {
    parts.push(`疼痛 ${item.painMax}/10${item.painLocation !== 'none' ? `（${PAIN_AREA_LABELS[item.painLocation]}）` : ''}`)
  } else {
    parts.push('无痛')
  }
  if (item.sleepHours != null) parts.push(`睡眠 ${item.sleepHours}h`)
  return parts.join(' · ')
}

export function DailyCheckinPanel() {
  const dailyCheckins = useAppStore((state) => state.dailyCheckins)
  const checkins = useAppStore((state) => state.checkins)
  const decisions = useAppStore((state) => state.decisions)
  const submitDailyCheckin = useAppStore((state) => state.submitDailyCheckin)

  const today = formatDate()
  const weekStart = startOfWeek()
  const todayCheckin = dailyCheckins.find((item) => item.date === today)
  const [selectedDate, setSelectedDate] = useState(today)
  const [editing, setEditing] = useState(false)

  const [trained, setTrained] = useState(false)
  const [avgRpe, setAvgRpe] = useState(7)
  const [painMax, setPainMax] = useState(0)
  const [painLocation, setPainLocation] = useState<PainArea>('none')
  const [painNature, setPainNature] = useState<PainNature[]>([])
  const [sleepHours, setSleepHours] = useState(7)
  const [sleepTouched, setSleepTouched] = useState(false)
  const [maxGrade, setMaxGrade] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (todayCheckin && !editing) return
    if (todayCheckin) {
      setTrained(todayCheckin.trained)
      setAvgRpe(todayCheckin.avgRpe ?? 7)
      setPainMax(todayCheckin.painMax)
      setPainLocation(todayCheckin.painLocation)
      setPainNature(todayCheckin.painNature)
      setSleepHours(todayCheckin.sleepHours ?? 7)
      setSleepTouched(todayCheckin.sleepHours != null)
      setMaxGrade(todayCheckin.maxGrade ?? '')
      setNote(todayCheckin.note ?? '')
      return
    }
    setTrained(false)
    setAvgRpe(7)
    setPainMax(0)
    setPainLocation('none')
    setPainNature([])
    setSleepHours(7)
    setSleepTouched(false)
    setMaxGrade('')
    setNote('')
  }, [todayCheckin?.id, todayCheckin?.submittedAt, editing])

  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
  const selectedCheckin = dailyCheckins.find((item) => item.date === selectedDate)
  const weekly = checkins.find((item) => item.weekStart === weekStart)
  const weeklyDecision = decisions.find((item) => item.weekStart === weekStart)
  const recent = [...dailyCheckins].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7)

  const selectDate = (date: string) => {
    if (date > today) {
      Taro.showToast({ title: '不能预填未来日期', icon: 'none' })
      return
    }
    setSelectedDate(date)
    if (date < today) {
      const item = dailyCheckins.find((entry) => entry.date === date)
      if (!item) Taro.showToast({ title: '只能记录今天，不能补打过去日期', icon: 'none' })
    }
  }

  const submit = () => {
    if (painMax > 0 && painLocation === 'none') {
      Taro.showToast({ title: '请选择疼痛部位', icon: 'none' })
      return
    }
    setBusy(true)
    const draft: DailyCheckinDraft = {
      date: today,
      trained,
      completedSessions: trained ? 1 : 0,
      avgRpe: trained ? avgRpe : undefined,
      painMax,
      painLocation: painMax > 0 ? painLocation : 'none',
      painNature: painMax > 0 ? painNature : [],
      sleepHours: sleepTouched ? sleepHours : undefined,
      lowSleep: sleepTouched ? sleepHours < 6 : false,
      maxGrade: maxGrade.trim() || undefined,
      note,
      source: 'manual',
    }
    const result = submitDailyCheckin(draft, { allowEdit: editing })
    setBusy(false)
    if (result.error) {
      Taro.showToast({ title: result.error.slice(0, 30), icon: 'none' })
      return
    }
    if (result.duplicate) {
      Taro.showToast({ title: '今日已打卡，每天只能打一次卡', icon: 'none' })
      return
    }
    setEditing(false)
    setSelectedDate(today)
    if (result.decision) {
      Taro.showToast({ title: `已保存，评估：${ACTION_LABELS[result.decision.action]}`, icon: 'none' })
    } else {
      Taro.showToast({ title: '今日打卡已保存', icon: 'none' })
    }
  }

  const showForm = selectedDate === today && (!todayCheckin || editing)

  return (
    <View className='daily-panel'>
      <View className='card'>
        <View className='between'>
          <View>
            <Text className='h3'>每日打卡</Text>
            <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>
              {weekRangeLabel(weekStart)} · 每天只能记录一次，只能记录今天
            </Text>
          </View>
          <Text className='badge'>{todayCheckin ? '今日已打卡' : '今日未打卡'}</Text>
        </View>
        <View className='day-strip'>
          {weekDays.map((date) => {
            const item = dailyCheckins.find((entry) => entry.date === date)
            const isFuture = date > today
            const isToday = date === today
            return (
              <View
                key={date}
                className={`day-cell ${selectedDate === date ? 'active' : ''} ${isToday ? 'today' : ''} ${
                  isFuture ? 'disabled' : ''
                }`}
                onClick={() => selectDate(date)}
              >
                <Text className='day-cell-week'>{weekdayLabel(new Date(`${date}T12:00:00`).getDay() || 7)}</Text>
                <Text className='day-cell-date'>{date.slice(8)}</Text>
                <View className={`day-cell-dot ${item ? 'checked' : ''}`} />
              </View>
            )
          })}
        </View>
        {selectedDate < today ? (
          <View className='card-flat' style={{ marginTop: '12px' }}>
            <Text className='small muted'>
              {selectedCheckin
                ? `已打卡（只读）：${daySummary(selectedCheckin)}`
                : '这一天没有打卡记录；按严格日期规则，过去日期不能补打。'}
            </Text>
          </View>
        ) : null}
        {selectedDate > today ? (
          <View className='card-flat' style={{ marginTop: '12px' }}>
            <Text className='small muted'>未来日期不能打卡。</Text>
          </View>
        ) : null}
        {selectedDate === today && todayCheckin && !editing ? (
          <View style={{ marginTop: '14px' }}>
            <View className='card-flat'>
              <Text className='small' style={{ color: '#7ee2a8', fontWeight: 700 }}>
                今日已打卡
              </Text>
              <Text className='small' style={{ display: 'block', marginTop: '6px' }}>
                {daySummary(todayCheckin)}
              </Text>
              {todayCheckin.note ? (
                <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>
                  备注：{todayCheckin.note}
                </Text>
              ) : null}
            </View>
            <Button
              className='btn btn-ghost btn-sm'
              style={{ marginTop: '10px' }}
              onClick={() => setEditing(true)}
            >
              修改今日打卡
            </Button>
          </View>
        ) : null}
        {todayCheckin && editing && selectedDate === today ? (
          <Text className='tiny muted' style={{ display: 'block', marginTop: '10px' }}>
            正在修改今日记录；保存后仍是一条今日打卡，不会新增第二条。
          </Text>
        ) : null}
      </View>

      {showForm ? (
        <View className='card'>
          <Text className='h3'>记录今天（{today}）</Text>
          <View className='field' style={{ marginTop: '14px' }}>
            <Text className='label'>今天训练了吗？</Text>
            <View className='row wrap'>
              <View
                className={`chip ${trained ? 'active' : ''}`}
                onClick={() => setTrained(true)}
              >
                训练了
              </View>
              <View
                className={`chip ${!trained ? 'active' : ''}`}
                onClick={() => setTrained(false)}
              >
                休息 / 没练
              </View>
            </View>
          </View>
          {trained ? (
            <View className='field'>
              <View className='between'>
                <Text className='label'>主观用力程度</Text>
                <Text className='tiny muted'>{avgRpe}</Text>
              </View>
              <Slider
                min={1}
                max={10}
                step={0.5}
                value={avgRpe}
                activeColor='#ff5a2a'
                backgroundColor='#252d37'
                onChange={(event: any) => setAvgRpe(Number(event.detail.value))}
              />
            </View>
          ) : null}
          <View className='field'>
            <View className='between'>
              <Text className='label'>今日最高疼痛</Text>
              <Text className='tiny muted'>{painMax}/10</Text>
            </View>
            <Slider
              min={0}
              max={10}
              step={1}
              value={painMax}
              activeColor='#7ee2a8'
              backgroundColor='#252d37'
              onChange={(event: any) => setPainMax(Number(event.detail.value))}
            />
          </View>
          {painMax > 0 ? (
            <>
              <View className='field'>
                <Text className='label'>疼痛部位</Text>
                <View className='row wrap'>
                  {PAIN_OPTIONS.filter((item) => item !== 'none').map((item) => (
                    <View
                      key={item}
                      className={`chip ${painLocation === item ? 'active' : ''}`}
                      onClick={() => setPainLocation(item)}
                    >
                      {PAIN_AREA_LABELS[item]}
                    </View>
                  ))}
                </View>
              </View>
              <View className='field'>
                <Text className='label'>疼痛性质（可多选）</Text>
                <View className='row wrap'>
                  {NATURE_OPTIONS.map((item) => (
                    <View
                      key={item}
                      className={`chip ${painNature.includes(item) ? 'active' : ''}`}
                      onClick={() => setPainNature(toggleNature(painNature, item))}
                    >
                      {PAIN_NATURE_LABELS[item]}
                    </View>
                  ))}
                </View>
              </View>
            </>
          ) : null}
          <View className='field'>
            <View className='between'>
              <Text className='label'>昨晚睡眠</Text>
              <Text className='tiny muted'>{sleepTouched ? `${sleepHours} 小时` : '未填写'}</Text>
            </View>
            <Slider
              min={3}
              max={12}
              step={0.5}
              value={sleepHours}
              activeColor='#5aa9ff'
              backgroundColor='#252d37'
              onChange={(event: any) => {
                setSleepTouched(true)
                setSleepHours(Number(event.detail.value))
              }}
            />
            {sleepTouched && sleepHours < 6 ? (
              <Text className='tiny' style={{ color: '#ffd166' }}>
                睡眠不足 6 小时
              </Text>
            ) : null}
          </View>
          <View className='field'>
            <Text className='label'>今天完成的最高难度（可选）</Text>
            <Input
              className='input'
              value={maxGrade}
              onInput={(event: any) => setMaxGrade(event.detail.value)}
              placeholder='例如 V2 / 5.10a'
            />
          </View>
          <View className='field'>
            <Text className='label'>备注（可选）</Text>
            <Textarea
              className='textarea'
              value={note}
              onInput={(event: any) => setNote(event.detail.value)}
              placeholder='例如 今天练了脚法，肩膀有点紧'
            />
          </View>
          <Button className='btn btn-primary btn-block' disabled={busy} onClick={submit}>
            {editing ? '保存修改' : '保存今日打卡'}
          </Button>
        </View>
      ) : null}

      <View className='card'>
        <View className='between'>
          <Text className='h3'>本周汇总</Text>
          <Text className='tiny muted'>{weekRangeLabel(weekStart)}</Text>
        </View>
        {weekly ? (
          <View style={{ marginTop: '10px' }}>
            <Text className='small'>
              完成 {weekly.completedSessions}/{weekly.plannedSessions} 次 · 平均用力 {weekly.avgRpe || '—'} · 最高疼痛{' '}
              {weekly.painMax}/10 · 睡眠 {weekly.sleepHours || '—'}h
            </Text>
            <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>
              低睡眠天数 {weekly.lowSleepDays} 天；周汇总由每日打卡自动聚合。
            </Text>
          </View>
        ) : (
          <Text className='muted small' style={{ display: 'block', marginTop: '8px' }}>
            本周还没有每日打卡，完成今天打卡后会自动汇总。
          </Text>
        )}
        {weeklyDecision ? (
          <View style={{ marginTop: '12px' }}>
            <DecisionCard record={weeklyDecision} compact />
          </View>
        ) : null}
      </View>

      {recent.length > 0 ? (
        <View className='card'>
          <Text className='h3'>最近每日打卡</Text>
          <View style={{ marginTop: '8px' }}>
            {recent.map((item) => (
              <View key={item.id} className='between' style={{ padding: '8px 0', borderBottom: '1px solid #252d37' }}>
                <View className='col flex1'>
                  <Text className='small'>{item.date}</Text>
                  <Text className='tiny muted'>{daySummary(item)}</Text>
                </View>
                <Text className='tag'>{item.source === 'chat' ? '对话' : '手动'}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  )
}
