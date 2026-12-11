import { View, Text, Button } from '@tarojs/components'

interface EmptyStateProps {
  title: string
  desc?: string
  actionText?: string
  onAction?: () => void
}

export function EmptyState({ title, desc, actionText, onAction }: EmptyStateProps) {
  return (
    <View className='card empty'>
      <Text className='h2'>{title}</Text>
      {desc ? <View className='muted small' style={{ marginTop: '12px' }}>{desc}</View> : null}
      {actionText && onAction ? (
        <Button className='btn btn-primary' style={{ marginTop: '24px' }} onClick={onAction}>
          {actionText}
        </Button>
      ) : null}
    </View>
  )
}
