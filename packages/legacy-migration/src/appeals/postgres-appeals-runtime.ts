import type { Client } from 'pg'

import { createDeterministicTargetId } from '../migration-identity'
import {
  type PlatformLegacyRedirectPlan,
  syncPlatformLegacyRedirects,
} from '../platform-legacy-redirects'
import { createPostgresAppealsPublicRoutesReader } from '../postgres-feature-runtime'
import { readPostgresFeatureEnabled } from '../postgres-platform-runtime'
import type { AppealsApplyRuntimeFactoryInput } from './appeals-migration'
import {
  assertAppealsTenantIdentity,
  createPostgresAppealsInspector,
  createPostgresAppealsTarget,
} from './postgres-appeals-target'

export const createPostgresAppealsApplyRuntime = (input: {
  readonly tenantClient: Client
  readonly platformClient: Client
  readonly runtime: AppealsApplyRuntimeFactoryInput
}) => {
  const { manifest, plan, objectTransfer } = input.runtime
  const readFeatureEnabled = () =>
    readPostgresFeatureEnabled(input.platformClient, {
      municipalityId: manifest.municipalityId,
      featureKey: 'appeals',
    })
  const readPublicRoutes = createPostgresAppealsPublicRoutesReader({
    tenantClient: input.tenantClient,
    platformClient: input.platformClient,
    municipalityId: manifest.municipalityId,
  })
  return {
    assertMunicipality: ({ municipalityId }: { municipalityId: string }) =>
      assertAppealsTenantIdentity(input.tenantClient, municipalityId),
    target: createPostgresAppealsTarget(input.tenantClient, {
      auditEventId: createDeterministicTargetId(manifest, {
        entityType: 'appeals-migration-audit',
        legacyId: 'completed',
      }),
      auditOccurredAt: input.runtime.capturedAt,
      featureEnabled: plan.featureEnabled,
      publicRoutes: plan.publicRoutes,
      verifyStoredObject: async ({ targetId, value }) => {
        const object = plan.objects.find(
          ({ target }) => target.objectId === targetId,
        )
        if (!object || !objectTransfer) return false
        const stat = await objectTransfer.copier.inspect(object.target)
        return (
          stat?.byteSize === value.sizeBytes && stat.sha256 === value.sha256
        )
      },
    }),
    inspector: createPostgresAppealsInspector(input.tenantClient, {
      readFeatureEnabled,
      readPublicRoutes,
    }),
    platformLegacyRedirectWriter: (
      redirects: readonly PlatformLegacyRedirectPlan[],
    ) => syncPlatformLegacyRedirects(input.platformClient, redirects),
  }
}
