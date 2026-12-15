import type { Checkin } from '../domain/schema'
import type { DecisionRecord } from './types'

/**
 * 决策是否仍然对应当前这一版打卡。
 * 旧数据没有 checkinUpdatedAt 时视为过期，会重新评估一次。
 */
export function isDecisionFresh(record: DecisionRecord, checkin: Checkin): boolean {
  return Boolean(record.checkinUpdatedAt) && record.checkinUpdatedAt === checkin.submittedAt
}
