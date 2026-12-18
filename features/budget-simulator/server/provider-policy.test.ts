import { describe, expect, it } from 'vitest'

import { budgetSimulatorFeatureDefinition } from '../definition'
import { resolveBudgetSimulatorPresentation } from './provider-policy'

describe('Budget Simulator provider policy', () => {
  it('builds only the fixed HTTPS provider origin', () => {
    expect(resolveBudgetSimulatorPresentation('fictional-test')).toEqual({
      status: 'external-link-only',
      providerHost: 'simulator.cost.ua',
      externalUrl: 'https://simulator.cost.ua/fictional-test/',
      embedUrl: null,
      embedAllowed: false,
      reason: 'provider-unverified',
    })
  })

  it('keeps an unconfigured municipality inside DOSVIT', () => {
    expect(resolveBudgetSimulatorPresentation(null)).toEqual({
      status: 'unconfigured',
      providerHost: 'simulator.cost.ua',
      externalUrl: null,
      embedUrl: null,
      embedAllowed: false,
    })
  })

  it('keeps framing denied at the compiled feature boundary', () => {
    expect(budgetSimulatorFeatureDefinition.provider).toMatchObject({
      origin: 'https://simulator.cost.ua',
      embedding: 'external-link-only',
      contentSecurityPolicy: "frame-src 'none'; child-src 'none'",
    })
  })
})
