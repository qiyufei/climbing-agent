import type { KeyValueStore } from './storage'

/** 测试与 Node 脚本用的内存存储 */
export class MemoryKeyValueStore implements KeyValueStore {
  private data = new Map<string, string>()

  get<T>(key: string): T | undefined {
    const raw = this.data.get(key)
    if (raw == null) return undefined
    try {
      return JSON.parse(raw) as T
    } catch {
      return raw as unknown as T
    }
  }

  set<T>(key: string, value: T): void {
    this.data.set(key, JSON.stringify(value))
  }

  remove(key: string): void {
    this.data.delete(key)
  }

  keys(): string[] {
    return [...this.data.keys()]
  }
}
