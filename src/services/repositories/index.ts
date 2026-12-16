import type { KeyValueStore } from '../storage'
import { CheckinRepo } from './checkinRepo'
import { ConversationRepo } from './conversationRepo'
import { ConversationStateRepo } from './conversationStateRepo'
import { DailyCheckinRepo } from './dailyCheckinRepo'
import { DecisionRepo } from './decisionRepo'
import { FeedRepo } from './feedRepo'
import { IdentityRepo } from './identityRepo'
import { ImportProposalRepo } from './importProposalRepo'
import { MemoryRepo } from './memoryRepo'
import { PlanDraftRepo } from './planDraftRepo'
import { PlanRepo } from './planRepo'
import { ProfileRepo } from './profileRepo'
import { ProposalRepo } from './proposalRepo'
import { SettingsRepo } from './settingsRepo'
import { UsageRepo } from './usageRepo'
import { UserLibraryRepo } from './userLibraryRepo'

export interface Repositories {
  identity: IdentityRepo
  profile: ProfileRepo
  plans: PlanRepo
  checkins: CheckinRepo
  dailyCheckins: DailyCheckinRepo
  decisions: DecisionRepo
  memory: MemoryRepo
  settings: SettingsRepo
  chat: ConversationRepo
  conversationState: ConversationStateRepo
  proposals: ProposalRepo
  userLibrary: UserLibraryRepo
  importProposals: ImportProposalRepo
  usage: UsageRepo
  feed: FeedRepo
  planDraft: PlanDraftRepo
}

export function createRepositories(store: KeyValueStore): Repositories {
  return {
    identity: new IdentityRepo(store),
    profile: new ProfileRepo(store),
    plans: new PlanRepo(store),
    checkins: new CheckinRepo(store),
    dailyCheckins: new DailyCheckinRepo(store),
    decisions: new DecisionRepo(store),
    memory: new MemoryRepo(store),
    settings: new SettingsRepo(store),
    chat: new ConversationRepo(store),
    conversationState: new ConversationStateRepo(store),
    proposals: new ProposalRepo(store),
    userLibrary: new UserLibraryRepo(store),
    importProposals: new ImportProposalRepo(store),
    usage: new UsageRepo(store),
    feed: new FeedRepo(store),
    planDraft: new PlanDraftRepo(store),
  }
}

export {
  CheckinRepo,
  ConversationRepo,
  ConversationStateRepo,
  DailyCheckinRepo,
  DecisionRepo,
  FeedRepo,
  IdentityRepo,
  ImportProposalRepo,
  MemoryRepo,
  PlanDraftRepo,
  PlanRepo,
  ProfileRepo,
  ProposalRepo,
  SettingsRepo,
  UsageRepo,
  UserLibraryRepo,
}
