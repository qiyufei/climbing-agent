import { SettingsSchema, type Settings } from '../../core/domain/schema'
import { BUILD_BFF_URL, BUILD_LLM_CONFIG } from '../../config/llm'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

function defaultSettings(): Settings {
  return SettingsSchema.parse({
    llm: { ...BUILD_LLM_CONFIG },
    bffUrl: BUILD_BFF_URL,
    disclaimerAccepted: false,
  })
}

export class SettingsRepo {
  constructor(private readonly store: KeyValueStore) {}

  get(): Settings {
    const raw = this.store.get<unknown>(STORAGE_KEYS.settings)
    const defaults = defaultSettings()
    if (!raw) return defaults
    const parsed = SettingsSchema.safeParse(raw)
    if (!parsed.success) return defaults
    return {
      ...defaults,
      ...parsed.data,
      llm: { ...defaults.llm, ...parsed.data.llm },
    }
  }

  save(settings: Settings): Settings {
    const parsed = SettingsSchema.parse(settings)
    this.store.set(STORAGE_KEYS.settings, parsed)
    return parsed
  }

  reset(): Settings {
    this.store.remove(STORAGE_KEYS.settings)
    return defaultSettings()
  }
}
