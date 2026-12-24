import { describe, expect, it } from 'vitest'
import { buildAcquisitionUpdate, resolveAcquisitionType } from './acquisition'

describe('resolveAcquisitionType', () => {
  it('tells a direct patient from one nobody recorded', () => {
    expect(resolveAcquisitionType({ acquisition_type: 'direct' })).toBe('direct')
    expect(resolveAcquisitionType({})).toBeNull()
    expect(resolveAcquisitionType({ campaign_id: '', platform_id: null })).toBeNull()
  })

  it('reads older records from their detail', () => {
    expect(resolveAcquisitionType({ campaign_id: 'c' })).toBe('campaign')
    expect(resolveAcquisitionType({ referred_by_patient_id: 'p' })).toBe('referral')
    expect(resolveAcquisitionType({ platform_id: 'x' })).toBe('organic')
    expect(resolveAcquisitionType({ campaign_id: 'c', referred_by_patient_id: 'p' })).toBe('campaign')
    expect(resolveAcquisitionType({ acquisition_type: 'nope', platform_id: 'x' })).toBe('organic')
  })
})

describe('buildAcquisitionUpdate', () => {
  it('saves the platform of an organic patient', () => {
    expect(buildAcquisitionUpdate({ acquisition_type: 'organic', platform_id: 'fb' })).toEqual({
      acquisition_type: 'organic',
      platform_id: 'fb',
      campaign_id: null,
      referred_by_patient_id: null,
    })
  })

  it('clears the previous origin when it changes', () => {
    expect(
      buildAcquisitionUpdate({ acquisition_type: 'referral', referred_by_patient_id: 'p', campaign_id: 'old' })
    ).toMatchObject({ referred_by_patient_id: 'p', campaign_id: null, platform_id: null })
    expect(buildAcquisitionUpdate({ acquisition_type: 'direct', campaign_id: 'old' })).toEqual({
      acquisition_type: 'direct',
      campaign_id: null,
      referred_by_patient_id: null,
      platform_id: null,
    })
  })

  it('changes nothing when the request does not talk about the origin', () => {
    expect(buildAcquisitionUpdate({})).toEqual({})
    expect(
      buildAcquisitionUpdate({ acquisition_type: '', campaign_id: '', referred_by_patient_id: '', platform_id: '' })
    ).toEqual({})
  })

  it('takes the origin away when that is what was asked', () => {
    expect(buildAcquisitionUpdate({ acquisition_type: null })).toEqual({
      acquisition_type: null,
      campaign_id: null,
      referred_by_patient_id: null,
      platform_id: null,
    })
    // An older record sent back whole still says where the patient came from
    expect(buildAcquisitionUpdate({ acquisition_type: null, campaign_id: 'c' })).toEqual({
      acquisition_type: 'campaign',
      campaign_id: 'c',
    })
  })

  it('never clears data for clients that do not send the type', () => {
    expect(buildAcquisitionUpdate({ campaign_id: 'c' })).toEqual({ campaign_id: 'c', acquisition_type: 'campaign' })
    expect(buildAcquisitionUpdate({ campaign_id: 'c', referred_by_patient_id: 'p' })).toEqual({
      campaign_id: 'c',
      referred_by_patient_id: 'p',
    })
  })

  it('lets an invalid type reach validation', () => {
    expect(buildAcquisitionUpdate({ acquisition_type: 'tv', campaign_id: 'c' })).toEqual({ acquisition_type: 'tv' })
  })
})
