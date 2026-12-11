let counter = 0

/** 不依赖 crypto 的本地 ID，足够 demo 使用 */
export function newId(prefix = 'id'): string {
  counter = (counter + 1) % 100000
  const time = Date.now().toString(36)
  const rand = Math.random().toString(36).slice(2, 8)
  return `${prefix}_${time}${counter.toString(36)}${rand}`
}
