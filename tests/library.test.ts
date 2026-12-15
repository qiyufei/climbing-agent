import { describe, expect, it } from 'vitest'
import { EXERCISES } from '@/core/library/exercises'
import { FAMILIES, PAIN_SUBSTITUTIONS } from '@/core/library/families'
import { lintLibrary } from '@/core/library/lint'
import { LIBRARY_META } from '@/core/library/meta'
import { queryExercises } from '@/core/library/query'

describe('动作库', () => {
  it('72 条动作（60 条 CRUX + 12 条自重补充）全部通过 schema 与库级 lint', () => {
    const result = lintLibrary()
    expect(result.errors).toEqual([])
    expect(result.ok).toBe(true)
    expect(EXERCISES).toHaveLength(LIBRARY_META.total)
  })

  it('名称不含 Hollow hold / 空心支撑', () => {
    expect(EXERCISES.some((exercise) => /hollow|空心/i.test(exercise.name))).toBe(false)
  })

  it('类别分布符合 CRUX 动作库', () => {
    const byCategory = EXERCISES.reduce<Record<string, number>>((acc, item) => {
      acc[item.category] = (acc[item.category] ?? 0) + 1
      return acc
    }, {})
    expect(byCategory).toEqual(LIBRARY_META.categories)
  })

  it('family 覆盖全部动作，且每个疼痛部位都有至少 2 条退路', () => {
    const covered = new Set(FAMILIES.flatMap((family) => family.exerciseIds))
    expect(covered.size).toBe(EXERCISES.length)
    for (const [pain, ids] of Object.entries(PAIN_SUBSTITUTIONS)) {
      expect(ids.length, pain).toBeGreaterThanOrEqual(2)
    }
  })

  it('按器械/疼痛/关键词查询', () => {
    const bodyweight = queryExercises({ equipment: ['none'], limit: 100 })
    expect(bodyweight.length).toBeGreaterThan(10)
    expect(bodyweight.every((item) => item.equipment.length === 1 && item.equipment[0] === 'none')).toBe(true)

    const shoulderSafe = queryExercises({ painArea: 'shoulder', limit: 100 })
    expect(shoulderSafe.every((item) => !item.avoidIf.includes('shoulder'))).toBe(true)
    expect(shoulderSafe.length).toBeGreaterThan(20)

    const hang = queryExercises({ keyword: '悬挂', limit: 100 })
    expect(hang.length).toBeGreaterThan(0)

    const hook = queryExercises({ keyword: '挂脚', limit: 100 })
    expect(hook.map((item) => item.name)).toEqual(
      expect.arrayContaining(['脚跟勾', '脚尖勾']),
    )
  })

  it('动作不编造视频 URL', () => {
    for (const exercise of EXERCISES) {
      for (const media of exercise.media) {
        expect(media.url).toMatch(/^https?:\/\//)
      }
    }
  })
})
