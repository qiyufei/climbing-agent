import { useState } from 'react'
import Taro from '@tarojs/taro'
import { View, Text, Input, Button, Switch, Textarea } from '@tarojs/components'
import type {
  Equipment,
  Goal,
  Level,
  PainArea,
  Profile,
} from '../../core/domain/schema'
import {
  EQUIPMENT_LABELS,
  GOAL_LABELS,
  LEVEL_LABELS,
  PAIN_AREA_LABELS,
} from '../../core/constants'
import { useAppStore } from '../../store/app'
import { TopNav } from '../../components/TopNav'
import { goTab } from '../../utils/navigation'

const EQUIPMENT_OPTIONS: Equipment[] = [
  'wall',
  'boulder',
  'hangboard',
  'pullup_bar',
  'dumbbell',
  'bands',
  'system_board',
  'outdoor',
  'none',
]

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

const GOALS: Goal[] = ['boulder', 'route']
const LEVELS: Level[] = ['beginner', 'intermediate', 'advanced']
const DAYS = [1, 2, 3, 4, 5, 6]
const MINUTES = [45, 60, 75, 90, 120]
const WEEKS = [4, 8, 12] as const

function toggleValue<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

export default function OnboardingPage() {
  const existing = useAppStore((state) => state.profile)
  const identity = useAppStore((state) => state.identity)
  const params = Taro.getCurrentInstance().router?.params ?? {}
  const isEdit = params.edit === '1' && Boolean(existing)

  const [nickname, setNickname] = useState(existing?.nickname ?? identity?.nickname ?? '')
  const [height, setHeight] = useState(existing ? String(existing.heightCm) : '175')
  const [armSpan, setArmSpan] = useState(existing ? String(existing.armSpanCm) : '180')
  const [weight, setWeight] = useState(existing?.weightKg ? String(existing.weightKg) : '')
  const [goal, setGoal] = useState<Goal>(existing?.goal ?? 'boulder')
  const [level, setLevel] = useState<Level>(existing?.level ?? 'beginner')
  const [boulderGrade, setBoulderGrade] = useState(existing?.boulderGrade ?? '')
  const [routeGrade, setRouteGrade] = useState(existing?.routeGrade ?? '')
  const [daysPerWeek, setDaysPerWeek] = useState(existing?.daysPerWeek ?? 3)
  const [sessionMinutes, setSessionMinutes] = useState(existing?.sessionMinutes ?? 90)
  const [planWeeks, setPlanWeeks] = useState<4 | 8 | 12>(existing?.planWeeks ?? 8)
  const [equipment, setEquipment] = useState<Equipment[]>(
    existing?.equipment?.length ? existing.equipment : ['wall', 'boulder'],
  )
  const [painAreas, setPainAreas] = useState<PainArea[]>(
    (existing?.painAreas ?? []).filter((item) => item !== 'none'),
  )
  const [noCampus, setNoCampus] = useState(
    existing?.preferences?.includes('no_campus') ?? false,
  )
  const [sleepHabit, setSleepHabit] = useState(existing?.sleepHabit ?? '')
  const [activityHabit, setActivityHabit] = useState(existing?.activityHabit ?? '')
  const [consent, setConsent] = useState(isEdit ? true : false)
  const [submitting, setSubmitting] = useState(false)

  const apeIndex =
    Number(armSpan) > 0 && Number(height) > 0
      ? (Number(armSpan) - Number(height)).toFixed(1)
      : '0'

  const toggleEquipment = (item: Equipment) => {
    if (item === 'none') {
      setEquipment(['none'])
      return
    }
    const base = equipment.filter((value) => value !== 'none')
    setEquipment(toggleValue(base, item))
  }

  const togglePain = (item: PainArea) => {
    if (item === 'none') {
      setPainAreas([])
      return
    }
    setPainAreas((current) => toggleValue(current, item))
  }

  const submit = () => {
    if (!nickname.trim()) {
      Taro.showToast({ title: '请填写昵称', icon: 'none' })
      return
    }
    if (!(Number(height) > 0) || !(Number(armSpan) > 0)) {
      Taro.showToast({ title: '请填写有效的身高和臂长', icon: 'none' })
      return
    }
    if (equipment.length === 0) {
      Taro.showToast({ title: '至少选择一种器械（可选无器械）', icon: 'none' })
      return
    }
    if (!consent) {
      Taro.showToast({ title: '请先同意数据使用说明', icon: 'none' })
      return
    }

    const now = new Date().toISOString()
    const profile: Profile = {
      id: existing?.id ?? `u_${Date.now()}`,
      nickname: nickname.trim(),
      heightCm: Number(height),
      armSpanCm: Number(armSpan),
      weightKg: weight.trim() ? Number(weight) : undefined,
      sleepHabit: sleepHabit.trim() || undefined,
      dietNote: existing?.dietNote,
      activityHabit: activityHabit.trim() || undefined,
      fitnessNotes: existing?.fitnessNotes,
      goal,
      level,
      boulderGrade: boulderGrade.trim() || undefined,
      routeGrade: routeGrade.trim() || undefined,
      daysPerWeek,
      sessionMinutes,
      planWeeks,
      equipment,
      injuries: existing?.injuries ?? [],
      painAreas,
      preferences: noCampus ? ['no_campus'] : [],
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }

    setSubmitting(true)
    try {
      const state = useAppStore.getState()
      state.saveSettings({ ...state.settings, disclaimerAccepted: true })
      if (isEdit) {
        state.updateProfile(profile)
        state.requestRegeneration('画像更新，重新生成计划')
        Taro.showToast({ title: '档案已更新，请确认新计划', icon: 'none' })
      } else {
        state.createProfileAndPlan(profile)
        Taro.showToast({ title: '初版计划已生成', icon: 'none' })
      }
      setTimeout(() => {
        goTab('training')
      }, 400)
    } catch (error) {
      Taro.showToast({
        title: error instanceof Error ? error.message.slice(0, 30) : '保存失败',
        icon: 'none',
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <View>
      <TopNav
        title={isEdit ? '编辑档案' : '开始使用'}
        back={isEdit}
        showTabs={false}
        showSettings={false}
      />
      <View className='page'>
      <View className='page-header'>
        <Text className='h1'>{isEdit ? '编辑档案' : '先认识一下你'}</Text>
        <Text className='muted small' style={{ display: 'block', marginTop: '6px' }}>
          所有数据保存在本地。对话和评估时，画像与打卡会发送给你配置的模型服务商。
        </Text>
      </View>

      <View className='card'>
        <Text className='h3'>基本信息</Text>
        <View className='field' style={{ marginTop: '16px' }}>
          <Text className='label'>昵称</Text>
          <Input className='input' value={nickname} onInput={(event: any) => setNickname(event.detail.value)} placeholder='例如 小岩' />
        </View>
        <View className='row'>
          <View className='field flex1' style={{ marginRight: '12px' }}>
            <Text className='label'>身高（cm）</Text>
            <Input className='input' type='digit' value={height} onInput={(event: any) => setHeight(event.detail.value)} />
          </View>
          <View className='field flex1'>
            <Text className='label'>臂长（cm）</Text>
            <Input className='input' type='digit' value={armSpan} onInput={(event: any) => setArmSpan(event.detail.value)} />
          </View>
        </View>
        <View className='row'>
          <View className='field flex1' style={{ marginRight: '12px' }}>
            <Text className='label'>体重（kg，可选）</Text>
            <Input className='input' type='digit' value={weight} onInput={(event: any) => setWeight(event.detail.value)} placeholder='用于指力负荷参考' />
          </View>
          <View className='field flex1'>
            <Text className='label'>臂展差</Text>
            <View className='input' style={{ display: 'flex', alignItems: 'center' }}>
              <Text className='mono'>{Number(apeIndex) >= 0 ? '+' : ''}{apeIndex}</Text>
            </View>
          </View>
        </View>
      </View>

      <View className='card'>
        <Text className='h3'>训练目标</Text>
        <View className='row wrap' style={{ marginTop: '12px' }}>
          {GOALS.map((item) => (
            <View
              key={item}
              className={`chip ${goal === item ? 'active' : ''}`}
              onClick={() => setGoal(item)}
            >
              {GOAL_LABELS[item]}
            </View>
          ))}
        </View>

        <Text className='label' style={{ marginTop: '14px' }}>当前水平</Text>
        <View className='row wrap'>
          {LEVELS.map((item) => (
            <View
              key={item}
              className={`chip ${level === item ? 'active' : ''}`}
              onClick={() => setLevel(item)}
            >
              {LEVEL_LABELS[item]}
            </View>
          ))}
        </View>

        <View className='row'>
          <View className='field flex1' style={{ marginRight: '12px' }}>
            <Text className='label'>抱石难度</Text>
            <Input className='input' value={boulderGrade} onInput={(event: any) => setBoulderGrade(event.detail.value)} placeholder='例如 V4' />
          </View>
          <View className='field flex1'>
            <Text className='label'>路线难度</Text>
            <Input className='input' value={routeGrade} onInput={(event: any) => setRouteGrade(event.detail.value)} placeholder='例如 5.10c' />
          </View>
        </View>
      </View>

      <View className='card'>
        <Text className='h3'>训练安排</Text>
        <Text className='label' style={{ marginTop: '14px' }}>每周训练天数</Text>
        <View className='row wrap'>
          {DAYS.map((item) => (
            <View
              key={item}
              className={`chip ${daysPerWeek === item ? 'active' : ''}`}
              onClick={() => setDaysPerWeek(item)}
            >
              {item} 天
            </View>
          ))}
        </View>

        <Text className='label' style={{ marginTop: '14px' }}>单次时长</Text>
        <View className='row wrap'>
          {MINUTES.map((item) => (
            <View
              key={item}
              className={`chip ${sessionMinutes === item ? 'active' : ''}`}
              onClick={() => setSessionMinutes(item)}
            >
              {item} 分钟
            </View>
          ))}
        </View>

        <Text className='label' style={{ marginTop: '14px' }}>计划周期</Text>
        <View className='row wrap'>
          {WEEKS.map((item) => (
            <View
              key={item}
              className={`chip ${planWeeks === item ? 'active' : ''}`}
              onClick={() => setPlanWeeks(item)}
            >
              {item} 周
            </View>
          ))}
        </View>
      </View>

      <View className='card'>
        <Text className='h3'>器械</Text>
        <Text className='label' style={{ marginTop: '8px' }}>可多选；没有器械选「无器械」</Text>
        <View className='row wrap'>
          {EQUIPMENT_OPTIONS.map((item) => (
            <View
              key={item}
              className={`chip ${equipment.includes(item) ? 'active' : ''}`}
              onClick={() => toggleEquipment(item)}
            >
              {EQUIPMENT_LABELS[item]}
            </View>
          ))}
        </View>

        <Text className='h3' style={{ marginTop: '20px' }}>需要避开的部位</Text>
        <Text className='label' style={{ marginTop: '8px' }}>有疼痛或伤病时勾选；计划会避开相关禁忌动作</Text>
        <View className='row wrap'>
          {PAIN_OPTIONS.map((item) => {
            const active =
              item === 'none' ? painAreas.length === 0 : painAreas.includes(item)
            return (
              <View
                key={item}
                className={`chip ${active ? 'active' : ''}`}
                onClick={() => togglePain(item)}
              >
                {PAIN_AREA_LABELS[item]}
              </View>
            )
          })}
        </View>

        <View className='between' style={{ marginTop: '16px' }}>
          <View className='col flex1' style={{ paddingRight: '14px' }}>
            <Text className='small'>不做 Campus 等爆发性动作</Text>
            <Text className='tiny muted'>会作为偏好过滤动作</Text>
          </View>
          <Switch checked={noCampus} color='#ff5a2a' onChange={(event: any) => setNoCampus(event.detail.value)} />
        </View>
      </View>

      <View className='card'>
        <Text className='h3'>生活习惯（可选）</Text>
        <View className='field' style={{ marginTop: '12px' }}>
          <Text className='label'>作息</Text>
          <Input className='input' value={sleepHabit} onInput={(event: any) => setSleepHabit(event.detail.value)} placeholder='例如 通常 7 小时，周末补觉' />
        </View>
        <View className='field'>
          <Text className='label'>运动习惯</Text>
          <Textarea className='textarea' value={activityHabit} onInput={(event: any) => setActivityHabit(event.detail.value)} placeholder='例如 每周 3 次岩馆，偶尔跑步' />
        </View>
      </View>

      <View className='card'>
        <View className='between'>
          <View className='col flex1' style={{ paddingRight: '14px' }}>
            <Text className='small'>我理解这是训练辅助工具，不是医疗建议</Text>
            <Text className='tiny muted'>
              出现锐痛、麻木、夜间痛或外伤时，我会停止训练并寻求专业评估。数据仅存本地。
            </Text>
          </View>
          <Switch checked={consent} color='#ff5a2a' onChange={(event: any) => setConsent(event.detail.value)} />
        </View>
      </View>

      <Button className='btn btn-primary btn-block' disabled={submitting} onClick={submit}>
        {isEdit ? '保存档案并生成新计划' : '生成我的初版计划'}
      </Button>
      </View>
    </View>
  )
}
