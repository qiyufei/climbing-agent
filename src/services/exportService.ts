import Taro from '@tarojs/taro'
import { DataExportSchema, type DataExport } from '../core/versioning/types'
import type { Repositories } from './repositories'
import { STORAGE_KEYS } from './storageKeys'

export function buildExportData(repos: Repositories): DataExport {
  const index = repos.plans.getIndex()
  const planVersions = index
    ? repos.plans.listFullVersions()
    : []
  return DataExportSchema.parse({
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    profile: repos.profile.get(),
    settings: (() => {
      const settings = repos.settings.get()
      return {
        ...settings,
        llm: { ...settings.llm, apiKey: '' },
      }
    })(),
    memory: repos.memory.get(),
    checkins: repos.checkins.list(),
    decisions: repos.decisions.list(),
    planIndex: index,
    planVersions,
    chat: repos.chat.get(),
  })
}

export async function exportAllData(repos: Repositories): Promise<'download' | 'clipboard'> {
  const data = buildExportData(repos)
  const json = JSON.stringify(data, null, 2)
  const fileName = `yanban-export-${new Date().toISOString().slice(0, 10)}.json`

  if (typeof document !== 'undefined' && typeof Blob !== 'undefined') {
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return 'download'
  }

  await Taro.setClipboardData({ data: json })
  return 'clipboard'
}

export function clearAllStorage(store: {
  keys: () => string[]
  remove: (key: string) => void
}): void {
  for (const key of store.keys()) {
    if (key.startsWith('climb.')) store.remove(key)
  }
  store.remove(STORAGE_KEYS.schemaVersion)
}
