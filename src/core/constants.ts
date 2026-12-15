import type {
  Category,
  Capability,
  DecisionAction,
  Equipment,
  Goal,
  Intensity,
  Level,
  PainArea,
  PhaseName,
  Quality,
  Role,
} from './domain/schema'

export const APP_NAME = '岩伴'
export const LIBRARY_VERSION = '2026.12.11'
export const RULE_VERSION = 'v0.3'
export const POLICY_VERSION = 'v0.3'
export const MAX_PLAN_VERSIONS = 12
export const DEFAULT_PLAN_WEEKS = 8

export const DEFAULT_LLM = {
  baseURL: 'https://api.deepseek.com/v1',
  model: 'deepseek-chat',
  apiKey: '',
  proxyUrl: '',
  temperature: 0.3,
}

export const INTENSITY_FACTOR: Record<Intensity, number> = {
  easy: 0.5,
  moderate: 1.0,
  hard: 1.5,
  max: 2.0,
}

export const LEVEL_LABELS: Record<Level, string> = {
  beginner: '入门',
  intermediate: '进阶',
  advanced: '高级',
}

export const GOAL_LABELS: Record<Goal, string> = {
  boulder: '抱石',
  route: '路线',
}

export const CATEGORY_LABELS: Record<Category, string> = {
  warmup: '热身',
  technique: '技术',
  strength: '力量',
  endurance: '耐力',
  mobility: '柔韧',
  recovery: '恢复',
}

export const ROLE_LABELS: Record<Role, string> = {
  warmup: '热身',
  main: '主项',
  accessory: '补强',
  cooldown: '放松',
}

export const INTENSITY_LABELS: Record<Intensity, string> = {
  easy: '轻松',
  moderate: '中等',
  hard: '吃力',
  max: '极限',
}

export const QUALITY_LABELS: Record<Quality, string> = {
  warmup: '热身',
  skill: '技术',
  aerobic_capacity: '有氧耐力',
  max_strength: '最大力量',
  power: '爆发力',
  power_endurance: '力量耐力',
  strength_endurance: '力量耐力',
  core: '核心',
  antagonist: '对抗肌',
  mobility: '活动度',
  recovery: '恢复',
  mental: '心理',
}

export const PHASE_LABELS: Record<PhaseName, string> = {
  base: '基础期',
  strength: '力量期',
  pe: '力量耐力期',
  taper: '减量与测试',
}

export const CAPABILITY_LABELS: Record<Capability, string> = {
  general_warmup: '热身',
  technique: '技术',
  finger_strength: '指力',
  pull_strength: '拉力',
  push_strength: '推力',
  core_strength: '核心',
  lower_body: '下肢',
  endurance: '耐力',
  mobility: '柔韧',
  recovery: '恢复',
  antagonist: '对抗肌',
  mental: '心理',
}

export const EQUIPMENT_LABELS: Record<Equipment, string> = {
  none: '无器械',
  wall: '岩馆/岩壁',
  boulder: '抱石墙',
  hangboard: '指力板',
  pullup_bar: '引体架',
  dumbbell: '哑铃',
  kettlebell: '壶铃',
  rings: '吊环',
  bands: '弹力带',
  system_board: '系统板',
  campus_board: 'Campus 板',
  outdoor: '户外岩场',
}

export const PAIN_AREA_LABELS: Record<PainArea, string> = {
  none: '无',
  finger: '手指/指屈肌',
  shoulder: '肩',
  elbow: '肘',
  wrist: '手腕',
  knee: '膝',
  back: '腰背',
  hip: '髋',
  ankle: '踝',
}

export const PAIN_NATURE_LABELS = {
  sharp: '锐痛',
  dull: '钝痛',
  night: '夜间痛',
  numb: '麻木',
} as const

export const ACTION_LABELS: Record<DecisionAction, string> = {
  hold: '维持原计划',
  adjust: '调整计划',
  deload: '主动减量',
  escalate: '停止并就医',
}

export const ACTION_COLORS: Record<DecisionAction, string> = {
  hold: '#7ee2a8',
  adjust: '#ffb020',
  deload: '#5aa9ff',
  escalate: '#ff5c5c',
}

export const CHANGE_TYPE_LABELS: Record<string, string> = {
  volume: '容量',
  load: '负荷',
  frequency: '频次',
  remove: '移除',
  add: '新增',
  intensity: '强度',
  replace: '替换',
  stimulus: '刺激',
  ramp: '恢复',
  modify: '调整',
}

export const RULE_LABELS: Record<string, string> = {
  safety_red_flag: '红旗症状',
  safety_pain_deload: '疼痛减量',
  adherence_low: '完成度不足',
  sleep_low: '睡眠不足',
  rpe_high: '用力程度偏高',
  progression: '渐进加量',
  post_deload_ramp: '减量后恢复',
  consecutive_increase_limit: '连续增量上限',
  performance_plateau: '表现平台',
  missing_signals: '数据缺失',
  default_hold: '默认维持',
}

export const SAFETY_FLAG_LABELS: Record<string, string> = {
  red_flag: '红旗症状',
  pain_4_6: '疼痛 4–6',
  shoulder_pain: '肩部疼痛',
  finger_pain: '手指疼痛',
  elbow_pain: '肘部疼痛',
  wrist_pain: '手腕疼痛',
  knee_pain: '膝部疼痛',
  back_pain: '腰背疼痛',
  hip_pain: '髋部疼痛',
  ankle_pain: '踝部疼痛',
  low_adherence: '完成度不足',
  low_sleep: '睡眠不足',
  high_rpe: '用力程度偏高',
  low_data_quality: '数据不足',
}

export const VERSION_ACTION_LABELS: Record<string, string> = {
  initial: '初版',
  agent_change: '智能调整',
  rollback: '回滚',
  regenerate: '重新生成',
  manual: '手动调整',
  hold: '维持',
  adjust: '调整',
  deload: '减量',
  escalate: '安全提示',
}
