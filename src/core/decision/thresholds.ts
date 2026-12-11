import { POLICY_VERSION } from '../constants'

export interface ThresholdSpec {
  id: string
  value: number
  window: string
  source: string
  confidence: 'low' | 'medium' | 'high'
  policyVersion: string
  frozen: boolean
  changeCondition: string
}

const make = (
  id: string,
  value: number,
  window: string,
  options: Partial<ThresholdSpec> = {},
): ThresholdSpec => ({
  id,
  value,
  window,
  source: 'literature+public_program+expert_interview',
  confidence: 'medium',
  policyVersion: POLICY_VERSION,
  frozen: false,
  changeCondition: 'n>=50 users, calibration error > 0.1',
  ...options,
})

export const THRESHOLDS = {
  safetyPainEscalate: make('safety_pain_escalate', 7, 'latest_checkin', {
    source: 'medical_consensus',
    confidence: 'high',
    frozen: true,
    changeCondition: 'never（安全阈值冻结）',
  }),
  safetyPainDeload: make('safety_pain_deload', 4, 'latest_checkin', {
    source: 'medical_consensus+literature',
    confidence: 'high',
    frozen: true,
    changeCondition: 'never（安全阈值冻结）',
  }),
  adherenceHold: make('adherence_hold', 0.6, '14d', {
    source: 'literature+expert_interview',
  }),
  sleepLow: make('sleep_low', 6, '5d'),
  sleepLowDays: make('sleep_low_days', 5, '7d'),
  rpeHigh: make('rpe_high', 8.5, '2_sessions'),
  adherenceGood: make('adherence_good', 0.8, '14d'),
  rpeGood: make('rpe_good', 7, '14d'),
  evidenceAdjust: make('evidence_adjust', 0.65, '14d'),
  evidenceHold: make('evidence_hold', 0.45, '14d'),
  increaseVolume: make('increase_volume', 0.1, 'week'),
  increaseFinger: make('increase_finger', 0.05, 'week'),
  deloadVolume: make('deload_volume', 0.4, 'week', { frozen: true }),
  deloadIntensity: make('deload_intensity', 0.65, 'week', { frozen: true }),
  rampStart: make('ramp_start', 0.8, 'post_deload'),
  maxConsecutiveIncrease: make('max_consecutive_increase', 2, 'weeks'),
  minObservationCheckins: make('min_observation_checkins', 2, 'weeks'),
  dataQualityMin: make('data_quality_min', 0.6, 'latest_checkin'),
}

export function thresholdList(): ThresholdSpec[] {
  return Object.values(THRESHOLDS)
}
