import { View, Text } from '@tarojs/components'
import type { ReactNode } from 'react'

interface PageHeaderProps {
  title: string
  subtitle?: string
  right?: ReactNode
}

export function PageHeader({ title, subtitle, right }: PageHeaderProps) {
  return (
    <View className='between page-header'>
      <View className='col flex1'>
        <Text className='h1'>{title}</Text>
        {subtitle ? <Text className='muted small'>{subtitle}</Text> : null}
      </View>
      {right ? <View className='row'>{right}</View> : null}
    </View>
  )
}
