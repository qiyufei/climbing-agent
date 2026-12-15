import { View, Text, Button } from '@tarojs/components'
import type { DecisionRecord } from '../core/versioning/types'
import type { PendingProposal } from '../core/domain/schema'
import { ACTION_COLORS, ACTION_LABELS, RULE_LABELS } from '../core/constants'
import { ConfidenceRing } from './ConfidenceRing'
import { EvidenceBars } from './EvidenceBars'

interface DecisionPanelProps {
  record?: DecisionRecord
  proposal?: PendingProposal
  onCheckin: () => void
  onReviewProposal?: () => void
}

const OUTCOME_LABELS: Record<DecisionRecord['outcome'], string> = {
  proposed: '待确认',
  applied: '已应用',
  rejected: '保持原计划',
  auto_hold: '观察中',
}

export function DecisionPanel({
  record,
  proposal,
  onCheckin,
  onReviewProposal,
}: DecisionPanelProps) {
  if (!record) {
    return (
      <View className='side-card'>
        <View className='side-head'>
          <Text className='side-title'>最近决策</Text>
        </View>
        <Text className='muted small'>还没有本周决策。先打卡，规则内核会判断是维持、调整还是减量。</Text>
        <Button className='btn btn-primary btn-block' style={{ marginTop: '14px' }} onClick={onCheckin}>
          本周打卡
        </Button>
      </View>
    )
  }

  const decision = record.decision
  const color = ACTION_COLORS[decision.action]

  return (
    <View className='side-card decision-panel'>
      <View className='side-head'>
        <Text className='side-title'>最近决策</Text>
        <Text className={`badge ${record.outcome === 'applied' ? 'badge-green' : ''}`}>
          {decision.action === 'escalate' ? '安全提示' : OUTCOME_LABELS[record.outcome]}
        </Text>
      </View>

      <View className='decision-top'>
        <ConfidenceRing value={decision.confidence} color={color} />
        <View className='decision-main'>
          <Text className='decision-action' style={{ color }}>
            {ACTION_LABELS[decision.action]}
          </Text>
          <Text className='decision-reason'>{decision.reason}</Text>
        </View>
      </View>

      <View className='side-divider' />
      <EvidenceBars evidence={decision.evidence} />

      {decision.hit_rules.length > 0 ? (
        <View className='row wrap' style={{ marginTop: '12px' }}>
          {decision.hit_rules.slice(0, 4).map((rule) => (
            <Text key={RULE_LABELS[rule.id] ?? rule.message} className='tag'>
              {RULE_LABELS[rule.id] ?? rule.message}
            </Text>
          ))}
        </View>
      ) : null}

      {proposal ? (
        <Button className='btn btn-primary btn-block' style={{ marginTop: '14px' }} onClick={onReviewProposal}>
          查看并确认变更
        </Button>
      ) : (
        <Button className='btn btn-ghost btn-block' style={{ marginTop: '14px' }} onClick={onCheckin}>
          去打卡 / 查看记录
        </Button>
      )}
    </View>
  )
}
