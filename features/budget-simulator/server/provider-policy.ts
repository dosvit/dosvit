import type { BudgetSimulatorPresentation } from '@dosvit/contracts/budget-simulator'

import { budgetSimulatorFeatureDefinition } from '../definition'

export const resolveBudgetSimulatorPresentation = (
  providerPath: string | null,
): BudgetSimulatorPresentation => {
  if (providerPath === null) {
    return {
      status: 'unconfigured',
      providerHost: budgetSimulatorFeatureDefinition.provider.host,
      externalUrl: null,
      embedUrl: null,
      embedAllowed: false,
    }
  }

  const url = new URL(
    `/${providerPath}/`,
    budgetSimulatorFeatureDefinition.provider.origin,
  )
  return {
    status: 'external-link-only',
    providerHost: budgetSimulatorFeatureDefinition.provider.host,
    externalUrl: url.toString(),
    embedUrl: null,
    embedAllowed: false,
    reason: 'provider-unverified',
  }
}
