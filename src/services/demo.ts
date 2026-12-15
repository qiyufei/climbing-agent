import type { Repositories } from './repositories'
import { runDemoScenario } from '../core/demo/seed'

export interface SeedDemoResult {
  profileId: string
  planVersion: number
  decisions: number
  versions: number
}

/**
 * 一键载入 W1–W4 演示数据：
 * 写入画像、8 周计划、4 周打卡、W1–W4 决策与不可变计划版本。
 */
export function seedDemoData(repos: Repositories): SeedDemoResult {
  repos.plans.clear()
  repos.checkins.clear()
  repos.decisions.clear()
  repos.proposals.clear()

  const scenario = runDemoScenario()
  repos.profile.save(scenario.profile)
  for (const checkin of scenario.checkins) repos.checkins.upsert(checkin)

  const initial = scenario.steps[0]?.planBefore ?? scenario.versions[0]
  repos.plans.saveVersion(initial, {
    action: 'initial',
    note: '演示初版计划',
    createdAt: initial.generatedAt,
  })

  for (const step of scenario.steps) {
    if (step.planAfter) {
      repos.plans.saveVersion(step.planAfter, {
        decisionId: step.decision.decision_id,
        sourceWeek: step.week,
        action: step.decision.action,
        note: step.decision.reason.slice(0, 80),
        createdAt: step.planAfter.generatedAt,
      })
    }

    repos.decisions.upsert({
      weekStart: step.weekStart,
      decision: step.decision,
      planVersionBefore: step.planBefore.version,
      planVersionAfter: step.planAfter?.version,
      outcome:
        step.decision.action === 'hold' || step.decision.action === 'escalate'
          ? 'auto_hold'
          : 'applied',
      createdAt: step.decision.created_at,
    })
  }

  return {
    profileId: scenario.profile.id,
    planVersion: repos.plans.getCurrent()?.version ?? 1,
    decisions: scenario.decisions.length,
    versions: scenario.versions.length,
  }
}
