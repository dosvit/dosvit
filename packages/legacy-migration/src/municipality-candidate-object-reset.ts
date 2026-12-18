import type { ClientConfig } from 'pg'
import { Client } from 'pg'
import { z } from 'zod'

import { checksumJson } from './canonical-json'
import type { JsonValue } from './migration-model'
import {
  checksumMunicipalityFreshTargetBundle,
  type MunicipalityFreshTargetBundle,
  parseMunicipalityFreshTargetBundle,
} from './municipality-blue-green-model'
import {
  inspectMunicipalityCandidateObjectInventory,
  type MunicipalityCandidateObjectInventory,
  type MunicipalityCandidateObjectInventoryClient,
  parseMunicipalityCandidateObjectInventory,
} from './municipality-candidate-object-inventory'
import type { MunicipalityFreshTargetAttemptLease } from './municipality-fresh-target-attempt-lease'
import { municipalityCandidateRouteReferenceQuery } from './postgres-s3-municipality-candidate-reconciler'
import type { LegacyS3BucketClient } from './s3-object-transfer'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const routeSchema = z
  .object({
    clusterKey: z.string().min(1).max(80),
    databaseName: z.string().min(1).max(63),
    databaseOwner: z.string().min(1).max(63),
    databaseRole: z.string().min(1).max(63),
  })
  .strict()

export const municipalityCandidateObjectResetAuthorizationSchema =
  z.discriminatedUnion('kind', [
    z
      .object({
        kind: z.literal('unrouted-never-activated'),
      })
      .strict(),
    z
      .object({
        kind: z.literal('linked-pre-write-rollback'),
        activationEvidenceDigest: checksumSchema,
        rollbackEvidenceDigest: checksumSchema,
      })
      .strict(),
  ])

export type MunicipalityCandidateObjectResetAuthorization = z.infer<
  typeof municipalityCandidateObjectResetAuthorizationSchema
>

export const municipalityCandidateObjectResetConfirmation = (input: {
  readonly municipalityId: string
  readonly bundleChecksum: string
  readonly inventoryChecksum: string
}): string =>
  `RESET_MUNICIPALITY_CANDIDATE_OBJECTS:${z.uuid().parse(input.municipalityId)}:${checksumSchema.parse(input.bundleChecksum)}:${checksumSchema.parse(input.inventoryChecksum)}`

export type MunicipalityCandidateObjectResetGuard = {
  readonly withVerifiedReset: <Result>(
    input: {
      readonly bundle: MunicipalityFreshTargetBundle
      readonly bundleChecksum: string
      readonly authorization: MunicipalityCandidateObjectResetAuthorization
    },
    reset: (proof: { readonly guardChecksum: string }) => Promise<Result>,
  ) => Promise<Result>
}

/**
 * Conditional deletion is mandatory: the implementation must atomically
 * refuse when the key no longer has the supplied byte size and SHA-256.
 */
export type MunicipalityCandidateObjectConditionalDeleteClient =
  MunicipalityCandidateObjectInventoryClient &
    Pick<LegacyS3BucketClient, 'head' | 'read'> & {
      /** Fails closed unless this endpoint enforces DeleteObject If-Match. */
      readonly assertConditionalDeleteSupported: (input: {
        readonly probeKey: string
        readonly signal?: AbortSignal | undefined
      }) => Promise<void>
      readonly deleteIfUnchanged: (input: {
        readonly objectKey: string
        readonly byteSize: number
        readonly sha256: string
        readonly signal?: AbortSignal | undefined
      }) => Promise<'changed' | 'deleted' | 'missing'>
    }

const asJson = (value: unknown): JsonValue => value as JsonValue

const checksum = (value: unknown): string => checksumJson(asJson(value))

const assertResetActive = (signal: AbortSignal | undefined): void => {
  if (signal?.aborted) {
    throw new Error('Municipality candidate object reset was cancelled')
  }
}

const routeWithoutRevision = (
  route: MunicipalityFreshTargetBundle['currentRoute'],
): z.infer<typeof routeSchema> => ({
  clusterKey: route.clusterKey,
  databaseName: route.databaseName,
  databaseOwner: route.databaseOwner,
  databaseRole: route.databaseRole,
})

const activationAuditSchema = z
  .object({
    bundleChecksum: checksumSchema,
    evidenceDigest: checksumSchema,
    previousRoute: routeSchema,
    destinationRoute: routeSchema,
    evidence: z.object({ targetWritesOpened: z.literal(false) }).passthrough(),
  })
  .passthrough()

const rollbackAuditSchema = z
  .object({
    bundleChecksum: checksumSchema,
    evidenceDigest: checksumSchema,
    activationEvidenceDigest: checksumSchema,
    previousRoute: routeSchema,
    destinationRoute: routeSchema,
    evidence: z.object({ targetWritesOpened: z.literal(false) }).passthrough(),
  })
  .passthrough()

export const createPostgresMunicipalityCandidateObjectResetGuard = (
  platformConfig: ClientConfig,
): MunicipalityCandidateObjectResetGuard => ({
  withVerifiedReset: async (
    { bundle, bundleChecksum, authorization },
    reset,
  ) => {
    const platform = new Client({
      ...platformConfig,
      application_name: 'dosvit-municipality-candidate-object-reset-guard',
      connectionTimeoutMillis: platformConfig.connectionTimeoutMillis ?? 5_000,
    })
    await platform.connect()
    await platform.query('begin isolation level repeatable read')
    try {
      const routeResult = await platform.query<{
        readonly clusterKey: string
        readonly databaseName: string
        readonly databaseOwner: string
        readonly databaseRole: string
        readonly status: string
        readonly updatedAt: Date
      }>({
        text: `
          select cluster_key as "clusterKey", database_name as "databaseName",
            database_owner as "databaseOwner", database_role as "databaseRole",
            status, updated_at as "updatedAt"
          from tenant_databases where municipality_id = $1 for update
        `,
        values: [bundle.municipalityId],
      })
      const route = routeResult.rows[0]
      const references = await platform.query<{ readonly count: string }>(
        municipalityCandidateRouteReferenceQuery(bundle),
      )
      if (
        !route ||
        routeResult.rows.length !== 1 ||
        route.status !== 'ready' ||
        references.rows[0]?.count !== '0' ||
        checksum(routeWithoutRevision(bundle.currentRoute)) !==
          checksum({
            clusterKey: route.clusterKey,
            databaseName: route.databaseName,
            databaseOwner: route.databaseOwner,
            databaseRole: route.databaseRole,
          })
      ) {
        throw new Error(
          'Candidate object reset requires an unrouted candidate and restored source route',
        )
      }
      const audits = await platform.query<{
        readonly action: string
        readonly details: unknown
      }>({
        text: `
          select action, details from platform_audit_events
          where municipality_id = $1 and details->>'bundleChecksum' = $2
            and action in (
              'platform.municipality.database.fresh-target-activated',
              'platform.municipality.database.fresh-target-writes-opened',
              'platform.municipality.database.fresh-target-rolled-back'
            )
          order by occurred_at, id
        `,
        values: [bundle.municipalityId, bundleChecksum],
      })
      if (authorization.kind === 'unrouted-never-activated') {
        if (
          audits.rows.length !== 0 ||
          route.updatedAt.toISOString() !== bundle.currentRoute.updatedAt
        ) {
          throw new Error(
            'Candidate object reset cannot claim never-activated after route evidence exists',
          )
        }
      } else {
        const activationRows = audits.rows.filter(
          ({ action }) =>
            action === 'platform.municipality.database.fresh-target-activated',
        )
        const rollbackRows = audits.rows.filter(
          ({ action }) =>
            action ===
            'platform.municipality.database.fresh-target-rolled-back',
        )
        const writeRows = audits.rows.filter(
          ({ action }) =>
            action ===
            'platform.municipality.database.fresh-target-writes-opened',
        )
        const activation = activationAuditSchema.safeParse(
          activationRows[0]?.details,
        )
        const rollback = rollbackAuditSchema.safeParse(rollbackRows[0]?.details)
        const expectedSource = routeWithoutRevision(bundle.currentRoute)
        if (
          activationRows.length !== 1 ||
          rollbackRows.length !== 1 ||
          writeRows.length !== 0 ||
          !activation.success ||
          !rollback.success ||
          activation.data.bundleChecksum !== bundleChecksum ||
          activation.data.evidenceDigest !==
            authorization.activationEvidenceDigest ||
          checksum(activation.data.previousRoute) !==
            checksum(expectedSource) ||
          checksum(activation.data.destinationRoute) !==
            checksum(bundle.candidateRoute) ||
          rollback.data.bundleChecksum !== bundleChecksum ||
          rollback.data.evidenceDigest !==
            authorization.rollbackEvidenceDigest ||
          rollback.data.activationEvidenceDigest !==
            authorization.activationEvidenceDigest ||
          checksum(rollback.data.previousRoute) !==
            checksum(bundle.candidateRoute) ||
          checksum(rollback.data.destinationRoute) !== checksum(expectedSource)
        ) {
          throw new Error(
            'Candidate object reset lacks an exact linked pre-write rollback',
          )
        }
      }
      const proof = {
        guardChecksum: checksum({
          kind: 'dosvit-municipality-candidate-object-reset-guard/v1',
          municipalityId: bundle.municipalityId,
          bundleChecksum,
          route: {
            clusterKey: route.clusterKey,
            databaseName: route.databaseName,
            databaseOwner: route.databaseOwner,
            databaseRole: route.databaseRole,
            updatedAt: route.updatedAt.toISOString(),
          },
          authorization,
          audits: audits.rows,
        }),
      }
      const result = await reset(proof)
      await platform.query('commit')
      return result
    } catch (error) {
      await platform.query('rollback').catch(() => undefined)
      throw error
    } finally {
      await platform.end()
    }
  },
})

const assertInventoryScope = (
  bundle: MunicipalityFreshTargetBundle,
  bundleChecksum: string,
  inventory: MunicipalityCandidateObjectInventory,
): void => {
  if (
    inventory.municipalityId !== bundle.municipalityId ||
    inventory.bundleChecksum !== bundleChecksum ||
    inventory.bucket !== bundle.objectNamespace.bucket ||
    inventory.prefix !== bundle.objectNamespace.prefix
  ) {
    throw new Error('Candidate object reset inventory targets another bundle')
  }
}

/**
 * Deletes only content-authorized keys and proves the exact prefix empty. The
 * caller must retain the parsed inventory as an immutable operator artifact;
 * the exact confirmation binds municipality, bundle, and artifact checksum.
 * An interrupted retry may observe a subset, never new or changed objects.
 */
export const resetMunicipalityCandidateObjectPrefix = async (options: {
  readonly bundle: unknown
  readonly bundleChecksum: string
  readonly inventory: unknown
  readonly confirmation: string
  readonly authorization: unknown
  readonly guard: MunicipalityCandidateObjectResetGuard
  readonly attemptLease: MunicipalityFreshTargetAttemptLease
  readonly client: MunicipalityCandidateObjectConditionalDeleteClient
  readonly limits: {
    readonly maximumBytes: number
    readonly maximumObjectBytes: number
    readonly maximumObjects: number
  }
}): Promise<{
  readonly kind: 'dosvit-municipality-candidate-object-reset/v1'
  readonly municipalityId: string
  readonly bundleChecksum: string
  readonly authorizedInventoryChecksum: string
  readonly guardChecksum: string
  readonly deletedObjectCount: number
  readonly alreadyMissingObjectCount: number
  readonly emptyInventoryChecksum: string
  readonly resetChecksum: string
}> => {
  const bundle = parseMunicipalityFreshTargetBundle(options.bundle)
  const bundleChecksum = checksumMunicipalityFreshTargetBundle(bundle)
  checksumSchema.parse(options.bundleChecksum)
  if (options.bundleChecksum !== bundleChecksum) {
    throw new Error('Candidate object reset bundle checksum drifted')
  }
  const inventory = parseMunicipalityCandidateObjectInventory(options.inventory)
  assertInventoryScope(bundle, bundleChecksum, inventory)
  const expectedConfirmation = municipalityCandidateObjectResetConfirmation({
    municipalityId: bundle.municipalityId,
    bundleChecksum,
    inventoryChecksum: inventory.inventoryChecksum,
  })
  if (options.confirmation !== expectedConfirmation) {
    throw new Error(
      'Candidate object reset lacks its exact municipality/bundle/inventory confirmation',
    )
  }
  const authorization =
    municipalityCandidateObjectResetAuthorizationSchema.parse(
      options.authorization,
    )
  const leaseInput = {
    municipalityId: bundle.municipalityId,
    bundleChecksum,
    candidateDatabaseName: bundle.candidateRoute.databaseName,
  }
  return options.attemptLease.withResetAttempt(leaseInput, (attemptSignal) =>
    options.guard.withVerifiedReset(
      { bundle, bundleChecksum, authorization },
      async (guard) => {
        assertResetActive(attemptSignal)
        checksumSchema.parse(guard.guardChecksum)
        const capabilityProbeKey = `${bundle.objectNamespace.prefix}.dosvit-reset-capability-${bundleChecksum}`
        if (
          inventory.objects.some(
            ({ objectKey }) => objectKey === capabilityProbeKey,
          )
        ) {
          throw new Error('Candidate reset inventory contains its probe key')
        }
        await options.client.assertConditionalDeleteSupported({
          probeKey: capabilityProbeKey,
          signal: attemptSignal,
        })
        assertResetActive(attemptSignal)
        const current = await inspectMunicipalityCandidateObjectInventory({
          bundle,
          bundleChecksum,
          client: options.client,
          ...options.limits,
          signal: attemptSignal,
        })
        assertResetActive(attemptSignal)
        const authorizedByKey = new Map(
          inventory.objects.map((object) => [object.objectKey, object]),
        )
        if (
          current.objects.some((object) => {
            const authorized = authorizedByKey.get(object.objectKey)
            return (
              !authorized ||
              authorized.byteSize !== object.byteSize ||
              authorized.sha256 !== object.sha256
            )
          })
        ) {
          throw new Error(
            'Candidate object prefix contains content outside its exact reset inventory',
          )
        }
        let deletedObjectCount = 0
        let alreadyMissingObjectCount =
          inventory.objects.length - current.objects.length
        for (const object of current.objects) {
          assertResetActive(attemptSignal)
          const result = await options.client.deleteIfUnchanged({
            ...object,
            signal: attemptSignal,
          })
          assertResetActive(attemptSignal)
          if (result === 'changed') {
            throw new Error(
              'Candidate object changed before conditional deletion',
            )
          }
          if (result === 'deleted') deletedObjectCount += 1
          else alreadyMissingObjectCount += 1
        }
        const empty = await inspectMunicipalityCandidateObjectInventory({
          bundle,
          bundleChecksum,
          client: options.client,
          ...options.limits,
          signal: attemptSignal,
        })
        assertResetActive(attemptSignal)
        if (empty.objects.length !== 0) {
          throw new Error('Candidate object prefix is not empty after reset')
        }
        const evidence = {
          kind: 'dosvit-municipality-candidate-object-reset/v1' as const,
          municipalityId: bundle.municipalityId,
          bundleChecksum,
          authorizedInventoryChecksum: inventory.inventoryChecksum,
          guardChecksum: guard.guardChecksum,
          deletedObjectCount,
          alreadyMissingObjectCount,
          emptyInventoryChecksum: empty.inventoryChecksum,
        }
        return { ...evidence, resetChecksum: checksum(evidence) }
      },
    ),
  )
}
