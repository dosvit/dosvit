import type { Client } from 'pg'

import { createDeterministicTargetId } from '../migration-identity'
import {
  assertPostgresTerritorialUnits,
  readPostgresFeatureEnabled,
} from '../postgres-platform-runtime'
import type { JobsApplyRuntimeFactoryInput } from './jobs-migration'
import {
  assertJobsTenantIdentity,
  assertPostgresJobsReferences,
  createPostgresJobsInspector,
  createPostgresJobsTarget,
} from './postgres-jobs-target'

export const createPostgresJobsApplyRuntime = (input: {
  readonly tenantClient: Client
  readonly platformClient: Client
  readonly runtime: JobsApplyRuntimeFactoryInput
}) => {
  const { manifest, plan, objectTransfer } = input.runtime
  const readFeatureEnabled = () =>
    readPostgresFeatureEnabled(input.platformClient, {
      municipalityId: manifest.municipalityId,
      featureKey: 'jobs',
    })
  const auditEventId = createDeterministicTargetId(manifest, {
    entityType: 'jobs-migration-audit',
    legacyId: 'completed',
  })
  return {
    assertMunicipality: ({ municipalityId }: { municipalityId: string }) =>
      assertJobsTenantIdentity(input.tenantClient, municipalityId),
    assertFeatureAssignment: async (assignment: {
      readonly municipalityId: string
      readonly expectedEnabled: boolean
    }) => {
      if ((await readFeatureEnabled()) !== assignment.expectedEnabled) {
        throw new Error('Jobs feature state differs from the platform database')
      }
    },
    assertReferences: (references: {
      readonly municipalityId: string
      readonly references: Parameters<
        typeof assertPostgresJobsReferences
      >[1]['references']
    }) =>
      assertPostgresJobsReferences(input.tenantClient, {
        ...references,
        verifyTerritorialReferences: ({ municipalityId, territorialUnitIds }) =>
          assertPostgresTerritorialUnits(input.platformClient, {
            municipalityId,
            territorialUnitIds,
          }),
      }),
    target: createPostgresJobsTarget(input.tenantClient, {
      auditEventId,
      auditOccurredAt: input.runtime.capturedAt,
      featureEnabled: plan.featureEnabled,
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
    inspector: createPostgresJobsInspector(input.tenantClient, {
      auditEventId,
      readFeatureEnabled,
      // Legacy import never publishes directly to Meilisearch. The checked-in
      // migration contract requires that no public search identities appear.
      readPublicSearchObjectIds: async () => [],
    }),
  }
}
