import { View, Text } from '@tarojs/components'
import type { EvidenceItem } from '../core/domain/schema'

const LABELS: Record<string, string> = {
  adherence: '完成度',
  pain: '疼痛（最高）',
  srpe: '训练负荷趋势',
  sleep: '睡眠（周均）',
  performance: '主观表现',
  data_quality: '数据质量',
}

function barScore(item: EvidenceItem): number {
  switch (item.signal) {
    case 'adherence':
      return Math.max(0, Math.min(100, item.value * 100))
    case 'pain':
      return Math.max(0, Math.min(100, (1 - item.value / 10) * 100))
    case 'sleep':
      return Math.max(0, Math.min(100, (item.value / 10) * 100))
    case 'performance':
      return Math.max(0, Math.min(100, item.value * 100))
    case 'data_quality':
      return Math.max(0, Math.min(100, item.value * 100))
    case 'srpe':
    default:
      return 50
  }
}

function barColor(item: EvidenceItem): string {
  if (item.signal === 'performance' && item.quality === 'low') return '#3a4450'
  if (item.signal === 'pain') {
    if (item.value <= 1) return '#7ee2a8'
    if (item.value <= 3) return '#ffd166'
    if (item.value <= 6) return '#ff9f43'
    return '#ff5c5c'
  }
  const score = barScore(item)
  if (score >= 75) return '#7ee2a8'
  if (score >= 45) return '#ffd166'
  return '#ff5c5c'
}

function valueText(item: EvidenceItem): string {
  switch (item.signal) {
    case 'adherence':
      return `${Math.round(item.value * 100)}%`
    case 'pain':
      return `${item.value}/10`
    case 'sleep':
      return `${item.value} 小时`
    case 'performance':
      if (item.quality === 'low') return '未填写'
      return item.value >= 1 ? '稳定' : item.value > 0 ? '一般' : '下降'
    case 'srpe':
      return String(Math.round(item.value))
    default:
      return String(Math.round(item.value * 100))
  }
}

export function EvidenceBars({ evidence }: { evidence: EvidenceItem[] }) {
  return (
    <View className='evidence-list'>
      {evidence.map((item, index) => {
        const score = barScore(item)
        return (
          <View key={`${item.signal}-${index}`} className='evidence-row'>
            <Text className='evidence-label'>{LABELS[item.signal] ?? item.signal}</Text>
            <View className='evidence-bar'>
              <View
                className='evidence-fill'
                style={{ width: `${score}%`, backgroundColor: barColor(item) }}
              />
            </View>
            <Text className='evidence-value'>{valueText(item)}</Text>
          </View>
        )
      })}
    </View>
  )
}
