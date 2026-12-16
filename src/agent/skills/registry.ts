import type { Intent } from '../../core/domain/schema'
import { searchPolicyFor, type SearchPolicy } from '../../core/search/policy'

export type SkillId =
  | 'plan_generate'
  | 'plan_modify'
  | 'checkin_daily'
  | 'library_import'
  | 'climbing_qa'
  | 'general_qa'
  | 'training_requirement'
  | 'progress_review'
  | 'daily_feed'

export interface SkillManifest {
  id: SkillId
  intent: Intent
  description: string
  allowedTools: string[]
  searchPolicy?: SearchPolicy
  maxSteps: number
  maxToolCalls: number
  maxOutputTokens: number
  permission: 'read' | 'proposal' | 'confirm'
  promptFragment: string
}

export const SKILLS: Record<SkillId, SkillManifest> = {
  plan_generate: {
    id: 'plan_generate',
    intent: 'plan_generate',
    description: '收集画像槽位，调用确定性生成器生成训练计划，展示摘要并由用户确认',
    allowedTools: ['get_profile', 'search_exercises', 'validate_plan'],
    maxSteps: 3,
    maxToolCalls: 4,
    maxOutputTokens: 800,
    permission: 'confirm',
    promptFragment:
      '用户想生成训练计划。优先通过槽位问题收集：目标、水平、每周天数、单次时长、计划周期、器械、疼痛部位。信息足够后由确定性计划生成器生成计划，展示摘要，用户确认后才保存。',
  },
  plan_modify: {
    id: 'plan_modify',
    intent: 'plan_modify',
    description: '读取当前计划与打卡，运行决策内核并生成变更提案',
    allowedTools: [
      'get_current_plan',
      'query_checkins',
      'evaluate_week',
      'propose_plan_change',
      'propose_plan_regeneration',
      'validate_plan',
    ],
    maxSteps: 5,
    maxToolCalls: 6,
    maxOutputTokens: 1000,
    permission: 'proposal',
    promptFragment:
      '用户想调整当前计划。先读取当前计划、最近打卡与最近决策；需要变更时生成提案并在变更预览卡中由用户确认。不要直接提交或回滚计划。',
  },
  checkin_daily: {
    id: 'checkin_daily',
    intent: 'checkin_daily',
    description: '抽取今日打卡字段，严格校验日期并生成确认卡片',
    allowedTools: ['get_today_checkin'],
    maxSteps: 2,
    maxToolCalls: 2,
    maxOutputTokens: 500,
    permission: 'confirm',
    promptFragment:
      '记录今日打卡。日期必须是今天；不能补打昨天/前天，也不能预填未来。抽取训练、主观用力程度、疼痛、睡眠等字段，缺关键字段最多问 2 个问题；保存前生成打卡预览卡由用户确认。',
  },
  library_import: {
    id: 'library_import',
    intent: 'link_import',
    description: '解析小红书/抖音等链接或粘贴文案，提取动作候选并等待用户确认入库',
    allowedTools: ['search_exercises', 'parse_library_link'],
    maxSteps: 4,
    maxToolCalls: 4,
    maxOutputTokens: 1200,
    permission: 'confirm',
    promptFragment:
      '从用户提供的链接或分享文案中提取攀岩动作候选。只使用用户提供的链接/文案，不做开放搜索。提取后必须展示候选卡片，由用户确认后才写入用户动作库。',
  },
  climbing_qa: {
    id: 'climbing_qa',
    intent: 'climbing_qa',
    description: '攀岩术语、技术、训练问题回答；动作库优先，必要时联网搜索',
    allowedTools: ['search_exercises', 'get_exercise', 'web_search', 'save_memory'],
    searchPolicy: searchPolicyFor('climbing_qa'),
    maxSteps: 5,
    maxToolCalls: 6,
    maxOutputTokens: 1200,
    permission: 'read',
    promptFragment:
      '回答攀岩相关问题时动作库优先；未收录也要用通用攀岩知识解释，不得回答“动作库没有/查不到”。需要最新或外部信息时调用 web_search，并在回答中用 [1][2] 标注来源。',
  },
  general_qa: {
    id: 'general_qa',
    intent: 'general_qa',
    description: '非攀岩的通用问答、天气/新闻/实时信息查询；通过联网搜索回答并引用来源',
    allowedTools: ['web_search'],
    searchPolicy: searchPolicyFor('general_qa'),
    maxSteps: 4,
    maxToolCalls: 2,
    maxOutputTokens: 1000,
    permission: 'read',
    promptFragment:
      '用户问的是与攀岩训练无关的通用问题。涉及天气、新闻、实时信息、事实核验或不确定的信息时，必须先调用 web_search，再基于返回结果用中文简洁回答，并用 [1][2] 标注来源；不得编造实时数据或 URL。搜索不可用或没有可靠结果时，明确说明无法获取最新信息，不要假装查过。',
  },
  training_requirement: {
    id: 'training_requirement',
    intent: 'training_requirement',
    description: '解析自重/抗阻/指力等训练要求，转为计划槽位或训练建议',
    allowedTools: ['get_profile', 'search_exercises', 'web_search', 'propose_plan_regeneration'],
    searchPolicy: searchPolicyFor('training_requirement'),
    maxSteps: 5,
    maxToolCalls: 6,
    maxOutputTokens: 1200,
    permission: 'proposal',
    promptFragment:
      '用户提出自重、抗阻、指力等训练要求时，先理解约束并从动作库给出可行动作与安全建议；需要生成或调整计划时走计划确认流程。可联网搜索循证依据并引用来源。',
  },
  progress_review: {
    id: 'progress_review',
    intent: 'progress_review',
    description: '汇总最近打卡、决策与版本，解释为什么调整或维持',
    allowedTools: ['get_current_plan', 'query_checkins', 'list_plan_versions', 'get_plan_diff'],
    maxSteps: 4,
    maxToolCalls: 5,
    maxOutputTokens: 900,
    permission: 'read',
    promptFragment: '解释进度和决策时引用最近决策的证据、命中规则和改变决策的条件，不编造数据。',
  },
  daily_feed: {
    id: 'daily_feed',
    intent: 'daily_feed',
    description: '获取每日 V2 攀岩视频推荐',
    allowedTools: ['get_daily_v2_feed'],
    maxSteps: 2,
    maxToolCalls: 1,
    maxOutputTokens: 400,
    permission: 'read',
    promptFragment: '展示今日 V2 视频推荐卡片，只使用工具返回的链接和元数据，不编造视频。',
  },
}

export function skillForIntent(intent: Intent): SkillManifest | undefined {
  if (intent === 'plan_generate' || intent === 'plan_modify' || intent === 'checkin_daily') {
    return SKILLS[intent]
  }
  if (intent === 'link_import') return SKILLS.library_import
  if (intent === 'climbing_qa') return SKILLS.climbing_qa
  if (intent === 'general_qa') return SKILLS.general_qa
  if (intent === 'training_requirement') return SKILLS.training_requirement
  if (intent === 'progress_review') return SKILLS.progress_review
  if (intent === 'daily_feed') return SKILLS.daily_feed
  return undefined
}

export function allowedToolNames(skill: SkillManifest, allTools: string[]): string[] {
  return allTools.filter((name) => skill.allowedTools.includes(name))
}
