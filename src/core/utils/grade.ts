/** 把常见攀岩难度转成可比数字；无法解析返回 null */
export function parseGrade(grade?: string | null): number | null {
  if (!grade) return null
  const normalized = grade.trim().toUpperCase().replace(/\s+/g, '')

  const v = normalized.match(/^V(\d+)(?:\+|\-)?$/)
  if (v) return Number(v[1])

  const yds = normalized.match(/^5\.(\d+)([ABCD])?([+-])?$/)
  if (yds) {
    const base = Number(yds[1])
    const letter = yds[2] ? { A: 0.0, B: 0.25, C: 0.5, D: 0.75 }[yds[2]] ?? 0 : 0
    const sign = yds[3] === '+' ? 0.1 : yds[3] === '-' ? -0.1 : 0
    return base + letter + sign
  }

  const font = normalized.match(/^(\d)([ABC])(\+)?$/)
  if (font) {
    const base = Number(font[1])
    const letter = { A: 0, B: 0.33, C: 0.66 }[font[2]] ?? 0
    return base + letter + (font[3] ? 0.1 : 0)
  }

  return null
}

export function gradeDelta(current?: string | null, baseline?: string | null): number | null {
  const a = parseGrade(current)
  const b = parseGrade(baseline)
  if (a == null || b == null) return null
  return a - b
}
