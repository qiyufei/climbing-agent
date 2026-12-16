/**
 * Token 优化基准：对比当前完整提示 + 全量工具与 Skill 级精简提示 + 工具白名单的估算 Token。
 * 用法：pnpm token:benchmark
 *
 * 说明：这里是基于字符的估算（中文按 1 字符≈1 token，英文/数字按 4 字符≈1 token），
 * 用于离线回归；真实费用以模型返回的 usage 与设置页的用量账本为准。
 */
import { buildSkillSystemPrompt, buildSystemPrompt } from '../src/agent/prompt'
import { SKILLS } from '../src/agent/skills/registry'
import { TOOL_DEFINITIONS } from '../src/agent/tools'
import { MemoryKeyValueStore } from '../src/services/memoryStore'
import { createRepositories } from '../src/services/repositories'
import { seedDemoData } from '../src/services/demo'
import { effectiveWeeklyCheckins } from '../src/services/dailyCheckinService'

function estimateTokens(text: string): number {
  let cjk = 0
  let ascii = 0
  for (const ch of text) {
    if (/[一-鿿＀-￯]/.test(ch)) cjk += 1
    else ascii += 1
  }
  return Math.ceil(cjk + ascii / 4)
}

function toolTokens(names?: string[]): number {
  const tools = names
    ? TOOL_DEFINITIONS.filter((tool) => names.includes(tool.function.name))
    : TOOL_DEFINITIONS
  return estimateTokens(JSON.stringify(tools))
}

const repos = createRepositories(new MemoryKeyValueStore())
seedDemoData(repos)
const profile = repos.profile.get()!
const planVersion = repos.plans.getCurrent()!
const plan = planVersion.plan
const checkins = effectiveWeeklyCheckins(repos, plan)
const memory = repos.memory.get()
const decisions = repos.decisions.list().map((item) => item.decision)
const now = new Date().toISOString()

const baseSystem = buildSystemPrompt({
  profile,
  plan,
  checkins,
  memory,
  decisions,
  now,
})
const basePromptTokens = estimateTokens(baseSystem) + toolTokens()
const baseToolCount = TOOL_DEFINITIONS.length

const skills = ['climbing_qa', 'training_requirement', 'progress_review'] as const
const rows = skills.map((skillId) => {
  const skill = SKILLS[skillId]
  const system = buildSkillSystemPrompt({
    profile,
    plan,
    checkins,
    memory,
    decisions,
    now,
    allowedTools: skill.allowedTools,
    skillPrompt: skill.promptFragment,
  })
  const promptTokens = estimateTokens(system) + toolTokens(skill.allowedTools)
  return {
    skill: skillId,
    tools: skill.allowedTools.length,
    promptTokens,
    reduction: Number((((basePromptTokens - promptTokens) / basePromptTokens) * 100).toFixed(1)),
  }
})

console.log('Token 估算基准（system prompt + 工具 schema + 计划/打卡/记忆上下文）\n')
console.log(`基线：${basePromptTokens} tokens（工具 ${baseToolCount} 个）`)
for (const row of rows) {
  console.log(
    `优化后 ${row.skill.padEnd(20)} ${String(row.promptTokens).padStart(5)} tokens（工具 ${row.tools} 个，降低 ${row.reduction}%）`,
  )
}
console.log('\n确定性路径（plan_generate 槽位收集 / checkin_daily 日期校验 / library_import 链接兜底）不调用主模型，基线 token 计为 0。')
console.log('真实模型调用请查看对话消息底部「本次 tokens / 费用」和设置页的今日用量。')

const output = {
  baseline: { promptTokens: basePromptTokens, tools: baseToolCount },
  optimized: rows,
  deterministicPaths: ['plan_generate', 'checkin_daily', 'library_import', 'daily_feed'],
}
if (process.argv.includes('--json')) {
  console.log('\n' + JSON.stringify(output, null, 2))
}
