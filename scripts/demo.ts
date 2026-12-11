/**
 * 命令行演示：不依赖浏览器与 LLM，直接跑确定性内核。
 * 用法：pnpm demo
 */
import { runDemoScenario } from '../src/core/demo/seed'
import { computeWeekVolume } from '../src/core/plan/volume'
import { ACTION_LABELS } from '../src/core/constants'
import { MemoryKeyValueStore } from '../src/services/memoryStore'
import { createRepositories } from '../src/services/repositories'
import { seedDemoData } from '../src/services/demo'

const scenario = runDemoScenario()
const rows = scenario.steps.map((step) => {
  const targetVolumeBefore = step.planBefore.weeks[step.decision.target_week - 1]?.targetVolume
  const targetVolumeAfter = step.planAfter?.weeks[step.decision.target_week - 1]?.targetVolume
  return {
    周: `W${step.week}`,
    打卡: `${step.decision.week}`,
    决策: ACTION_LABELS[step.decision.action],
    目标周: step.decision.target_week,
    置信度: step.decision.confidence,
    目标周容量前: targetVolumeBefore,
    目标周容量后: targetVolumeAfter,
    理由: step.decision.reason.slice(0, 48),
  }
})

console.log('\n=== 岩伴 4 周决策剧本 ===\n')
console.table(rows)

console.log('\n=== 计划版本 ===')
for (const plan of scenario.versions) {
  console.log(
    `v${plan.version} · ${plan.weeks.length} 周 · 生成于 ${plan.generatedAt}`,
  )
}

const w2 = scenario.steps[1]
if (w2.planAfter) {
  const before = computeWeekVolume(w2.planBefore.weeks[w2.decision.target_week - 1])
  const after = computeWeekVolume(w2.planAfter.weeks[w2.decision.target_week - 1])
  console.log(`\nW2 安全减量：目标周容量 ${before} → ${after}（${Math.round((after / before) * 100)}%）`)
}

const w3 = scenario.steps[2]
const w3Change = w3.decision.changes.find((change) => change.type === 'ramp')
console.log(`W3 ramp：目标 ${Math.round((w3Change?.to ?? 0.8) * 100)}%`)
const w4 = scenario.steps[3]
const w4Change = w4.decision.changes.find((change) => change.type === 'ramp')
console.log(`W4 ramp：目标 ${Math.round((w4Change?.to ?? 0.9) * 100)}%`)

const repos = createRepositories(new MemoryKeyValueStore())
const seed = seedDemoData(repos)
console.log('\n=== 本地仓储落库验证 ===')
console.log(seed)
console.log(
  `当前计划 v${repos.plans.getCurrent()?.version} · 打卡 ${repos.checkins.list().length} 条 · 决策 ${repos.decisions.list().length} 条`,
)
