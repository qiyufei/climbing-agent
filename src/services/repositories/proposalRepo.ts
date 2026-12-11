import { PendingProposalSchema, type PendingProposal } from '../../core/domain/schema'
import type { KeyValueStore } from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

export class ProposalRepo {
  constructor(private readonly store: KeyValueStore) {}

  getPending(): PendingProposal | undefined {
    const raw = this.store.get<unknown>(STORAGE_KEYS.pendingProposal)
    if (!raw) return undefined
    const parsed = PendingProposalSchema.safeParse(raw)
    return parsed.success ? parsed.data : undefined
  }

  save(proposal: PendingProposal): PendingProposal {
    const parsed = PendingProposalSchema.parse(proposal)
    this.store.set(STORAGE_KEYS.pendingProposal, parsed)
    return parsed
  }

  clear(): void {
    this.store.remove(STORAGE_KEYS.pendingProposal)
  }
}
