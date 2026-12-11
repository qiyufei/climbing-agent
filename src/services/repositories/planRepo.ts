import {
  PlanIndexSchema,
  PlanVersionSchema,
  type Plan,
  type PlanIndex,
  type PlanVersion,
  type PlanVersionMeta,
} from '../../core/domain/schema'
import { MAX_PLAN_VERSIONS } from '../../core/constants'
import type { KeyValueStore } from '../storage'
import { planVersionKey, STORAGE_KEYS } from '../storageKeys'

export class PlanRepo {
  constructor(private readonly store: KeyValueStore) {}

  getIndex(): PlanIndex | undefined {
    const raw = this.store.get<unknown>(STORAGE_KEYS.planIndex)
    if (!raw) return undefined
    const parsed = PlanIndexSchema.safeParse(raw)
    return parsed.success ? parsed.data : undefined
  }

  getVersion(version: number): PlanVersion | undefined {
    const raw = this.store.get<unknown>(planVersionKey(version))
    if (!raw) return undefined
    const parsed = PlanVersionSchema.safeParse(raw)
    return parsed.success ? parsed.data : undefined
  }

  getCurrent(): PlanVersion | undefined {
    const index = this.getIndex()
    if (!index) return undefined
    return this.getVersion(index.current)
  }

  listVersions(): PlanVersionMeta[] {
    const index = this.getIndex()
    if (!index) return []
    return [...index.versions].sort((a, b) => a.version - b.version)
  }

  listFullVersions(): PlanVersion[] {
    return this.listVersions()
      .map((meta) => this.getVersion(meta.version))
      .filter((version): version is PlanVersion => Boolean(version))
  }

  saveVersion(plan: Plan, meta: Partial<PlanVersionMeta> = {}): PlanVersion {
    const version = PlanVersionSchema.parse({
      ...meta,
      version: plan.version,
      plan,
      createdAt: meta.createdAt ?? new Date().toISOString(),
    })
    this.store.set(planVersionKey(version.version), version)

    const index = this.getIndex() ?? { current: plan.version, versions: [] }
    index.current = plan.version
    index.versions = index.versions.filter((item) => item.version !== version.version)
    index.versions.push({
      version: version.version,
      baseVersion: version.baseVersion,
      decisionId: version.decisionId,
      sourceWeek: version.sourceWeek,
      action: version.action,
      note: version.note,
      createdAt: version.createdAt,
    })
    index.versions.sort((a, b) => a.version - b.version)

    while (index.versions.length > MAX_PLAN_VERSIONS) {
      const candidate = index.versions.find((item) => item.version !== index.current)
      if (!candidate) break
      this.store.remove(planVersionKey(candidate.version))
      index.versions = index.versions.filter((item) => item.version !== candidate.version)
    }

    this.store.set(STORAGE_KEYS.planIndex, index)
    return version
  }

  setCurrent(version: number): void {
    const index = this.getIndex()
    if (!index || !index.versions.some((item) => item.version === version)) return
    this.store.set(STORAGE_KEYS.planIndex, { ...index, current: version })
  }

  rollback(targetVersion: number, now = new Date().toISOString()): PlanVersion | undefined {
    const target = this.getVersion(targetVersion)
    const current = this.getCurrent()
    if (!target) return undefined
    const nextVersion = (current?.version ?? target.version) + 1
    const plan: Plan = {
      ...target.plan,
      version: nextVersion,
      planId: `p_${target.plan.profileHash.slice(0, 8)}_v${nextVersion}`,
      generatedAt: now,
      warnings: [
        ...target.plan.warnings,
        {
          code: 'rollback',
          message: `回滚自 v${targetVersion}`,
          severity: 'info',
        },
      ],
    }
    return this.saveVersion(plan, {
      baseVersion: targetVersion,
      action: 'rollback',
      note: `回滚自 v${targetVersion}`,
      createdAt: now,
    })
  }

  clear(): void {
    const index = this.getIndex()
    if (index) {
      for (const meta of index.versions) this.store.remove(planVersionKey(meta.version))
    }
    this.store.remove(STORAGE_KEYS.planIndex)
  }
}
