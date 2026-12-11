import type {
  Checkin,
  EvidenceItem,
  PainArea,
  PainNature,
  Profile,
} from '../domain/schema'
import { clamp, roundTo } from '../utils/rng'
import { PAIN_AREA_LABELS } from '../constants'
import { gradeDelta } from '../utils/grade'

export interface AggregatedSignals {
  checkins: Checkin[]
  adherence: number
  painMax: number
  painLocation: PainArea
  painNature: PainNature[]
  avgRpe: number
  sleepHours: number
  lowSleepDays: number
  sRpe: number
  performanceScore: number
  hasPerformanceData: boolean
  dataQuality: number
  missingSignals: string[]
  weeks: number
}

export interface LoadResponse {
  score: number
  trend: 'down' | 'flat' | 'up' | 'unknown'
}

function mean(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function latestNonNonePain(checkins: Checkin[]): PainArea {
  for (let i = checkins.length - 1; i >= 0; i--) {
    if (checkins[i].painLocation !== 'none') return checkins[i].painLocation
  }
  return 'none'
}

export function aggregateCheckins(
  checkinsInput: Checkin[],
  profile: Profile,
  window = 2,
): AggregatedSignals {
  const checkins = [...checkinsInput].sort((a, b) => a.weekStart.localeCompare(b.weekStart)).slice(-window)
  const planned = checkins.reduce((sum, item) => sum + item.plannedSessions, 0)
  const completed = checkins.reduce((sum, item) => sum + item.completedSessions, 0)
  const adherence = planned > 0 ? completed / planned : 0
  const avgRpe = mean(checkins.map((item) => item.avgRpe))
  const painMax = checkins.reduce((max, item) => Math.max(max, item.painMax), 0)
  const painNature = [...new Set(checkins.flatMap((item) => item.painNature))]
  const sleepHours = mean(checkins.map((item) => item.sleepHours))
  const lowSleepDays = checkins.reduce((max, item) => Math.max(max, item.lowSleepDays), 0)
  const sRpe = mean(checkins.map((item) => profile.sessionMinutes * item.avgRpe))
  const dataQuality = mean(checkins.map((item) => item.dataQuality))

  const baselineGrade = profile.goal === 'boulder' ? profile.boulderGrade : profile.routeGrade
  const latestWithGrade = [...checkins].reverse().find((item) => item.maxGrade)
  const delta = latestWithGrade
    ? gradeDelta(latestWithGrade.maxGrade, baselineGrade)
    : null
  const hasPerformanceData = delta != null
  const performanceScore = hasPerformanceData ? (delta! >= 0 ? 1 : 0) : 0.5

  const missingSignals: string[] = []
  if (planned <= 0) missingSignals.push('adherence')
  if (!checkins.some((item) => item.avgRpe > 0)) missingSignals.push('rpe')
  if (!checkins.some((item) => item.sleepHours > 0)) missingSignals.push('sleep')
  if (painMax > 0 && latestNonNonePain(checkins) === 'none') missingSignals.push('pain_location')
  if (!hasPerformanceData) missingSignals.push('performance')

  return {
    checkins,
    adherence: roundTo(adherence, 3),
    painMax,
    painLocation: latestNonNonePain(checkins),
    painNature,
    avgRpe: roundTo(avgRpe, 2),
    sleepHours: roundTo(sleepHours, 2),
    lowSleepDays,
    sRpe: Math.round(sRpe),
    performanceScore,
    hasPerformanceData,
    dataQuality: roundTo(dataQuality, 2),
    missingSignals,
    weeks: checkins.length,
  }
}

export function computeLoadResponse(checkins: Checkin[], profile: Profile): LoadResponse {
  if (checkins.length < 2) return { score: 0.5, trend: 'unknown' }
  const sorted = [...checkins].sort((a, b) => a.weekStart.localeCompare(b.weekStart))
  const latest = sorted[sorted.length - 1]
  const previous = sorted[sorted.length - 2]
  const latestSrpe = profile.sessionMinutes * latest.avgRpe
  const previousSrpe = profile.sessionMinutes * previous.avgRpe
  const latestAdherence =
    latest.plannedSessions > 0 ? latest.completedSessions / latest.plannedSessions : 0
  const change = previousSrpe > 0 ? (latestSrpe - previousSrpe) / previousSrpe : 0

  if (change < -0.05) return { score: 1, trend: 'down' }
  if (Math.abs(change) <= 0.05) return { score: latestAdherence >= 0.8 ? 1 : 0.5, trend: 'flat' }
  if (change <= 0.1) return { score: 0.5, trend: 'up' }
  return { score: 0, trend: 'up' }
}

export function evidenceScore(signals: AggregatedSignals, loadResponse: LoadResponse): number {
  const adherenceScore = clamp((signals.adherence - 0.5) / 0.5, 0, 1)
  const painScore = 1 - clamp(signals.painMax / 10, 0, 1)
  const sleepScore = clamp((signals.sleepHours - 5) / 3, 0, 1)
  const total =
    0.35 * adherenceScore +
    0.25 * painScore +
    0.2 * loadResponse.score +
    0.1 * sleepScore +
    0.1 * signals.performanceScore
  return roundTo(total, 3)
}

export function buildEvidenceItems(
  signals: AggregatedSignals,
  loadResponse: LoadResponse,
): EvidenceItem[] {
  return [
    {
      signal: 'adherence',
      value: signals.adherence,
      display: `完成度 ${Math.round(signals.adherence * 100)}%`,
      window: '2w',
      quality: 'high',
    },
    {
      signal: 'pain',
      value: signals.painMax,
      display: `疼痛 ${signals.painMax}/10${signals.painLocation !== 'none' ? `（${PAIN_AREA_LABELS[signals.painLocation]}）` : ''}`,
      window: '2w',
      quality: 'medium',
    },
    {
      signal: 'srpe',
      value: signals.sRpe,
      display: `训练负荷 ${signals.sRpe}（${loadResponse.trend === 'down' ? '下降' : loadResponse.trend === 'up' ? '上升' : loadResponse.trend === 'flat' ? '持平' : '数据不足'}）`,
      window: '2w',
      quality: 'medium',
    },
    {
      signal: 'sleep',
      value: signals.sleepHours,
      display: `睡眠 ${signals.sleepHours}h`,
      window: '2w',
      quality: 'medium',
    },
    {
      signal: 'performance',
      value: signals.performanceScore,
      display: signals.hasPerformanceData ? '表现不低于基线' : '表现数据缺失',
      window: '2w',
      quality: signals.hasPerformanceData ? 'medium' : 'low',
    },
  ]
}
