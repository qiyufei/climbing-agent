import { useEffect, useState } from 'react'
import Taro, { useDidShow } from '@tarojs/taro'
import { View, Text, Button, Input, Slider, Textarea } from '@tarojs/components'
import type { PainArea, PainNature } from '../../core/domain/schema'
import {
  ACTION_LABELS,
  GOAL_LABELS,
  PAIN_AREA_LABELS,
  PAIN_NATURE_LABELS,
} from '../../core/constants'
import { startOfWeek, weekRangeLabel } from '../../core/utils/date'
import {
  currentPlanWeek,
  planWeekForDate,
  planWeekStart,
  startedPlanWeeks,
} from '../../core/plan/schedule'
import { useAppStore } from '../../store/app'
import { PageHeader } from '../../components/PageHeader'
import { TopNav } from '../../components/TopNav'
import { EmptyState } from '../../components/EmptyState'
import { DecisionCard } from '../../components/DecisionCard'
import { ProposalCard } from '../../components/ProposalCard'
import { formatDateShort } from '../../utils/format'

const PAIN_OPTIONS: PainArea[] = ['none', 'finger', 'shoulder', 'elbow', 'wrist', 'knee', 'back']
const NATURE_OPTIONS: PainNature[] = ['sharp', 'dull', 'night', 'numb']

function toggleNature(list: PainNature[], value: PainNature): PainNature[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

function Stepper({
  value,
  min,
  max,
  onChange,
}: {
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <View className='row'>
      <Button
        className='btn btn-ghost btn-sm'
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        style={{ marginRight: '14px' }}
      >
        −
      </Button>
      <Text className='h2 mono' style={{ minWidth: '50px', textAlign: 'center' }}>
        {value}
      </Text>
      <Button
        className='btn btn-ghost btn-sm'
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        style={{ marginLeft: '14px' }}
      >
        +
      </Button>
    </View>
  )
}

export default function CheckinPage() {
  const hydrated = useAppStore((state) => state.hydrated)
  const profile = useAppStore((state) => state.profile)
  const planVersion = useAppStore((state) => state.planVersion)
  const checkins = useAppStore((state) => state.checkins)
  const decisions = useAppStore((state) => state.decisions)
  const pendingProposal = useAppStore((state) => state.pendingProposal)
  const refresh = useAppStore((state) => state.refresh)
  const submitCheckin = useAppStore((state) => state.submitCheckin)
  const applyProposal = useAppStore((state) => state.applyProposal)
  const rejectProposal = useAppStore((state) => state.rejectProposal)
  const createProposal = useAppStore((state) => state.createProposal)

  const plan = planVersion?.plan
  const defaultWeekStart = plan
    ? planWeekStart(plan, currentPlanWeek(plan))
    : startOfWeek()
  const weekOptions = plan
    ? startedPlanWeeks(plan)
        .map((item) => item.weekStart)
        .reverse()
    : [defaultWeekStart]
  const [weekStart, setWeekStart] = useState(defaultWeekStart)
  const [plannedSessions, setPlannedSessions] = useState(
    plan?.weeks[0]?.days.length ?? 3,
  )
  const [completedSessions, setCompletedSessions] = useState(0)
  const [avgRpe, setAvgRpe] = useState(7)
  const [painMax, setPainMax] = useState(0)
  const [painLocation, setPainLocation] = useState<PainArea>('none')
  const [painNature, setPainNature] = useState<PainNature[]>([])
  const [sleepHours, setSleepHours] = useState(7)
  const [lowSleepDays, setLowSleepDays] = useState(0)
  const [maxGrade, setMaxGrade] = useState('')
  const [performanceNote, setPerformanceNote] = useState('')
  const [note, setNote] = useState('')
  const [showMore, setShowMore] = useState(false)
  const [busy, setBusy] = useState(false)

  useDidShow(() => {
    refresh()
  })

  const existing = checkins.find((item) => item.weekStart === weekStart)
  const decisionRecord = decisions.find((item) => item.weekStart === weekStart)

  useEffect(() => {
    if (existing) {
      setPlannedSessions(existing.plannedSessions)
      setCompletedSessions(existing.completedSessions)
      setAvgRpe(existing.avgRpe)
      setPainMax(existing.painMax)
      setPainLocation(existing.painLocation)
      setPainNature(existing.painNature)
      setSleepHours(existing.sleepHours)
      setLowSleepDays(existing.lowSleepDays)
      setMaxGrade(existing.maxGrade ?? '')
      setPerformanceNote(existing.performanceNote ?? '')
      setNote(existing.note ?? '')
      return
    }
    const planWeek = plan ? planWeekForDate(plan, weekStart) : undefined
    const planned =
      (planWeek ? plan?.weeks.find((item) => item.index === planWeek)?.days.length : undefined) ??
      plan?.weeks[0]?.days.length ??
      profile?.daysPerWeek ??
      3
    setPlannedSessions(planned)
    setCompletedSessions(0)
    setAvgRpe(7)
    setPainMax(0)
    setPainLocation('none')
    setPainNature([])
    setSleepHours(7)
    setLowSleepDays(0)
    setMaxGrade('')
    setPerformanceNote('')
    setNote('')
  }, [weekStart, existing?.id, planVersion?.version])

  useEffect(() => {
    if (!weekOptions.includes(weekStart)) setWeekStart(defaultWeekStart)
  }, [defaultWeekStart, weekOptions.join('|')])

  const submit = () => {
    if (!profile || !planVersion) {
      Taro.showToast({ title: '请先完成建档和计划', icon: 'none' })
      return
    }
    if (painMax > 0 && painLocation === 'none') {
      Taro.showToast({ title: '请选择疼痛部位', icon: 'none' })
      return
    }
    setBusy(true)
    const result = submitCheckin({
      weekStart,
      plannedSessions,
      completedSessions,
      avgRpe,
      painMax,
      painLocation: painMax > 0 ? painLocation : 'none',
      painNature: painMax > 0 ? painNature : [],
      sleepHours,
      lowSleepDays,
      maxGrade: maxGrade.trim() || undefined,
      performanceNote: performanceNote.trim() || undefined,
      note,
    })
    setBusy(false)
    if (result.error) {
      Taro.showToast({ title: result.error.slice(0, 30), icon: 'none' })
      return
    }
    Taro.showToast({
      title: result.decision ? `已评估：${ACTION_LABELS[result.decision.action]}` : '打卡已保存',
      icon: 'none',
    })
  }

  const confirmApply = () => {
    Taro.showModal({
      title: '应用变更？',
      content: '应用后生成新版本，旧版本保留并可回滚。',
      confirmText: '应用',
      confirmColor: '#ff5a2a',
      success: (res) => {
        if (!res.confirm) return
        const applied = applyProposal()
        if (applied.error) {
          Taro.showToast({ title: applied.error.slice(0, 30), icon: 'none' })
          return
        }
        Taro.showToast({ title: `已生成 v${applied.version?.version}`, icon: 'none' })
      },
    })
  }

  const confirmReject = () => {
    Taro.showModal({
      title: '保持原计划？',
      content: '会记录本次选择，当前计划不变。',
      success: (res) => {
        if (res.confirm) {
          rejectProposal('用户选择保持原计划')
          Taro.showToast({ title: '已保持原计划', icon: 'none' })
        }
      },
    })
  }

  if (!hydrated) {
    return (
      <View>
        <TopNav active='training' />
        <View className='page'>
          <Text className='muted'>正在读取本地数据…</Text>
        </View>
      </View>
    )
  }

  if (!profile || !planVersion) {
    return (
      <View>
        <TopNav active='training' />
        <View className='page'>
          <PageHeader title='打卡' subtitle='先建档并生成计划' />
          <EmptyState
            title='还没有计划'
            desc='完成建档后会生成初版计划，之后每周打卡就能驱动计划调整。'
            actionText='去建档'
            onAction={() => Taro.navigateTo({ url: '/pages/onboarding/index' })}
          />
        </View>
      </View>
    )
  }

  return (
    <View>
      <TopNav active='training' version={planVersion?.version} />
      <View className='page'>
      <PageHeader
        title='本周打卡'
        subtitle={`${GOAL_LABELS[profile.goal]} · ${profile.nickname} · 目标 10 秒填完`}
      />

      <View className='row wrap week-tabs' style={{ marginBottom: '16px' }}>
        {weekOptions.map((option) => (
          <View
            key={option}
            className={`chip ${weekStart === option ? 'active' : ''}`}
            onClick={() => setWeekStart(option)}
          >
            {weekRangeLabel(option)}
            {decisions.some((item) => item.weekStart === option) ? ' · 已评' : ''}
          </View>
        ))}
      </View>

      <View className='card'>
        <View className='between'>
          <View>
            <Text className='h3'>训练完成情况</Text>
            <Text className='tiny muted'>{weekRangeLabel(weekStart)}</Text>
          </View>
          {existing ? <Text className='badge'>已保存，可更新</Text> : null}
        </View>

        <View className='divider' />

        <View className='between' style={{ marginBottom: '18px' }}>
          <View className='col'>
            <Text className='small'>计划训练次数</Text>
            <Text className='tiny muted'>本周原本计划练几次</Text>
          </View>
          <Stepper value={plannedSessions} min={0} max={7} onChange={setPlannedSessions} />
        </View>

        <View className='between' style={{ marginBottom: '18px' }}>
          <View className='col'>
            <Text className='small'>实际完成次数</Text>
            <Text className='tiny muted'>完成几节算几节</Text>
          </View>
          <Stepper value={completedSessions} min={0} max={7} onChange={setCompletedSessions} />
        </View>

        <View style={{ marginBottom: '18px' }}>
          <View className='between'>
            <Text className='small'>平均努力程度</Text>
            <Text className='badge'>{avgRpe}</Text>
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
          <View className='between tiny muted'>
            <Text>1 很轻松</Text>
            <Text>10 极限</Text>
          </View>
        </View>

        <View style={{ marginBottom: '18px' }}>
          <View className='between'>
            <Text className='small'>本周最高疼痛</Text>
            <Text className={`badge ${painMax >= 4 ? 'badge-danger' : ''}`}>{painMax}/10</Text>
          </View>
          <Slider
            min={0}
            max={10}
            step={1}
            value={painMax}
            activeColor={painMax >= 4 ? '#ff5c5c' : '#7ee2a8'}
            backgroundColor='#252d37'
            onChange={(event: any) => setPainMax(Number(event.detail.value))}
          />
        </View>

        {painMax > 0 ? (
          <View>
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
            <Text className='label' style={{ marginTop: '6px' }}>疼痛性质（可多选）</Text>
            <View className='row wrap'>
              {NATURE_OPTIONS.map((item) => (
                <View
                  key={item}
                  className={`chip ${painNature.includes(item) ? 'active' : ''}`}
                  onClick={() => setPainNature((current) => toggleNature(current, item))}
                >
                  {PAIN_NATURE_LABELS[item]}
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </View>

      <View className='card'>
        <View className='between'>
          <Text className='small'>平均睡眠</Text>
          <Text className='badge'>{sleepHours} 小时</Text>
        </View>
        <Slider
          min={3}
          max={12}
          step={0.5}
          value={sleepHours}
          activeColor='#5aa9ff'
          backgroundColor='#252d37'
          onChange={(event: any) => setSleepHours(Number(event.detail.value))}
        />

        <View className='between' style={{ marginTop: '10px' }}>
          <Text className='small'>睡眠不足 6h 的天数</Text>
          <Text className='badge'>{lowSleepDays} 天</Text>
        </View>
        <Slider
          min={0}
          max={7}
          step={1}
          value={lowSleepDays}
          activeColor='#5aa9ff'
          backgroundColor='#252d37'
          onChange={(event: any) => setLowSleepDays(Number(event.detail.value))}
        />

        <Button className='btn btn-ghost btn-sm' style={{ marginTop: '10px' }} onClick={() => setShowMore((value) => !value)}>
          {showMore ? '收起可选项' : '更多（表现 / 备注）'}
        </Button>

        {showMore ? (
          <View style={{ marginTop: '14px' }}>
            <View className='field'>
              <Text className='label'>本周最高完成难度（可选）</Text>
              <Input className='input' value={maxGrade} onInput={(event: any) => setMaxGrade(event.detail.value)} placeholder='例如 V4 / 5.10c' />
            </View>
            <View className='field'>
              <Text className='label'>表现备注（可选）</Text>
              <Input className='input' value={performanceNote} onInput={(event: any) => setPerformanceNote(event.detail.value)} placeholder='例如 关键动作比以前稳' />
            </View>
            <View className='field'>
              <Text className='label'>其他备注</Text>
              <Textarea className='textarea' value={note} onInput={(event: any) => setNote(event.detail.value)} placeholder='例如 周三加班，只练了两次' />
            </View>
          </View>
        ) : null}
      </View>

      <Button className='btn btn-primary btn-block' disabled={busy} onClick={submit}>
        {busy ? '保存中…' : existing ? '更新并评估本周' : '保存并评估本周'}
      </Button>

      {decisionRecord ? (
        <View style={{ marginTop: '20px' }}>
          <Text className='section-title'>本周决策</Text>
          <DecisionCard
            record={decisionRecord}
            onCreateProposal={
              pendingProposal
                ? undefined
                : () => {
                    const result = createProposal(decisionRecord.decision.decision_id)
                    if (result.error) {
                      Taro.showToast({ title: result.error.slice(0, 30), icon: 'none' })
                    } else {
                      Taro.showToast({ title: '已生成变更提案', icon: 'none' })
                    }
                  }
            }
          />
        </View>
      ) : null}

      {pendingProposal ? (
        <View style={{ marginTop: '16px' }}>
          <ProposalCard
            proposal={pendingProposal}
            busy={busy}
            onApply={confirmApply}
            onReject={confirmReject}
            onViewVersion={() => Taro.navigateTo({ url: '/pages/versions/index' })}
          />
        </View>
      ) : null}

      <View style={{ marginTop: '26px' }}>
        <Text className='section-title'>最近打卡</Text>
        {checkins.length === 0 ? (
          <Text className='muted small'>还没有打卡记录。</Text>
        ) : (
          checkins
            .slice(-5)
            .reverse()
            .map((item) => {
              const decision = decisions.find((record) => record.weekStart === item.weekStart)
              return (
                <View
                  key={item.id}
                  className='card-flat'
                  onClick={() => setWeekStart(item.weekStart)}
                >
                  <View className='between'>
                    <Text className='small'>
                      {formatDateShort(item.weekStart)} · 完成 {item.completedSessions}/{item.plannedSessions}
                    </Text>
                    {decision ? (
                      <Text className={`badge ${decision.decision.action === 'escalate' ? 'badge-danger' : ''}`}>
                        {ACTION_LABELS[decision.decision.action]}
                      </Text>
                    ) : (
                      <Text className='badge'>未评估</Text>
                    )}
                  </View>
                  <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>
                    努力程度 {item.avgRpe} · 疼痛 {item.painMax}/10 · 睡眠 {item.sleepHours}h
                  </Text>
                </View>
              )
            })
        )}
      </View>
      </View>
    </View>
  )
}
