import { View, Text, Button } from '@tarojs/components'
import type { DecisionRecord } from '../core/versioning/types'
import {
  ACTION_COLORS,
  ACTION_LABELS,
  CHANGE_TYPE_LABELS,
  RULE_LABELS,
  SAFETY_FLAG_LABELS,
} from '../core/constants'
import { formatChange } from '../utils/format'
import { ConfidenceRing } from './ConfidenceRing'
import { EvidenceBars } from './EvidenceBars'

interface DecisionCardProps {
  record: DecisionRecord
  onCreateProposal?: () => void
  compact?: boolean
}

const OUTCOME_LABELS: Record<DecisionRecord['outcome'], string> = {
  proposed: '待确认',
  applied: '已应用',
  rejected: '保持原计划',
  auto_hold: '观察中',
}

export function DecisionCard({ record, onCreateProposal, compact = false }: DecisionCardProps) {
  const decision = record.decision
  const isEscalate = decision.action === 'escalate'
  const color = ACTION_COLORS[decision.action]

  return (
    <View
      className='card'
      style={{
        borderLeft: `4px solid ${color}`,
        background: isEscalate ? 'rgba(255, 92, 92, 0.06)' : undefined,
      }}
    >
      <View className='between'>
        <View className='row' style={{ gap: '14px' }}>
          <ConfidenceRing value={decision.confidence} color={color} size={compact ? 64 : 76} />
          <View className='col'>
            <Text className='h3' style={{ color }}>
              {ACTION_LABELS[decision.action]}
            </Text>
            <Text className='badge' style={{ marginTop: '4px' }}>
              {isEscalate ? '安全提示' : OUTCOME_LABELS[record.outcome]}
            </Text>
          </View>
        </View>
      </View>

      <View style={{ marginTop: '12px' }}>
        <Text className='small'>{decision.reason}</Text>
      </View>

      {decision.safety_flags.length > 0 ? (
        <View className='row wrap' style={{ marginTop: '10px' }}>
          {decision.safety_flags.map((flag) => (
            <Text key={SAFETY_FLAG_LABELS[flag] ?? flag} className='tag tag-escalate'>
              {SAFETY_FLAG_LABELS[flag] ?? flag}
            </Text>
          ))}
        </View>
      ) : null}

      {decision.changes.length > 0 ? (
        <View style={{ marginTop: '14px' }}>
          <Text className='label'>变更</Text>
          {decision.changes.map((change, index) => (
            <View key={`${change.type}-${index}`} className='row' style={{ marginBottom: '6px' }}>
              <Text className='tag tag-adjust'>
                {CHANGE_TYPE_LABELS[change.type] ?? change.type}
              </Text>
              <Text className='small muted'>{formatChange(change)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {!compact ? (
        <View style={{ marginTop: '14px' }}>
          <Text className='label'>证据</Text>
          <EvidenceBars evidence={decision.evidence} />
        </View>
      ) : null}

      {!compact && decision.hit_rules.length > 0 ? (
        <View style={{ marginTop: '12px' }}>
          <Text className='label'>命中规则</Text>
          <View className='row wrap'>
            {decision.hit_rules.map((rule) => (
              <Text key={RULE_LABELS[rule.id] ?? rule.message} className='tag'>
                {RULE_LABELS[rule.id] ?? rule.message}
              </Text>
            ))}
          </View>
        </View>
      ) : null}

      {!compact && decision.what_would_change_mind.length > 0 ? (
        <View style={{ marginTop: '12px' }}>
          <Text className='label'>什么情况下会改变决定</Text>
          {decision.what_would_change_mind.map((line) => (
            <Text key={line} className='tiny muted' style={{ display: 'block', marginTop: '3px' }}>
              · {line}
            </Text>
          ))}
        </View>
      ) : null}

      {onCreateProposal && record.outcome === 'proposed' && !record.planVersionAfter ? (
        <Button
          className='btn btn-primary btn-sm'
          style={{ marginTop: '16px' }}
          onClick={onCreateProposal}
        >
          生成变更提案
        </Button>
      ) : null}
    </View>
  )
}
