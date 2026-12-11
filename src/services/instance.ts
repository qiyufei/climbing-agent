import { TaroKeyValueStore } from './storage'
import { createRepositories } from './repositories'

/** App 级单例：Taro storage + 各领域仓储 */
export const appStorage = new TaroKeyValueStore()
export const repos = createRepositories(appStorage)
