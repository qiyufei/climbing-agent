import { useEffect, useState } from 'react'
import Taro, { useDidShow } from '@tarojs/taro'
import { View, Text, Button } from '@tarojs/components'
import type { Block, Day } from '../../core/domain/schema'
import type { DecisionRecord } from '../../core/versioning/types'
import {
  EQUIPMENT_LABELS,
  VERSION_ACTION_LABELS,
  GOAL_LABELS,
  LEVEL_LABELS,
  PAIN_AREA_LABELS,
} from '../../core/constants'
import { baselineVolume } from '../../core/plan/volume'
import { currentPlanWeek, planWeekStart } from '../../core/plan/schedule'
import { weekRangeLabel } from '../../core/utils/date'
import { useAppStore } from '../../store/app'
import { TopNav } from '../../components/TopNav'
import { EmptyState } from '../../components/EmptyState'
import { WeekRow } from '../../components/WeekRow'
import { WeekView } from '../../components/WeekView'
import { ProposalCard } from '../../components/ProposalCard'
import { DecisionPanel } from '../../components/DecisionPanel'
import { ExerciseSheet } from '../../components/ExerciseSheet'
import { DailyCheckinPanel } from '../../components/DailyCheckinPanel'
import { goSub, goTab } from '../../utils/navigation'
import { formatDateTime } from '../../utils/format'

function round(value: number): number {
  return Math.round(value * 10) / 10
}

export default function PlanPage() {
  const hydrated = useAppStore((state) => state.hydrated)
  const profile = useAppStore((state) => state.profile)
  const planVersion = useAppStore((state) => state.planVersion)
  const planVersions = useAppStore((state) => state.planVersions)
  const checkins = useAppStore((state) => state.checkins)
  const decisions = useAppStore((state) => state.decisions)
  const pendingProposal = useAppStore((state) => state.pendingProposal)
  const refresh = useAppStore((state) => state.refresh)
  const applyProposal = useAppStore((state) => state.applyProposal)
  const rejectProposal = useAppStore((state) => state.rejectProposal)
  const requestRegeneration = useAppStore((state) => state.requestRegeneration)
  const createProfileAndPlan = useAppStore((state) => state.createProfileAndPlan)

  const [expandedWeeks, setExpandedWeeks] = useState<number[]>([])
  const [view, setView] = useState<'plan' | 'checkin'>('plan')
  const [sheet, setSheet] = useState<{ weekIndex: number; day: Day; block: Block } | null>(null)
  const [busy, setBusy] = useState(false)

  useDidShow(() => {
    refresh()
  })

  const plan = planVersion?.plan
  const currentWeek = plan ? currentPlanWeek(plan) : 1

  useEffect(() => {
    if (!plan) return
    setExpandedWeeks([currentPlanWeek(plan)])
  }, [plan?.version, currentWeek])

  const toggleWeek = (index: number) => {
    setExpandedWeeks((previous) =>
      previous.includes(index)
        ? previous.filter((item) => item !== index)
        : [...previous, index].sort((a, b) => a - b),
    )
  }

  const baseline = plan ? baselineVolume(plan) || 1 : 1
  const latestDecision = [...decisions].sort((a, b) => a.weekStart.localeCompare(b.weekStart)).slice(-1)[0]
  const latestCheckin = [...checkins].sort((a, b) => a.weekStart.localeCompare(b.weekStart)).slice(-1)[0]
  const warnings = (plan?.warnings ?? []).filter((item) => item.severity !== 'info').slice(-3)

  const decisionForWeek = (index: number): DecisionRecord | undefined => {
    return [...decisions]
      .reverse()
      .find((record) => record.decision.target_week === index)
  }

  const checkinForWeek = (index: number) => {
    if (!plan) return undefined
    const weekStart = planWeekStart(plan, index)
    return checkins.find((item) => item.weekStart === weekStart)
  }

  const generateInitial = () => {
    if (!profile) return
    setBusy(true)
    try {
      createProfileAndPlan(profile)
      Taro.showToast({ title: '计划已生成', icon: 'none' })
    } catch (error) {
      Taro.showToast({
        title: error instanceof Error ? error.message.slice(0, 30) : '生成失败',
        icon: 'none',
      })
    } finally {
      setBusy(false)
    }
  }

  const confirmApply = () => {
    Taro.showModal({
      title: '应用变更？',
      content: '应用后会生成新的不可变版本，旧版本仍可回滚。',
      confirmText: '应用',
      confirmColor: '#ff5a2a',
      success: (result) => {
        if (!result.confirm) return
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
      content: '会记录你选择保持原计划，当前版本不变。',
      success: (result) => {
        if (result.confirm) {
          rejectProposal('用户选择保持原计划')
          Taro.showToast({ title: '已保持原计划', icon: 'none' })
        }
      },
    })
  }

  const confirmRegenerate = () => {
    Taro.showModal({
      title: '重新生成计划？',
      content: '会基于当前画像生成一个新计划提案，确认后才生效。',
      confirmText: '生成提案',
      confirmColor: '#ff5a2a',
      success: (result) => {
        if (!result.confirm) return
        const generated = requestRegeneration('用户主动重新生成计划')
        if (generated.error) {
          Taro.showToast({ title: generated.error.slice(0, 30), icon: 'none' })
          return
        }
        Taro.showToast({ title: '已生成新计划提案', icon: 'none' })
      },
    })
  }

  const reviewProposal = () => {
    Taro.pageScrollTo({ selector: '#pending-proposal', duration: 300 })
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

  if (!profile) {
    return (
      <View>
        <TopNav active='training' />
        <View className='page'>
          <View className='hero'>
            <View>
              <Text className='hero-eyebrow'>训练计划 · 自适应回路</Text>
              <Text className='hero-title'>训练计划</Text>
            </View>
          </View>
          <EmptyState
            title='还没有你的训练档案'
            desc='填写昵称、身高、臂长和训练条件，岩伴会生成一份可执行的初版计划。'
            actionText='去对话开始'
            onAction={() => goTab('chat')}
          />
        </View>
      </View>
    )
  }

  if (!plan) {
    return (
      <View>
        <TopNav active='training' />
        <View className='page'>
          <View className='hero'>
            <View>
              <Text className='hero-eyebrow'>训练计划 · 自适应回路</Text>
              <Text className='hero-title'>{profile.nickname} · 还没有计划</Text>
            </View>
          </View>
          <EmptyState
            title='本地没有计划'
            desc='根据你的画像生成一份初版计划。之后每周打卡会驱动维持、调整或减量。'
            actionText={busy ? '生成中…' : '生成初版计划'}
            onAction={generateInitial}
          />
        </View>
      </View>
    )
  }

  const equipment = profile.equipment
    .slice(0, 3)
    .map((item) => EQUIPMENT_LABELS[item])
    .join(' · ')
  const pain = profile.painAreas.filter((item) => item !== 'none')

  return (
    <View>
      <TopNav active='training' version={plan.version} />
      <View className='page'>
        <View className='training-switch'>
          <View
            className={`training-switch-item ${view === 'plan' ? 'active' : ''}`}
            onClick={() => setView('plan')}
          >
            训练计划
          </View>
          <View
            className={`training-switch-item ${view === 'checkin' ? 'active' : ''}`}
            onClick={() => setView('checkin')}
          >
            每日打卡
          </View>
        </View>
        {view === 'checkin' ? (
          <DailyCheckinPanel />
        ) : (
        <View className='plan-layout'>
          <View className='plan-main'>
        <View className='hero'>
          <View className='flex1'>
            <Text className='hero-eyebrow'>训练计划 · 自适应回路</Text>
            <Text className='hero-title'>
              {plan.weeks.length} 周 · {GOAL_LABELS[profile.goal]} · {LEVEL_LABELS[profile.level]}
            </Text>
            <View className='hero-meta'>
              <Text className='chip active'>第 {currentWeek} / {plan.weeks.length} 周</Text>
              <Text className='chip'>每周 {profile.daysPerWeek} 天</Text>
              <Text className='chip'>{profile.sessionMinutes} 分钟/次</Text>
              <Text className='chip'>v{plan.version}</Text>
              <Text className='chip'>动作库 {plan.libraryVersion}</Text>
            </View>
          </View>
          <View className='hero-actions'>
            <Button className='btn btn-ghost btn-sm' onClick={confirmRegenerate}>
              重新生成
            </Button>
            <Button className='btn btn-ghost btn-sm' onClick={() => goSub('/pages/versions/index')}>
              历史版本
            </Button>
            <Button className='btn btn-primary btn-sm' onClick={() => setView('checkin')}>
              今日打卡
            </Button>
          </View>
        </View>

        {pendingProposal ? (
          <View id='pending-proposal'>
            <ProposalCard
              proposal={pendingProposal}
              busy={busy}
              onApply={confirmApply}
              onReject={confirmReject}
              onViewVersion={() => goSub('/pages/versions/index')}
            />
          </View>
        ) : null}

        {warnings.length > 0 ? (
          <View
            className='card-flat'
            style={{ borderColor: 'rgba(255,92,92,.3)', background: 'rgba(255,92,92,.05)' }}
          >
            <Text className='small' style={{ color: '#ff8f8f' }}>
              计划有 {warnings.length} 条警告
            </Text>
            {warnings.map((warning, index) => (
              <Text
                key={`${warning.code}-${index}`}
                className='tiny muted'
                style={{ display: 'block', marginTop: '4px' }}
              >
                · {warning.message}
              </Text>
            ))}
          </View>
        ) : null}

        {latestDecision || pendingProposal ? (
          <View className='mobile-only'>
            <DecisionPanel
              record={latestDecision}
              proposal={pendingProposal}
              onCheckin={() => setView('checkin')}
              onReviewProposal={reviewProposal}
            />
          </View>
        ) : null}

        <View className='section-head'>
          <Text className='section-title'>周期总览</Text>
          <Text className='tiny muted'>共 {plan.weeks.length} 周 · 当前第 {currentWeek} 周</Text>
        </View>

        <View className='week-legend'>
          <View className='legend-item'>
            <View className='legend-swatch green' />
            <Text>完成度</Text>
          </View>
          <Text className='legend-note'>条长 = 完成次数 ÷ 计划次数；未打卡的周显示「待打卡」</Text>
        </View>

        <View className='week-list'>
          {plan.weeks.map((item) => (
            <View key={item.index}>
              <WeekRow
                week={item}
                currentWeek={currentWeek}
                active={expandedWeeks.includes(item.index)}
                dateLabel={weekRangeLabel(planWeekStart(plan, item.index))}
                decision={decisionForWeek(item.index)}
                checkin={checkinForWeek(item.index)}
                onSelect={() => toggleWeek(item.index)}
              />
              {expandedWeeks.includes(item.index) ? (
                <View className='week-detail'>
                  <WeekView
                    week={item}
                    onBlockTap={(day, block) =>
                      setSheet({ weekIndex: item.index, day, block })
                    }
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>
          </View>

          <View className='plan-side'>
            <View className='desktop-only'>
              <DecisionPanel
                record={latestDecision}
                proposal={pendingProposal}
                onCheckin={() => setView('checkin')}
                onReviewProposal={reviewProposal}
              />
            </View>

            <View className='side-card'>
              <View className='side-head'>
                <Text className='side-title'>周视图</Text>
                <Text className='tiny muted'>已打卡 {checkins.length} 周</Text>
              </View>
              <View className='stat-grid'>
                <View className='stat-item'>
                  <Text className='stat-label'>目标</Text>
                  <Text className='stat-value'>{GOAL_LABELS[profile.goal]}</Text>
                </View>
                <View className='stat-item'>
                  <Text className='stat-label'>水平</Text>
                  <Text className='stat-value'>{LEVEL_LABELS[profile.level]}</Text>
                </View>
                <View className='stat-item'>
                  <Text className='stat-label'>器械</Text>
                  <Text className='stat-value' style={{ fontSize: '17px' }}>
                    {equipment || '未填'}
                  </Text>
                </View>
                <View className='stat-item'>
                  <Text className='stat-label'>伤 / 痛</Text>
                  <Text className='stat-value' style={{ fontSize: '17px' }}>
                    {pain.length > 0
                      ? pain.map((item) => PAIN_AREA_LABELS[item]).join(' · ')
                      : '无'}
                  </Text>
                </View>
              </View>
              <View style={{ marginTop: '12px' }}>
                <Text className='tiny muted'>
                  当前容量基线 {round(baseline)} · 最近打卡{' '}
                  {latestCheckin ? latestCheckin.weekStart : '暂无'}
                </Text>
              </View>
            </View>

            <View className='side-card'>
              <View className='side-head'>
                <Text className='side-title'>版本</Text>
                <Text className='tiny muted' onClick={() => goSub('/pages/versions/index')}>
                  全部
                </Text>
              </View>
              {planVersions.length === 0 ? (
                <Text className='muted small'>暂无版本</Text>
              ) : (
                [...planVersions]
                  .slice(-3)
                  .reverse()
                  .map((meta) => (
                    <View
                      key={meta.version}
                      className='version-row'
                      onClick={() => goSub('/pages/versions/index')}
                    >
                      <Text className='version-version'>v{meta.version}</Text>
                      <Text className='version-note'>{meta.note ?? (meta.action ? VERSION_ACTION_LABELS[meta.action] ?? meta.action : '计划版本')}</Text>
                      <Text className='version-date'>{formatDateTime(meta.createdAt).split(' ')[0]}</Text>
                    </View>
                  ))
              )}
            </View>
          </View>
        </View>
        )}
      </View>

      {sheet ? (
        <ExerciseSheet
          exerciseId={sheet.block.exerciseId}
          block={sheet.block}
          week={sheet.weekIndex}
          dayOfWeek={sheet.day.dayOfWeek}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </View>
  )
}
