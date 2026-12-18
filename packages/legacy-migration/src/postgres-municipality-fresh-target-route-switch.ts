import {
  inspectMunicipalityDatabaseFreshTargetActivation,
  inspectMunicipalityDatabaseFreshTargetWriteOpen,
  switchMunicipalityDatabaseFreshTarget,
} from '@dosvit/database/database-fresh-target-switch'
import type { PlatformAdministrationMutation } from '@dosvit/database/platform-administration'
import type { Client, ClientConfig } from 'pg'

import type {
  MunicipalityFreshTargetRouteSwitch,
  MunicipalityFreshTargetWriteOpener,
} from './municipality-blue-green-activation'

export type PostgresMunicipalityFreshTargetRouteSwitchOptions = {
  readonly platform: ClientConfig
  readonly candidateAdmin: ClientConfig
  /** The connected session owned by attemptLease.withImportAttempt. */
  readonly activationPlatformClient: Client
  /** Stable, persisted IDs/timestamps; retries must reuse these exact values. */
  readonly activationMutation: PlatformAdministrationMutation
  readonly writeOpenMutation: PlatformAdministrationMutation
  readonly now?: () => Date
}

const rejectImpossibleResult = (operation: string): never => {
  throw new Error(
    `Fresh-target database switch returned an impossible ${operation} result`,
  )
}

/**
 * Concrete adapter that keeps activation on the operator's continuous lease
 * session, while write-open recovery uses immutable platform audit inspection.
 */
export const createPostgresMunicipalityFreshTargetRouteSwitch = (
  options: PostgresMunicipalityFreshTargetRouteSwitchOptions,
): MunicipalityFreshTargetRouteSwitch & MunicipalityFreshTargetWriteOpener => ({
  inspectActivation: async (input) =>
    inspectMunicipalityDatabaseFreshTargetActivation({
      platform: options.platform,
      candidateAdmin: options.candidateAdmin,
      input: {
        operation: 'activate',
        ...input,
        evidence: {
          ...input.evidence,
          writeOpenApprovalKeys: [...input.evidence.writeOpenApprovalKeys],
        },
      },
    }),
  activate: async (input) => {
    const result = await switchMunicipalityDatabaseFreshTarget({
      platform: options.platform,
      platformClient: options.activationPlatformClient,
      candidateAdmin: options.candidateAdmin,
      input: {
        operation: 'activate',
        ...input,
        evidence: {
          ...input.evidence,
          writeOpenApprovalKeys: [...input.evidence.writeOpenApprovalKeys],
        },
      },
      mutation: options.activationMutation,
      ...(options.now ? { now: options.now } : {}),
    })
    if (!('evidenceDigest' in result)) return result
    if (result.kind !== 'activated' && result.kind !== 'unchanged') {
      return rejectImpossibleResult('activation')
    }
    return {
      kind: result.kind,
      evidenceDigest: result.evidenceDigest,
      routeUpdatedAt: result.routeUpdatedAt,
      previewReadinessChecksum: result.previewReadinessChecksum,
      liveIdentityReconciliationChecksum:
        result.liveIdentityReconciliationChecksum,
      candidateImportRoleSealChecksum: result.candidateImportRoleSealChecksum,
      candidateImportRoleSealReceiptChecksum:
        result.candidateImportRoleSealReceiptChecksum,
      rollbackRoute: result.rollbackRoute,
    }
  },
  inspectWritesOpen: async (input) =>
    inspectMunicipalityDatabaseFreshTargetWriteOpen({
      platform: options.platform,
      candidateAdmin: options.candidateAdmin,
      input,
    }),
  openWrites: async (input) => {
    const result = await switchMunicipalityDatabaseFreshTarget({
      platform: options.platform,
      candidateAdmin: options.candidateAdmin,
      input: {
        operation: 'open-writes',
        ...input,
        approvals: input.approvals.map((approval) => ({
          ...approval,
          payload: { ...approval.payload },
        })),
      },
      mutation: options.writeOpenMutation,
      ...(options.now ? { now: options.now } : {}),
    })
    if (!('evidenceDigest' in result)) return result
    if (result.kind !== 'writes-opened' && result.kind !== 'unchanged') {
      return rejectImpossibleResult('write-open')
    }
    return {
      kind: result.kind,
      evidenceDigest: result.evidenceDigest,
      routeUpdatedAt: result.routeUpdatedAt,
      rollbackRoute: result.rollbackRoute,
    }
  },
})
