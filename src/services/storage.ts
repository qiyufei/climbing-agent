import Taro from '@tarojs/taro'

export interface KeyValueStore {
  get<T>(key: string): T | undefined
  set<T>(key: string, value: T): void
  remove(key: string): void
  keys(): string[]
}

export class StorageError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message)
    this.name = 'StorageError'
  }
}

/**
 * 微信小程序 / H5 统一存储。
 * 统一存 JSON 字符串；读的时候兼容历史对象。
 */
export class TaroKeyValueStore implements KeyValueStore {
  get<T>(key: string): T | undefined {
    try {
      const raw = Taro.getStorageSync(key)
      if (raw === '' || raw == null) return undefined
      if (typeof raw === 'string') {
        try {
          return JSON.parse(raw) as T
        } catch {
          return raw as unknown as T
        }
      }
      return raw as T
    } catch (error) {
      throw new StorageError(`读取本地数据失败：${key}`, error)
    }
  }

  set<T>(key: string, value: T): void {
    try {
      Taro.setStorageSync(key, JSON.stringify(value))
    } catch (error) {
      throw new StorageError(
        '本地存储写入失败，可能是空间已满。请在设置页导出数据后清理旧版本。',
        error,
      )
    }
  }

  remove(key: string): void {
    try {
      Taro.removeStorageSync(key)
    } catch (error) {
      throw new StorageError(`删除本地数据失败：${key}`, error)
    }
  }

  keys(): string[] {
    try {
      return Taro.getStorageInfoSync().keys ?? []
    } catch {
      return []
    }
  }
}
