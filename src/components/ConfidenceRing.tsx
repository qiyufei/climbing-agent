import { View, Text } from '@tarojs/components'

interface ConfidenceRingProps {
  value: number
  color?: string
  label?: string
  size?: number
}

export function ConfidenceRing({
  value,
  color = '#ff5a2a',
  label = '置信度',
  size = 86,
}: ConfidenceRingProps) {
  const pct = Math.max(0, Math.min(1, value))
  const deg = Math.round(pct * 360)
  const inner = size - 18
  return (
    <View
      className='ring'
      style={{
        width: `${size}px`,
        height: `${size}px`,
        background: `conic-gradient(${color} ${deg}deg, #252d37 ${deg}deg 360deg)`,
      }}
    >
      <View
        className='ring-inner'
        style={{ width: `${inner}px`, height: `${inner}px` }}
      >
        <Text className='ring-value' style={{ color }}>
          {pct.toFixed(2)}
        </Text>
        <Text className='ring-label'>{label}</Text>
      </View>
    </View>
  )
}
