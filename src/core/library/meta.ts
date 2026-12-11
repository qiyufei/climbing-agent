import type { Category } from '../domain/schema'

export const LIBRARY_META = {
  version: '2026.12.11',
  total: 72,
  categories: {
    warmup: 10,
    technique: 17,
    strength: 36,
    endurance: 5,
    mobility: 2,
    recovery: 2,
  } satisfies Record<Category, number>,
  capabilities: {
    finger_strength: 8,
    pull_strength: 7,
    push_strength: 5,
    core_strength: 9,
    lower_body: 7,
  } as Record<string, number>,
}
