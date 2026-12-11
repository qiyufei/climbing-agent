export const STORAGE_SCHEMA_VERSION = 1

export const STORAGE_KEYS = {
  schemaVersion: 'climb.schema.version',
  profile: 'climb.profile.v1',
  settings: 'climb.settings.v1',
  planIndex: 'climb.plan.index.v1',
  planVersionPrefix: 'climb.plan.version.',
  checkins: 'climb.checkins.v1',
  decisions: 'climb.decisions.v1',
  memory: 'climb.memory.v1',
  chat: 'climb.chat.v1',
  pendingProposal: 'climb.proposal.pending.v1',
} as const

export function planVersionKey(version: number): string {
  return `${STORAGE_KEYS.planVersionPrefix}${version}`
}
