import type { Exercise, Family, PainArea } from '../domain/schema'
import { EXERCISES } from './exercises'

const FAMILY_NAMES: Record<string, string> = {
  'warmup.general': '通用热身',
  'warmup.bodyweight': '自重热身',
  'warmup.mobility': '灵活性热身',
  'warmup.finger': '指力热身',
  'warmup.climb': '攀爬热身',
  'technique.footwork': '脚法',
  'technique.balance': '平衡与身体位置',
  'technique.movement': '移动',
  'technique.strategy': '策略与读线',
  'technique.mental': '心理与呼吸',
  'strength.finger.max': '最大指力',
  'strength.finger.endurance': '指力耐力',
  'strength.finger.pull': '指力提拉',
  'strength.finger.safe': '安全指力替代',
  'strength.finger.pinch': '捏力',
  'strength.finger.open': '开放式抓握',
  'strength.pull.vertical': '垂直拉力',
  'strength.pull.horizontal': '水平拉力',
  'strength.pull.scap': '肩胛控制',
  'strength.push.horizontal': '水平推力',
  'strength.push.vertical': '垂直推力',
  'strength.push.rotation': '肩旋转',
  'strength.core.anti_extension': '抗伸展核心',
  'strength.core.lever': '核心杠杆',
  'strength.core.anti_rotation': '抗旋转',
  'strength.core.hanging': '悬垂核心',
  'strength.lower.squat': '下肢蹲',
  'strength.lower.hinge': '髋铰链',
  'strength.lower.calf': '小腿',
  'strength.lower.hook': '勾脚力量',
  'endurance.arc': '有氧耐力 ARC',
  'endurance.pe': '力量耐力',
  'mobility.hip': '髋活动度',
  'mobility.shoulder': '肩/胸椎活动度',
  'mobility.ankle': '踝活动度',
  'mobility.wrist': '手腕活动度',
  'recovery.general': '恢复',
  'recovery.mental': '心理恢复',
}

function buildFamilies(exercises: Exercise[]): Family[] {
  const map = new Map<string, Exercise[]>()
  for (const exercise of exercises) {
    const list = map.get(exercise.family) ?? []
    list.push(exercise)
    map.set(exercise.family, list)
  }
  return [...map.entries()].map(([id, list]) => ({
    id,
    name: FAMILY_NAMES[id] ?? id,
    category: list[0].category,
    exerciseIds: list.map((item) => item.id),
    substitutionGroup: id.split('.').slice(0, 2).join('.'),
  }))
}

export const FAMILIES: Family[] = buildFamilies(EXERCISES)
export const FAMILY_BY_ID = new Map(FAMILIES.map((family) => [family.id, family]))

/**
 * 每个疼痛部位的退路动作。
 * lint 会校验：动作存在、且没有把该疼痛部位标进 avoidIf。
 */
export const PAIN_SUBSTITUTIONS: Record<Exclude<PainArea, 'none'>, string[]> = {
  finger: [
    'strength.core.dead_bug',
    'strength.core.plank',
    'technique.footwork.silent_feet',
  ],
  shoulder: [
    'strength.push.external_rotation',
    'strength.core.dead_bug',
    'strength.core.plank',
    'technique.footwork.silent_feet',
  ],
  elbow: [
    'strength.push.push_up',
    'strength.core.dead_bug',
    'strength.core.plank',
    'technique.footwork.silent_feet',
  ],
  wrist: [
    'strength.core.dead_bug',
    'strength.core.side_plank',
    'strength.core.plank',
    'technique.footwork.silent_feet',
  ],
  knee: [
    'strength.core.dead_bug',
    'strength.core.plank',
    'technique.footwork.silent_feet',
    'mobility.hip.hip_ankle_flow',
  ],
  back: [
    'strength.core.dead_bug',
    'strength.core.plank',
    'strength.core.side_plank',
    'mobility.hip.hip_ankle_flow',
  ],
  hip: [
    'strength.core.dead_bug',
    'technique.footwork.silent_feet',
    'mobility.shoulder.shoulder_thoracic_flow',
    'strength.core.plank',
  ],
  ankle: [
    'strength.core.dead_bug',
    'strength.core.side_plank',
    'technique.footwork.silent_feet',
    'mobility.hip.hip_ankle_flow',
  ],
}

export function getSubstitutionsForPain(painArea: PainArea): string[] {
  if (painArea === 'none') return []
  return PAIN_SUBSTITUTIONS[painArea] ?? []
}
