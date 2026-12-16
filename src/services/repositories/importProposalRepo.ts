import { LibraryImportProposalSchema, type LibraryImportProposal } from '../../core/domain/schema'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

const MAX_PROPOSALS = 20

export class ImportProposalRepo {
  constructor(private readonly store: KeyValueStore) {}

  list(): LibraryImportProposal[] {
    const raw = this.store.get<unknown>(STORAGE_KEYS.importProposals)
    if (!raw) return []
    const parsed = LibraryImportProposalSchema.array().safeParse(raw)
    return parsed.success ? parsed.data : []
  }

  get(id: string): LibraryImportProposal | undefined {
    return this.list().find((item) => item.id === id)
  }

  save(proposal: LibraryImportProposal): LibraryImportProposal {
    const parsed = LibraryImportProposalSchema.parse(proposal)
    const all = [...this.list().filter((item) => item.id !== parsed.id), parsed].slice(-MAX_PROPOSALS)
    this.store.set(STORAGE_KEYS.importProposals, all)
    return parsed
  }

  clear(): void {
    this.store.remove(STORAGE_KEYS.importProposals)
  }
}
