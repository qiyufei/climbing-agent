import type { KeyValueStore } from '../storage'
import { CheckinRepo } from './checkinRepo'
import { ConversationRepo } from './conversationRepo'
import { DecisionRepo } from './decisionRepo'
import { MemoryRepo } from './memoryRepo'
import { PlanRepo } from './planRepo'
import { ProfileRepo } from './profileRepo'
import { ProposalRepo } from './proposalRepo'
import { SettingsRepo } from './settingsRepo'

export interface Repositories {
  profile: ProfileRepo
  plans: PlanRepo
  checkins: CheckinRepo
  decisions: DecisionRepo
  memory: MemoryRepo
  settings: SettingsRepo
  chat: ConversationRepo
  proposals: ProposalRepo
}

export function createRepositories(store: KeyValueStore): Repositories {
  return {
    profile: new ProfileRepo(store),
    plans: new PlanRepo(store),
    checkins: new CheckinRepo(store),
    decisions: new DecisionRepo(store),
    memory: new MemoryRepo(store),
    settings: new SettingsRepo(store),
    chat: new ConversationRepo(store),
    proposals: new ProposalRepo(store),
  }
}

export { CheckinRepo, ConversationRepo, DecisionRepo, MemoryRepo, PlanRepo, ProfileRepo, ProposalRepo, SettingsRepo }
