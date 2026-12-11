import { View, Text, Button } from '@tarojs/components'
import type { PendingProposal } from '../core/domain/schema'
import { formatDateTime } from '../utils/format'

interface ProposalCardProps {
  proposal: PendingProposal
  onApply: () => void
  onReject: () => void
  onViewVersion?: () => void
  busy?: boolean
}

export function ProposalCard({
  proposal,
  onApply,
  onReject,
  onViewVersion,
  busy = false,
}: ProposalCardProps) {
  return (
    <View className='card' style={{ border: '1px solid rgba(255,90,42,.55)', boxShadow: '0 0 0 1px rgba(255,90,42,.12), 0 14px 210px rgba(255,90,42,.08)' }}>
      <View className='between'>
        <Text className='h3' style={{ color: '#ff8a5c' }}>
          待确认的计划变更
        </Text>
        <Text className='tiny muted'>v{proposal.baseVersion} → v{proposal.newPlan.version}</Text>
      </View>
      <View style={{ marginTop: '8px' }}>
        <Text className='small'>{proposal.summary}</Text>
      </View>

      <View style={{ marginTop: '14px' }}>
        <Text className='label'>diff 摘要</Text>
        {proposal.diff.summary.slice(0, 8).map((line) => (
          <Text key={line} className='small' style={{ display: 'block', marginBottom: '4px' }}>
            · {line}
          </Text>
        ))}
        {proposal.diff.changes.length > proposal.diff.summary.length ? (
          <Text className='tiny muted'>
            还有 {proposal.diff.changes.length - proposal.diff.summary.length} 项变化，可在版本历史查看
          </Text>
        ) : null}
      </View>

      <View className='tiny muted' style={{ marginTop: '10px' }}>
        生成于 {formatDateTime(proposal.createdAt)} · 应用前不会改动当前计划
      </View>

      <View className='row wrap' style={{ marginTop: '18px' }}>
        <Button
          className='btn btn-primary btn-sm'
          disabled={busy}
          onClick={onApply}
          style={{ marginRight: '14px' }}
        >
          应用变更
        </Button>
        <Button className='btn btn-ghost btn-sm' disabled={busy} onClick={onReject} style={{ marginRight: '14px' }}>
          保持原计划
        </Button>
        {onViewVersion ? (
          <Button className='btn btn-ghost btn-sm' onClick={onViewVersion}>
            查看版本
          </Button>
        ) : null}
      </View>
    </View>
  )
}
