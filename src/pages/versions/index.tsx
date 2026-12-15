import { useEffect, useState } from 'react'
import Taro, { useDidShow } from '@tarojs/taro'
import { View, Text, Button } from '@tarojs/components'
import { useAppStore } from '../../store/app'
import { CHANGE_TYPE_LABELS, VERSION_ACTION_LABELS } from '../../core/constants'
import { TopNav } from '../../components/TopNav'
import { EmptyState } from '../../components/EmptyState'
import { formatDateTime } from '../../utils/format'

export default function VersionsPage() {
  const planVersion = useAppStore((state) => state.planVersion)
  const planVersions = useAppStore((state) => state.planVersions)
  const refresh = useAppStore((state) => state.refresh)
  const getDiff = useAppStore((state) => state.getDiff)
  const getPlanVersion = useAppStore((state) => state.getPlanVersion)
  const rollback = useAppStore((state) => state.rollback)

  const [selected, setSelected] = useState(planVersion?.version ?? 1)
  const [busy, setBusy] = useState(false)

  useDidShow(() => {
    refresh()
  })

  useEffect(() => {
    if (planVersion && !planVersions.some((item) => item.version === selected)) {
      setSelected(planVersion.version)
    }
  }, [planVersion?.version, planVersions.length])

  const currentVersion = planVersion?.version
  const version = getPlanVersion(selected)
  const previousVersion = selected > 1 ? getPlanVersion(selected - 1) : undefined
  const diff = previousVersion ? getDiff(previousVersion.version, selected) : undefined

  const confirmRollback = () => {
    if (selected === currentVersion) return
    Taro.showModal({
      title: `回滚到 v${selected}？`,
      content: '回滚不会删除历史版本，而是复制该版本内容并追加一个新版本。',
      confirmText: '回滚',
      confirmColor: '#ff5a2a',
      success: (result) => {
        if (!result.confirm) return
        setBusy(true)
        const rolled = rollback(selected)
        setBusy(false)
        if (rolled.error) {
          Taro.showToast({ title: rolled.error.slice(0, 30), icon: 'none' })
          return
        }
        Taro.showToast({ title: `已回滚，生成 v${rolled.version?.version}`, icon: 'none' })
        if (rolled.version) setSelected(rolled.version.version)
      },
    })
  }

  if (!planVersion) {
    return (
      <View>
        <TopNav title='版本历史' back showTabs={false} showSettings={false} />
        <View className='page'>
          <EmptyState title='还没有计划版本' desc='生成初版计划后，每次决策和手动调整都会形成新的版本。' />
        </View>
      </View>
    )
  }

  return (
    <View>
      <TopNav title='版本历史' back showTabs={false} showSettings={false} />
      <View className='page'>

      <View className='card'>
        {[...planVersions].reverse().map((meta) => {
          const active = meta.version === selected
          return (
            <View
              key={meta.version}
              className='between'
              style={{
                padding: '14px 0',
                borderBottom: '1px solid #252d37',
                opacity: active ? 1 : 0.82,
              }}
              onClick={() => setSelected(meta.version)}
            >
              <View className='col flex1' style={{ paddingRight: '12px' }}>
                <View className='row'>
                  <Text className='h3' style={{ marginRight: '10px' }}>
                    v{meta.version}
                  </Text>
                  {meta.version === currentVersion ? <Text className='badge badge-green'>当前</Text> : null}
                  {meta.action ? <Text className='badge' style={{ marginLeft: '8px' }}>{VERSION_ACTION_LABELS[meta.action] ?? meta.action}</Text> : null}
                </View>
                <Text className='tiny muted' style={{ display: 'block', marginTop: '4px' }}>
                  {formatDateTime(meta.createdAt)}
                </Text>
                {meta.note ? (
                  <Text className='tiny muted' style={{ display: 'block' }}>
                    {meta.note}
                  </Text>
                ) : null}
              </View>
              <Text className='tiny muted'>{active ? '查看中' : '›'}</Text>
            </View>
          )
        })}
      </View>

      <View className='card'>
        <View className='between'>
          <View className='col'>
            <Text className='h2'>v{selected}</Text>
            <Text className='muted small'>
              {version ? `${version.plan.weeks.length} 周计划 · 生成于 ${formatDateTime(version.createdAt)}` : '版本数据缺失'}
            </Text>
          </View>
          {selected !== currentVersion ? (
            <Button className='btn btn-primary btn-sm' disabled={busy} onClick={confirmRollback}>
              回滚到此版本
            </Button>
          ) : (
            <Text className='badge badge-green'>当前生效</Text>
          )}
        </View>
      </View>

      {selected === 1 ? (
        <View className='card'>
          <Text className='muted small'>这是初版计划，没有上一个版本可比较。</Text>
        </View>
      ) : diff ? (
        <View className='card'>
          <Text className='h3'>与 v{selected - 1} 的差异</Text>
          {diff.summary.map((line) => (
            <Text key={line} className='small' style={{ display: 'block', marginTop: '6px' }}>
              · {line}
            </Text>
          ))}
          <View className='divider' />
          {diff.changes.slice(0, 40).map((change, index) => (
            <View key={`${change.scope}-${index}`} className='between' style={{ padding: '5px 0' }}>
              <Text className='tiny' style={{ paddingRight: '10px' }}>
                {change.text}
              </Text>
              <Text className='tag'>
                {CHANGE_TYPE_LABELS[change.type] ?? change.type}
              </Text>
            </View>
          ))}
          {diff.changes.length === 0 ? <Text className='muted small'>没有结构化变化。</Text> : null}
        </View>
      ) : (
        <View className='card'>
          <Text className='muted small'>上一版本数据缺失，无法比较。</Text>
        </View>
      )}

      <View className='card-flat'>
        <Text className='tiny muted'>
          版本是不可变对象。回滚会复制目标版本内容并追加一个新版本，旧版本不会被删除。
        </Text>
      </View>
      </View>
    </View>
  )
}
