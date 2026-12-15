import { z } from 'zod'
import {
  ChatMessageSchema,
  CheckinSchema,
  DecisionSchema,
  MemorySchema,
  PlanIndexSchema,
  PlanVersionSchema,
  ProfileSchema,
  SettingsSchema,
} from '../domain/schema'

export const DecisionRecordSchema = z.object({
  weekStart: z.string(),
  decision: DecisionSchema,
  planVersionBefore: z.number().int().positive(),
  planVersionAfter: z.number().int().positive().optional(),
  outcome: z.enum(['proposed', 'applied', 'rejected', 'auto_hold']).default('proposed'),
  model: z.string().optional(),
  userNote: z.string().optional(),
  /** 本次决策所基于的打卡提交时间；打卡被修改后用于判断决策是否过期 */
  checkinUpdatedAt: z.string().optional(),
  createdAt: z.string(),
})
export type DecisionRecord = z.infer<typeof DecisionRecordSchema>

export const DataExportSchema = z.object({
  schemaVersion: z.number().int().positive().default(1),
  exportedAt: z.string(),
  profile: ProfileSchema.optional(),
  settings: SettingsSchema.optional(),
  memory: MemorySchema.optional(),
  checkins: z.array(CheckinSchema).default([]),
  decisions: z.array(DecisionRecordSchema).default([]),
  planIndex: PlanIndexSchema.optional(),
  planVersions: z.array(PlanVersionSchema).default([]),
  chat: z.array(ChatMessageSchema).default([]),
})
export type DataExport = z.infer<typeof DataExportSchema>
