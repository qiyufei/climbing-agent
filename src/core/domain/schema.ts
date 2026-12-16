import { z } from 'zod'

/* ------------------------------------------------------------------ */
/* 基础枚举                                                            */
/* ------------------------------------------------------------------ */

export const GoalSchema = z.enum(['boulder', 'route'])
export type Goal = z.infer<typeof GoalSchema>

export const LevelSchema = z.enum(['beginner', 'intermediate', 'advanced'])
export type Level = z.infer<typeof LevelSchema>

export const CategorySchema = z.enum([
  'warmup',
  'technique',
  'strength',
  'endurance',
  'mobility',
  'recovery',
])
export type Category = z.infer<typeof CategorySchema>

export const RoleSchema = z.enum(['warmup', 'main', 'accessory', 'cooldown'])
export type Role = z.infer<typeof RoleSchema>

export const IntensitySchema = z.enum(['easy', 'moderate', 'hard', 'max'])
export type Intensity = z.infer<typeof IntensitySchema>

export const QualitySchema = z.enum([
  'warmup',
  'skill',
  'aerobic_capacity',
  'max_strength',
  'power',
  'power_endurance',
  'strength_endurance',
  'core',
  'antagonist',
  'mobility',
  'recovery',
  'mental',
])
export type Quality = z.infer<typeof QualitySchema>

export const EquipmentSchema = z.enum([
  'none',
  'wall',
  'boulder',
  'hangboard',
  'pullup_bar',
  'dumbbell',
  'kettlebell',
  'rings',
  'bands',
  'system_board',
  'campus_board',
  'outdoor',
])
export type Equipment = z.infer<typeof EquipmentSchema>

export const PainAreaSchema = z.enum([
  'none',
  'finger',
  'shoulder',
  'elbow',
  'wrist',
  'knee',
  'back',
  'hip',
  'ankle',
])
export type PainArea = z.infer<typeof PainAreaSchema>

export const PainNatureSchema = z.enum(['sharp', 'dull', 'night', 'numb'])
export type PainNature = z.infer<typeof PainNatureSchema>

export const CapabilitySchema = z.enum([
  'general_warmup',
  'technique',
  'finger_strength',
  'pull_strength',
  'push_strength',
  'core_strength',
  'lower_body',
  'endurance',
  'mobility',
  'recovery',
  'antagonist',
  'mental',
])
export type Capability = z.infer<typeof CapabilitySchema>

export const PhaseNameSchema = z.enum(['base', 'strength', 'pe', 'taper'])
export type PhaseName = z.infer<typeof PhaseNameSchema>

export const DecisionActionSchema = z.enum(['hold', 'adjust', 'deload', 'escalate'])
export type DecisionAction = z.infer<typeof DecisionActionSchema>

/* ------------------------------------------------------------------ */
/* 动作库                                                              */
/* ------------------------------------------------------------------ */

export const DoseSchema = z.object({
  sets: z.number().int().positive().optional(),
  reps: z.number().int().positive().optional(),
  holdSec: z.number().positive().optional(),
  durationMin: z.number().positive().optional(),
  restSec: z.number().nonnegative().optional(),
  text: z.string().optional(),
})
export type Dose = z.infer<typeof DoseSchema>

export const DoseBoundsSchema = z.object({
  sets: z.tuple([z.number().int(), z.number().int()]).optional(),
  reps: z.tuple([z.number().int(), z.number().int()]).optional(),
  holdSec: z.tuple([z.number(), z.number()]).optional(),
  minutes: z.tuple([z.number(), z.number()]).optional(),
})
export type DoseBounds = z.infer<typeof DoseBoundsSchema>

export const MediaSchema = z.object({
  url: z.string(),
  credit: z.string().optional(),
  t: z.number().optional(),
  license: z.string().optional(),
})
export type Media = z.infer<typeof MediaSchema>

export const ExerciseSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** 常见叫法/别名，仅用于搜索匹配，不直接展示 */
  aliases: z.array(z.string()).default([]),
  category: CategorySchema,
  family: z.string(),
  capability: CapabilitySchema,
  pattern: z.string(),
  role: RoleSchema,
  quality: QualitySchema,
  intensity: IntensitySchema,
  equipment: z.array(EquipmentSchema),
  level: z.number().int().min(1).max(3),
  dose: DoseSchema,
  doseBounds: DoseBoundsSchema.optional(),
  cues: z.array(z.string()).default([]),
  progression: z.string().optional(),
  regression: z.string().optional(),
  contraindications: z.array(z.string()).default([]),
  avoidIf: z.array(PainAreaSchema).default([]),
  source: z.string().default('公开训练资料整理'),
  evidenceLevel: z.enum(['common_practice', 'published_program', 'expert_reviewed']).default('common_practice'),
  media: z.array(MediaSchema).default([]),
  searchKeyword: z.string().optional(),
})
export type Exercise = z.infer<typeof ExerciseSchema>

export const FamilySchema = z.object({
  id: z.string(),
  name: z.string(),
  category: CategorySchema,
  exerciseIds: z.array(z.string()),
  substitutionGroup: z.string().optional(),
})
export type Family = z.infer<typeof FamilySchema>

/* ------------------------------------------------------------------ */
/* 用户画像 / 记忆                                                     */
/* ------------------------------------------------------------------ */

export const ProfileSchema = z.object({
  id: z.string(),
  nickname: z.string().min(1),
  heightCm: z.number().positive(),
  armSpanCm: z.number().positive(),
  weightKg: z.number().positive().optional(),
  sleepHabit: z.string().optional(),
  dietNote: z.string().optional(),
  activityHabit: z.string().optional(),
  fitnessNotes: z.string().optional(),
  goal: GoalSchema.default('boulder'),
  level: LevelSchema.default('beginner'),
  boulderGrade: z.string().optional(),
  routeGrade: z.string().optional(),
  daysPerWeek: z.number().int().min(1).max(7).default(3),
  sessionMinutes: z.number().int().min(30).max(180).default(90),
  planWeeks: z.union([z.literal(4), z.literal(8), z.literal(12)]).default(8),
  equipment: z.array(EquipmentSchema).default(['wall', 'boulder']),
  injuries: z.array(z.string()).default([]),
  painAreas: z.array(PainAreaSchema).default([]),
  preferences: z.array(z.string()).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type Profile = z.infer<typeof ProfileSchema>

export const MemorySchema = z.object({
  athlete: z.object({
    strengths: z.array(z.string()).default([]),
    weaknesses: z.array(z.string()).default([]),
    responsePatterns: z.array(z.string()).default([]),
    notes: z.array(z.string()).default([]),
  }),
  updatedAt: z.string(),
})
export type Memory = z.infer<typeof MemorySchema>

/* ------------------------------------------------------------------ */
/* 周期 / 课模板 / 计划                                                */
/* ------------------------------------------------------------------ */

export const PhaseSchema = z.object({
  weeks: z.array(z.number().int().positive()),
  name: PhaseNameSchema,
  focus: z.array(QualitySchema),
  volume: z.number().positive(),
})
export type Phase = z.infer<typeof PhaseSchema>

export const MesocycleSchema = z.object({
  id: z.string(),
  goal: GoalSchema,
  level: LevelSchema,
  weeks: z.union([z.literal(4), z.literal(8), z.literal(12)]),
  daysPerWeek: z.number().int().min(1).max(7),
  phases: z.array(PhaseSchema),
  deloadWeeks: z.array(z.number().int().positive()),
})
export type Mesocycle = z.infer<typeof MesocycleSchema>

export const SlotSchema = z.object({
  role: RoleSchema,
  count: z.number().int().positive(),
  minutes: z.number().int().positive(),
  pool: z.array(z.string()),
  qualities: z.array(QualitySchema).optional(),
  intensity: IntensitySchema.optional(),
})
export type Slot = z.infer<typeof SlotSchema>

export const SessionTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  quality: QualitySchema,
  durationMin: z.number().int().positive(),
  fingerIntensive: z.boolean().default(false),
  slots: z.array(SlotSchema),
})
export type SessionTemplate = z.infer<typeof SessionTemplateSchema>

export const BlockSchema = z.object({
  role: RoleSchema,
  exerciseId: z.string(),
  exerciseName: z.string(),
  dose: DoseSchema,
  minutes: z.number().int().nonnegative(),
  intensity: IntensitySchema,
  quality: QualitySchema,
  capability: CapabilitySchema.optional(),
  family: z.string().optional(),
})
export type Block = z.infer<typeof BlockSchema>

export const DaySchema = z.object({
  dayOfWeek: z.number().int().min(1).max(7),
  templateId: z.string(),
  title: z.string(),
  blocks: z.array(BlockSchema),
  totalMinutes: z.number().int().nonnegative(),
})
export type Day = z.infer<typeof DaySchema>

export const WeekSchema = z.object({
  index: z.number().int().positive(),
  phase: PhaseNameSchema,
  focus: z.array(QualitySchema),
  targetVolume: z.number().nonnegative(),
  isDeload: z.boolean(),
  days: z.array(DaySchema),
})
export type Week = z.infer<typeof WeekSchema>

export const PlanWarningSchema = z.object({
  code: z.string(),
  message: z.string(),
  severity: z.enum(['info', 'warning', 'error']).default('warning'),
  week: z.number().int().positive().optional(),
})
export type PlanWarning = z.infer<typeof PlanWarningSchema>

export const PlanSchema = z.object({
  planId: z.string(),
  version: z.number().int().positive(),
  profileHash: z.string(),
  mesoId: z.string(),
  libraryVersion: z.string(),
  ruleVersion: z.string(),
  seed: z.number().int(),
  weeks: z.array(WeekSchema),
  warnings: z.array(PlanWarningSchema).default([]),
  /** 第 1 周的周一；旧版本数据可能没有该字段，读取时回退到 generatedAt 所在周 */
  startDate: z.string().optional(),
  generatedAt: z.string(),
})
export type Plan = z.infer<typeof PlanSchema>

/* ------------------------------------------------------------------ */
/* 打卡                                                                */
/* ------------------------------------------------------------------ */

export const CheckinSchema = z.object({
  id: z.string(),
  weekStart: z.string(),
  plannedSessions: z.number().int().nonnegative(),
  completedSessions: z.number().int().nonnegative(),
  avgRpe: z.number().min(0).max(10),
  painMax: z.number().int().min(0).max(10),
  painLocation: PainAreaSchema.default('none'),
  painNature: z.array(PainNatureSchema).default([]),
  sleepHours: z.number().min(0).max(16),
  lowSleepDays: z.number().int().min(0).max(7).default(0),
  performanceNote: z.string().optional(),
  maxGrade: z.string().optional(),
  note: z.string().default(''),
  dataQuality: z.number().min(0).max(1).default(0.8),
  submittedAt: z.string(),
})
export type Checkin = z.infer<typeof CheckinSchema>

/* ------------------------------------------------------------------ */
/* 决策                                                                */
/* ------------------------------------------------------------------ */

export const DecisionChangeSchema = z.object({
  type: z.enum(['volume', 'load', 'frequency', 'remove', 'add', 'intensity', 'replace', 'stimulus', 'ramp']),
  target: z.string(),
  from: z.number().optional(),
  to: z.number().optional(),
  unit: z.string().optional(),
  exerciseId: z.string().optional(),
  dayOfWeek: z.number().int().min(1).max(7).optional(),
  note: z.string().optional(),
})
export type DecisionChange = z.infer<typeof DecisionChangeSchema>

export const EvidenceItemSchema = z.object({
  signal: z.enum(['adherence', 'pain', 'srpe', 'sleep', 'performance', 'data_quality']),
  value: z.number(),
  display: z.string().optional(),
  window: z.string(),
  quality: z.enum(['high', 'medium', 'low']),
})
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>

export const HitRuleSchema = z.object({
  id: z.string(),
  message: z.string(),
  priority: z.number(),
  severity: z.enum(['safety', 'adherence', 'load', 'performance', 'preference']),
})
export type HitRule = z.infer<typeof HitRuleSchema>

export const DecisionSchema = z.object({
  decision_id: z.string(),
  week: z.number().int().positive(),
  target_week: z.number().int().positive(),
  action: DecisionActionSchema,
  changes: z.array(DecisionChangeSchema).default([]),
  reason: z.string(),
  evidence: z.array(EvidenceItemSchema).default([]),
  confidence: z.number().min(0).max(1),
  rollback_to: z.string(),
  what_would_change_mind: z.array(z.string()).default([]),
  safety_flags: z.array(z.string()).default([]),
  hit_rules: z.array(HitRuleSchema).default([]),
  policy_version: z.string(),
  created_at: z.string(),
})
export type Decision = z.infer<typeof DecisionSchema>

/* ------------------------------------------------------------------ */
/* 版本 / diff / 提案                                                   */
/* ------------------------------------------------------------------ */

export const PlanVersionMetaSchema = z.object({
  version: z.number().int().positive(),
  baseVersion: z.number().int().positive().optional(),
  decisionId: z.string().optional(),
  sourceWeek: z.number().int().positive().optional(),
  action: z.string().optional(),
  note: z.string().optional(),
  createdAt: z.string(),
})
export type PlanVersionMeta = z.infer<typeof PlanVersionMetaSchema>

export const PlanVersionSchema = PlanVersionMetaSchema.extend({
  plan: PlanSchema,
})
export type PlanVersion = z.infer<typeof PlanVersionSchema>

export const PlanIndexSchema = z.object({
  current: z.number().int().positive(),
  versions: z.array(PlanVersionMetaSchema),
})
export type PlanIndex = z.infer<typeof PlanIndexSchema>

export const DiffChangeSchema = z.object({
  scope: z.enum(['plan', 'week', 'day', 'block']),
  type: z.enum(['add', 'remove', 'modify', 'volume', 'load', 'frequency', 'replace']),
  week: z.number().int().positive().optional(),
  dayOfWeek: z.number().int().min(1).max(7).optional(),
  exerciseId: z.string().optional(),
  field: z.string().optional(),
  before: z.string().optional(),
  after: z.string().optional(),
  text: z.string(),
})
export type DiffChange = z.infer<typeof DiffChangeSchema>

export const PlanDiffSchema = z.object({
  fromVersion: z.number().int().positive(),
  toVersion: z.number().int().positive(),
  changes: z.array(DiffChangeSchema),
  summary: z.array(z.string()),
})
export type PlanDiff = z.infer<typeof PlanDiffSchema>

export const PendingProposalSchema = z.object({
  id: z.string(),
  baseVersion: z.number().int().positive(),
  decisionId: z.string().optional(),
  newPlan: PlanSchema,
  diff: PlanDiffSchema,
  summary: z.string(),
  status: z.enum(['pending', 'applied', 'rejected']).default('pending'),
  createdAt: z.string(),
})
export type PendingProposal = z.infer<typeof PendingProposalSchema>

/* ------------------------------------------------------------------ */
/* 会话 / 设置                                                         */
/* ------------------------------------------------------------------ */

export const ToolTraceSchema = z.object({
  tool: z.string(),
  label: z.string(),
  status: z.enum(['running', 'ok', 'error']).default('running'),
  detail: z.string().optional(),
})
export type ToolTrace = z.infer<typeof ToolTraceSchema>

export const ChatCardSchema = z.object({
  type: z.enum([
    'decision',
    'proposal',
    'safety',
    'plan',
    'plan_preview',
    'checkin_preview',
    'library_candidates',
    'search_sources',
    'daily_feed',
    'usage',
    'slot',
  ]),
  title: z.string(),
  body: z.string().default(''),
  data: z.record(z.string(), z.unknown()).optional(),
})
export type ChatCard = z.infer<typeof ChatCardSchema>

export const SearchSourceSchema = z.object({
  title: z.string(),
  url: z.string(),
  source: z.string(),
  snippet: z.string().default(''),
  publishedAt: z.string().optional(),
})
export type SearchSource = z.infer<typeof SearchSourceSchema>

export const ChatUsageSchema = z.object({
  promptTokens: z.number().int().nonnegative().default(0),
  completionTokens: z.number().int().nonnegative().default(0),
  totalTokens: z.number().int().nonnegative().default(0),
  costRmb: z.number().nonnegative().default(0),
})
export type ChatUsage = z.infer<typeof ChatUsageSchema>

export const IntentSchema = z.enum([
  'plan_generate',
  'plan_modify',
  'checkin_daily',
  'link_import',
  'climbing_qa',
  'general_qa',
  'training_requirement',
  'progress_review',
  'daily_feed',
  'smalltalk',
  'unknown',
])
export type Intent = z.infer<typeof IntentSchema>

export const ChatMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  toolTrace: z.array(ToolTraceSchema).default([]),
  cards: z.array(ChatCardSchema).default([]),
  intent: IntentSchema.optional(),
  skill: z.string().optional(),
  sources: z.array(SearchSourceSchema).default([]),
  usage: ChatUsageSchema.optional(),
  createdAt: z.string(),
})
export type ChatMessage = z.infer<typeof ChatMessageSchema>

export const LlmSettingsSchema = z.object({
  baseURL: z.string().default('https://api.deepseek.com/v1'),
  model: z.string().default('deepseek-chat'),
  apiKey: z.string().default(''),
  proxyUrl: z.string().default(''),
  temperature: z.number().min(0).max(1).default(0.3),
})
export type LlmSettings = z.infer<typeof LlmSettingsSchema>

export const BudgetSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  maxSteps: z.number().int().min(1).max(12).default(6),
  maxToolCalls: z.number().int().min(1).max(30).default(10),
  maxSearchCalls: z.number().int().min(0).max(10).default(3),
  dailyBudgetRmb: z.number().min(0).default(5),
  inputPricePer1M: z.number().nonnegative().default(2),
  outputPricePer1M: z.number().nonnegative().default(8),
})
export type BudgetSettings = z.infer<typeof BudgetSettingsSchema>

export const UserIdentitySchema = z.object({
  nickname: z.string().trim().min(1).max(20),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type UserIdentity = z.infer<typeof UserIdentitySchema>

export const SettingsSchema = z.object({
  llm: LlmSettingsSchema,
  bffUrl: z.string().default(''),
  budget: BudgetSettingsSchema.default({
    enabled: true,
    maxSteps: 6,
    maxToolCalls: 10,
    maxSearchCalls: 3,
    dailyBudgetRmb: 5,
    inputPricePer1M: 2,
    outputPricePer1M: 8,
  }),
  disclaimerAccepted: z.boolean().default(false),
})
export type Settings = z.infer<typeof SettingsSchema>

/* ------------------------------------------------------------------ */
/* 每日打卡 / 对话状态 / 用户动作库 / 用量 / 每日视频                   */
/* ------------------------------------------------------------------ */

export const DailyCheckinSchema = z.object({
  id: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  trained: z.boolean().default(false),
  completedSessions: z.number().int().min(0).max(1).default(0),
  avgRpe: z.number().min(0).max(10).optional(),
  painMax: z.number().int().min(0).max(10).default(0),
  painLocation: PainAreaSchema.default('none'),
  painNature: z.array(PainNatureSchema).default([]),
  sleepHours: z.number().min(0).max(16).optional(),
  lowSleep: z.boolean().default(false),
  maxGrade: z.string().optional(),
  performanceNote: z.string().optional(),
  note: z.string().default(''),
  source: z.enum(['manual', 'chat']).default('manual'),
  submittedAt: z.string(),
})
export type DailyCheckin = z.infer<typeof DailyCheckinSchema>

export const DailyCheckinDraftSchema = DailyCheckinSchema.omit({
  id: true,
  submittedAt: true,
})
export type DailyCheckinDraft = z.infer<typeof DailyCheckinDraftSchema>

export const CheckinModeSchema = z.enum(['daily'])
export type CheckinMode = z.infer<typeof CheckinModeSchema>

export const PendingCheckinSchema = DailyCheckinDraftSchema
export type PendingCheckin = z.infer<typeof PendingCheckinSchema>

export const PlanDraftSchema = z.object({
  id: z.string(),
  profile: ProfileSchema,
  plan: PlanSchema,
  summary: z.string().default(''),
  createdAt: z.string(),
})
export type PlanDraft = z.infer<typeof PlanDraftSchema>

export const ConversationStateSchema = z.object({
  activeSkill: z.string().optional(),
  lastIntent: IntentSchema.optional(),
  slots: z.record(z.string(), z.unknown()).default({}),
  awaiting: z
    .enum([
      'none',
      'plan_slots',
      'plan_confirm',
      'checkin_slots',
      'checkin_confirm',
      'link_url',
      'link_paste',
      'library_confirm',
    ])
    .default('none'),
  pendingCheckin: PendingCheckinSchema.optional(),
  pendingPlanDraftId: z.string().optional(),
  pendingImportId: z.string().optional(),
  updatedAt: z.string(),
})
export type ConversationState = z.infer<typeof ConversationStateSchema>

export const UserExerciseSchema = ExerciseSchema.extend({
  sourceUrl: z.string().optional(),
  sourceTitle: z.string().optional(),
  importedAt: z.string(),
  status: z.enum(['active', 'archived']).default('active'),
})
export type UserExercise = z.infer<typeof UserExerciseSchema>

export const LibraryImportProposalSchema = z.object({
  id: z.string(),
  url: z.string().optional(),
  sourceTitle: z.string().optional(),
  sourceText: z.string().default(''),
  candidates: z.array(ExerciseSchema).default([]),
  status: z.enum(['pending', 'applied', 'rejected']).default('pending'),
  createdAt: z.string(),
})
export type LibraryImportProposal = z.infer<typeof LibraryImportProposalSchema>

export const UsageRecordSchema = z.object({
  id: z.string(),
  kind: z.enum(['llm', 'search']),
  model: z.string().optional(),
  provider: z.string().optional(),
  promptTokens: z.number().int().nonnegative().default(0),
  completionTokens: z.number().int().nonnegative().default(0),
  totalTokens: z.number().int().nonnegative().default(0),
  costRmb: z.number().nonnegative().default(0),
  intent: IntentSchema.optional(),
  skill: z.string().optional(),
  createdAt: z.string(),
})
export type UsageRecord = z.infer<typeof UsageRecordSchema>

export const FeedItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
  author: z.string().optional(),
  cover: z.string().optional(),
  durationText: z.string().optional(),
  publishedAt: z.string().optional(),
  description: z.string().optional(),
  source: z.string().default('bilibili'),
  tags: z.array(z.string()).default([]),
  isFallback: z.boolean().default(false),
})
export type FeedItem = z.infer<typeof FeedItemSchema>

export const DailyV2FeedSchema = z.object({
  date: z.string(),
  items: z.array(FeedItemSchema).default([]),
  fetchedAt: z.string(),
  isFallback: z.boolean().default(false),
})
export type DailyV2Feed = z.infer<typeof DailyV2FeedSchema>
