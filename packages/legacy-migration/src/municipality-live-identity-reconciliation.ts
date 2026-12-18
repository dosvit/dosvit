import { dosvitOrganizationRoleApiScopes } from '@dosvit/auth-logto/access-policy'
import type { LogtoManagementPort } from '@dosvit/auth-logto/management'
import type {
  MunicipalityOrganizationRole,
  OrganizationMembershipPort,
} from '@dosvit/auth-logto/organization-membership'
import { Client, type ClientConfig } from 'pg'
import { z } from 'zod'

import { checksumJson } from './canonical-json'
import {
  checksumIdentityMigrationTargetState,
  type IdentityMigrationTargetState,
} from './identity/postgres-identity-migration-target'
import type { JsonValue } from './migration-model'
import {
  checksumMunicipalityFreshTargetBundle,
  type MunicipalityFreshTargetBundle,
  parseMunicipalityFreshTargetBundle,
} from './municipality-blue-green-model'
import type { MunicipalityRuntimeCredentialConnection } from './municipality-runtime-credential-readiness'

const checksumPattern = /^[a-f0-9]{64}$/u
const checksumSchema = z.string().regex(checksumPattern)
const postgresIdentifierSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z][a-z0-9_]*$/u)

type LiveIdentityManagementPort = Pick<
  LogtoManagementPort,
  | 'listOrganizations'
  | 'listOrganizationRoles'
  | 'listOrganizationUserIds'
  | 'listOrganizationUserRoleIds'
  | 'listResources'
>

type LiveIdentityMembershipPort = Pick<
  OrganizationMembershipPort,
  'listMembers'
>

type CandidateIdentityRow = {
  readonly id: string
  readonly municipalityId: string
  readonly logtoSubject: string
  readonly logtoOrganizationId: string
  readonly displayName: string | null
  readonly email: string | null
  readonly hasMemberProfile: boolean
  readonly hasStaffProfile: boolean
}

type CandidateMappingRow = {
  readonly mappingKey: string
  readonly scopeId: string
  readonly sourceKey: string
  readonly targetActorId: string
  readonly manifestChecksum: string
}

type IdentityCheckpointRow = {
  readonly manifestChecksum: string
  readonly revision: number
  readonly status: string
  readonly cursor: string | null
  readonly extractedRecordCount: number
  readonly loadedRecordCount: number
  readonly sourceChecksum: string
  readonly targetChecksum: string
}

type CandidateIdentitySnapshot = {
  readonly actors: readonly CandidateIdentityRow[]
  readonly mappings: readonly CandidateMappingRow[]
  readonly checkpoint: IdentityCheckpointRow
}

type IdentityProbeClient = Pick<Client, 'connect' | 'end' | 'query'>

export type MunicipalityLiveIdentityReconciliation = {
  readonly kind: 'dosvit-municipality-live-identity-reconciliation/v1'
  readonly municipalityId: string
  readonly bundleChecksum: string
  readonly completionChecksum: string
  readonly importCompletedAt: string
  readonly candidateRouteKeyChecksum: string
  readonly identityManifestChecksum: string
  readonly identityTargetChecksum: string
  readonly organizationCoordinateChecksum: string
  readonly authorizationPolicyChecksum: string
  readonly actorSetChecksum: string
  readonly memberSetChecksum: string
  readonly actorCount: number
  readonly memberCount: number
  readonly verifiedAt: string
  readonly liveIdentityReconciliationChecksum: string
}

export type MunicipalityLiveIdentityReconciler = {
  readonly verify: (input: {
    readonly bundle: unknown
    readonly completionChecksum: string
    readonly importCompletedAt: string
    readonly signal?: AbortSignal
  }) => Promise<{ readonly liveIdentityReconciliationChecksum: string }>
}

export class MunicipalityLiveIdentityReconciliationError extends Error {
  override readonly name = 'MunicipalityLiveIdentityReconciliationError'

  constructor(message: string) {
    super(message)
  }
}

const fail = (message: string): never => {
  throw new MunicipalityLiveIdentityReconciliationError(message)
}

const assertNotAborted = (signal: AbortSignal): void => {
  if (signal.aborted) {
    fail('Live identity verification was cancelled or exceeded its deadline')
  }
}

const runWithAbortSignal = async <Value>(input: {
  readonly signal: AbortSignal
  readonly operation: () => Promise<Value>
}): Promise<Value> => {
  assertNotAborted(input.signal)
  return new Promise<Value>((resolve, reject) => {
    const onAbort = (): void => {
      reject(
        new MunicipalityLiveIdentityReconciliationError(
          'Live identity verification was cancelled or exceeded its deadline',
        ),
      )
    }
    input.signal.addEventListener('abort', onAbort, { once: true })
    input
      .operation()
      .then(resolve, reject)
      .finally(() => input.signal.removeEventListener('abort', onAbort))
  })
}

const asJson = (value: unknown): JsonValue => value as JsonValue

const uniqueSorted = (values: readonly string[]): readonly string[] => {
  const sorted = [...values].sort((left, right) => left.localeCompare(right))
  if (new Set(sorted).size !== sorted.length) {
    fail('Live identity inventory contains duplicate immutable coordinates')
  }
  return sorted
}

const sameStrings = (
  left: readonly string[],
  right: readonly string[],
): boolean =>
  left.length === right.length &&
  left.every((value, index) => value === right[index])

const candidateIdentityRowSchema = z
  .object({
    id: z.uuid(),
    municipalityId: z.uuid(),
    logtoSubject: z.string().trim().min(1).max(255),
    logtoOrganizationId: z.string().trim().min(1).max(80),
    displayName: z.string().nullable(),
    email: z.email().nullable(),
    hasMemberProfile: z.boolean(),
    hasStaffProfile: z.boolean(),
  })
  .strict()

const candidateMappingRowSchema = z
  .object({
    mappingKey: z.string().min(1).max(1_000),
    scopeId: z.string().min(1).max(260),
    sourceKey: z.string().min(1).max(512),
    targetActorId: z.uuid(),
    manifestChecksum: checksumSchema,
  })
  .strict()

const checkpointRowSchema = z
  .object({
    manifestChecksum: checksumSchema,
    revision: z.number().int().positive(),
    status: z.string().min(1).max(40),
    cursor: z.string().nullable(),
    extractedRecordCount: z.number().int().nonnegative(),
    loadedRecordCount: z.number().int().nonnegative(),
    sourceChecksum: checksumSchema,
    targetChecksum: checksumSchema,
  })
  .strict()

const readCandidateIdentitySnapshot = async (input: {
  readonly client: IdentityProbeClient
  readonly bundle: MunicipalityFreshTargetBundle
  readonly maximumActors: number
}): Promise<CandidateIdentitySnapshot> => {
  const scopeId = `${input.bundle.municipalityId}/identity`
  await input.client.query('begin isolation level repeatable read read only')
  let committed = false
  try {
    const coordinate = await input.client.query<{
      readonly databaseName: string
      readonly databaseRole: string
    }>(
      'select current_database() as "databaseName", current_user as "databaseRole"',
    )
    if (
      coordinate.rows.length !== 1 ||
      coordinate.rows[0]?.databaseName !==
        input.bundle.candidateRoute.databaseName ||
      coordinate.rows[0]?.databaseRole !==
        input.bundle.candidateRoute.databaseRole
    ) {
      fail('Live identity verifier connected to an unreviewed candidate role')
    }

    const identity = await input.client.query<{
      readonly municipalityId: string
    }>(
      'select municipality_id::text as "municipalityId" from dosvit_tenant_identity',
    )
    if (
      identity.rows.length !== 1 ||
      identity.rows[0]?.municipalityId !== input.bundle.municipalityId
    ) {
      fail('Live identity verifier connected to another municipality database')
    }

    const actorsResult = await input.client.query<CandidateIdentityRow>({
      text: `select actor.id::text as "id",
                    actor.municipality_id::text as "municipalityId",
                    actor.logto_subject as "logtoSubject",
                    actor.logto_organization_id as "logtoOrganizationId",
                    actor.display_name as "displayName", actor.email,
                    (member.actor_id is not null) as "hasMemberProfile",
                    (staff.actor_id is not null) as "hasStaffProfile"
             from tenant_actors actor
             left join member_profiles member on member.actor_id = actor.id
             left join staff_profiles staff on staff.actor_id = actor.id
             order by actor.id
             limit $1`,
      values: [input.maximumActors + 1],
    })
    const mappingsResult = await input.client.query<CandidateMappingRow>({
      text: `select mapping_key as "mappingKey", scope_id as "scopeId",
                    source_key as "sourceKey",
                    target_actor_id::text as "targetActorId",
                    manifest_checksum as "manifestChecksum"
             from legacy_actor_source_mappings
             where scope_id = $1
             order by source_key
             limit $2`,
      values: [scopeId, input.maximumActors + 1],
    })
    const checkpointResult = await input.client.query<IdentityCheckpointRow>({
      text: `select manifest_checksum as "manifestChecksum", revision, status,
                    cursor, extracted_record_count as "extractedRecordCount",
                    loaded_record_count as "loadedRecordCount",
                    source_checksum as "sourceChecksum",
                    target_checksum as "targetChecksum"
             from legacy_migration_checkpoints
             where scope_id = $1`,
      values: [scopeId],
    })
    await input.client.query('commit')
    committed = true

    if (
      actorsResult.rows.length > input.maximumActors ||
      mappingsResult.rows.length > input.maximumActors
    ) {
      fail('Live identity inventory exceeds the reviewed verification bound')
    }
    const actors = z.array(candidateIdentityRowSchema).parse(actorsResult.rows)
    const mappings = z
      .array(candidateMappingRowSchema)
      .parse(mappingsResult.rows)
    const checkpoint = z
      .array(checkpointRowSchema)
      .length(1)
      .parse(checkpointResult.rows)[0]
    if (checkpoint === undefined) {
      throw new MunicipalityLiveIdentityReconciliationError(
        'Identity migration checkpoint is absent',
      )
    }
    return { actors, mappings, checkpoint }
  } catch (error) {
    if (!committed) await input.client.query('rollback').catch(() => undefined)
    throw error
  }
}

const assertCandidateSnapshot = (input: {
  readonly bundle: MunicipalityFreshTargetBundle
  readonly snapshot: CandidateIdentitySnapshot
}): void => {
  const scopeId = `${input.bundle.municipalityId}/identity`
  const actorIds = uniqueSorted(input.snapshot.actors.map(({ id }) => id))
  uniqueSorted(input.snapshot.actors.map(({ logtoSubject }) => logtoSubject))
  uniqueSorted(input.snapshot.mappings.map(({ sourceKey }) => sourceKey))
  uniqueSorted(input.snapshot.mappings.map(({ mappingKey }) => mappingKey))
  const actorIdSet = new Set(actorIds)
  if (
    input.snapshot.actors.some(
      (actor) =>
        actor.municipalityId !== input.bundle.municipalityId ||
        actor.logtoOrganizationId !== input.bundle.logtoOrganizationId ||
        actor.hasMemberProfile === actor.hasStaffProfile,
    ) ||
    input.snapshot.mappings.some(
      (mapping) =>
        mapping.scopeId !== scopeId ||
        mapping.manifestChecksum !== input.bundle.identity.manifestChecksum ||
        !actorIdSet.has(mapping.targetActorId),
    ) ||
    input.snapshot.checkpoint.manifestChecksum !==
      input.bundle.identity.manifestChecksum ||
    input.snapshot.checkpoint.revision !== 1 ||
    input.snapshot.checkpoint.status !== 'completed' ||
    input.snapshot.checkpoint.cursor !== null ||
    input.snapshot.checkpoint.loadedRecordCount !==
      input.snapshot.actors.length ||
    input.snapshot.checkpoint.extractedRecordCount !==
      input.snapshot.mappings.length
  ) {
    fail('Candidate identity state differs from its completed migration')
  }
}

const readLiveRoles = async (input: {
  readonly management: LiveIdentityManagementPort
  readonly organizationId: string
  readonly memberIds: readonly string[]
  readonly memberRoles: ReadonlyMap<string, MunicipalityOrganizationRole>
  readonly maximumConcurrentRoleReads: number
  readonly signal: AbortSignal
}): Promise<{
  readonly roles: ReadonlyMap<string, MunicipalityOrganizationRole>
  readonly authorizationPolicyChecksum: string
}> => {
  const [definitions, resources] = await Promise.all([
    input.management.listOrganizationRoles(),
    input.management.listResources(),
  ])
  assertNotAborted(input.signal)
  const canonicalScopeNames = new Set<string>(
    Object.values(dosvitOrganizationRoleApiScopes).flat(),
  )
  const scopeIdsByName = new Map<string, string[]>()
  for (const scope of resources.flatMap(({ scopes }) => scopes)) {
    if (!canonicalScopeNames.has(scope.name)) continue
    const ids = scopeIdsByName.get(scope.name) ?? []
    ids.push(scope.id)
    scopeIdsByName.set(scope.name, ids)
  }
  if (
    [...canonicalScopeNames].some(
      (scopeName) => scopeIdsByName.get(scopeName)?.length !== 1,
    )
  ) {
    fail('Canonical Logto API scopes are missing or ambiguous')
  }
  const roleIds = new Map<MunicipalityOrganizationRole, string>()
  const authorizationPolicy: {
    readonly role: MunicipalityOrganizationRole
    readonly roleId: string
    readonly resourceScopeIds: readonly string[]
  }[] = []
  for (const role of ['member', 'manager', 'admin'] as const) {
    const matches = definitions.filter(
      (definition) => definition.type === 'User' && definition.name === role,
    )
    const definition = matches[0]
    if (matches.length !== 1 || definition === undefined) {
      fail('Canonical Logto organization roles are missing or ambiguous')
    }
    const verifiedDefinition =
      definition ?? fail('Canonical Logto organization role disappeared')
    const expectedScopeIds = uniqueSorted(
      dosvitOrganizationRoleApiScopes[role].map(
        (scopeName) =>
          scopeIdsByName.get(scopeName)?.[0] ??
          fail('Canonical Logto API scope disappeared during verification'),
      ),
    )
    const actualScopeIds = uniqueSorted(verifiedDefinition.resourceScopeIds)
    if (!sameStrings(actualScopeIds, expectedScopeIds)) {
      fail('Canonical Logto organization role permissions drifted')
    }
    roleIds.set(role, verifiedDefinition.id)
    authorizationPolicy.push({
      role,
      roleId: verifiedDefinition.id,
      resourceScopeIds: actualScopeIds,
    })
  }
  uniqueSorted([...roleIds.values()])

  const verifiedEntries: (
    | readonly [string, MunicipalityOrganizationRole]
    | undefined
  )[] = new Array(input.memberIds.length)
  let nextMemberIndex = 0
  const workerCount = Math.min(
    input.maximumConcurrentRoleReads,
    Math.max(1, input.memberIds.length),
  )
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextMemberIndex < input.memberIds.length) {
        assertNotAborted(input.signal)
        const index = nextMemberIndex
        nextMemberIndex += 1
        const memberId =
          input.memberIds[index] ??
          fail('Live Logto member inventory changed during read')
        const role =
          input.memberRoles.get(memberId) ??
          fail('Live Logto member has no canonical organization role')
        const expectedRoleId =
          roleIds.get(role) ?? fail('Canonical Logto role disappeared')
        const actualRoleIds = uniqueSorted(
          await input.management.listOrganizationUserRoleIds(
            input.organizationId,
            memberId,
          ),
        )
        assertNotAborted(input.signal)
        if (actualRoleIds.length !== 1 || actualRoleIds[0] !== expectedRoleId) {
          fail('Live Logto member role differs across authoritative API views')
        }
        verifiedEntries[index] = [memberId, role]
      }
    }),
  )
  const verified = new Map<string, MunicipalityOrganizationRole>()
  for (const entry of verifiedEntries) {
    const verifiedEntry =
      entry ?? fail('Live Logto member role verification was incomplete')
    verified.set(verifiedEntry[0], verifiedEntry[1])
  }
  return {
    roles: verified,
    authorizationPolicyChecksum: checksumJson(asJson(authorizationPolicy)),
  }
}

const inspectLiveLogtoState = async (input: {
  readonly bundle: MunicipalityFreshTargetBundle
  readonly management: LiveIdentityManagementPort
  readonly memberships: LiveIdentityMembershipPort
  readonly maximumActors: number
  readonly maximumConcurrentRoleReads: number
  readonly signal: AbortSignal
}): Promise<{
  readonly roles: ReadonlyMap<string, MunicipalityOrganizationRole>
  readonly organizationCoordinateChecksum: string
  readonly authorizationPolicyChecksum: string
}> => {
  const organizations = await input.management.listOrganizations()
  assertNotAborted(input.signal)
  if (organizations.length > input.maximumActors) {
    fail('Live Logto organization inventory exceeds the verification bound')
  }
  const relevant = organizations.filter(
    (organization) =>
      organization.id === input.bundle.logtoOrganizationId ||
      organization.customData.dosvitMunicipalityId ===
        input.bundle.municipalityId ||
      organization.customData.dosvitMunicipalityKey ===
        input.bundle.municipalityKey,
  )
  const organization = relevant[0]
  if (
    relevant.length !== 1 ||
    !organization ||
    organization.id !== input.bundle.logtoOrganizationId ||
    organization.customData.dosvitMunicipalityId !==
      input.bundle.municipalityId ||
    organization.customData.dosvitMunicipalityKey !==
      input.bundle.municipalityKey ||
    organization.customData.managedBy !== 'dosvit-identity-bootstrap'
  ) {
    fail('Live Logto organization differs from the municipality binding')
  }
  const verifiedOrganization = organization as NonNullable<typeof organization>

  const [rawMembers, rawManagementIds] = await Promise.all([
    input.memberships.listMembers(verifiedOrganization.id),
    input.management.listOrganizationUserIds(verifiedOrganization.id),
  ])
  assertNotAborted(input.signal)
  if (
    rawMembers.length > input.maximumActors ||
    rawManagementIds.length > input.maximumActors
  ) {
    fail('Live Logto membership inventory exceeds the verification bound')
  }
  const memberIds = uniqueSorted(rawMembers.map(({ id }) => id))
  const managementIds = uniqueSorted(rawManagementIds)
  if (!sameStrings(memberIds, managementIds)) {
    fail('Live Logto membership differs across authoritative API views')
  }
  const memberRoles = new Map<string, MunicipalityOrganizationRole>()
  for (const member of rawMembers) {
    const role = member.roles[0]
    if (member.isSuspended || member.roles.length !== 1 || !role) {
      fail('Live Logto membership is suspended or has an ambiguous role')
    }
    memberRoles.set(member.id, role as MunicipalityOrganizationRole)
  }
  const liveRoles = await readLiveRoles({
    management: input.management,
    organizationId: verifiedOrganization.id,
    memberIds,
    memberRoles,
    maximumConcurrentRoleReads: input.maximumConcurrentRoleReads,
    signal: input.signal,
  })
  return {
    roles: liveRoles.roles,
    authorizationPolicyChecksum: liveRoles.authorizationPolicyChecksum,
    organizationCoordinateChecksum: checksumJson(
      asJson({
        organizationId: verifiedOrganization.id,
        municipalityId: input.bundle.municipalityId,
        municipalityKey: input.bundle.municipalityKey,
        managedBy: 'dosvit-identity-bootstrap',
      }),
    ),
  }
}

const buildRoleInclusiveTargetState = (input: {
  readonly snapshot: CandidateIdentitySnapshot
  readonly roles: ReadonlyMap<string, MunicipalityOrganizationRole>
}): IdentityMigrationTargetState => {
  const memberIds = uniqueSorted([...input.roles.keys()])
  const actorSubjects = uniqueSorted(
    input.snapshot.actors.map(({ logtoSubject }) => logtoSubject),
  )
  if (!sameStrings(memberIds, actorSubjects)) {
    fail('Candidate actors do not exactly match live Logto membership')
  }
  return {
    actors: input.snapshot.actors.map((actor) => ({
      id: actor.id,
      municipalityId: actor.municipalityId,
      logtoSubject: actor.logtoSubject,
      logtoOrganizationId: actor.logtoOrganizationId,
      displayName: actor.displayName,
      email: actor.email,
    })),
    profiles: input.snapshot.actors.map((actor) => ({
      actorId: actor.id,
      kind: actor.hasMemberProfile ? ('citizen' as const) : ('staff' as const),
    })),
    mappings: input.snapshot.mappings,
    organizationRoles: input.snapshot.actors.map((actor) => {
      const role = input.roles.get(actor.logtoSubject)
      if (
        !role ||
        (actor.hasMemberProfile && role !== 'member') ||
        (actor.hasStaffProfile && role === 'member')
      ) {
        fail('Live Logto role disagrees with the migrated profile kind')
      }
      return {
        actorId: actor.id,
        logtoSubject: actor.logtoSubject,
        role: role as MunicipalityOrganizationRole,
      }
    }),
  }
}

const reconciliationPayload = (
  reconciliation: MunicipalityLiveIdentityReconciliation,
): Omit<
  MunicipalityLiveIdentityReconciliation,
  'liveIdentityReconciliationChecksum'
> => {
  const { liveIdentityReconciliationChecksum: _checksum, ...payload } =
    reconciliation
  return payload
}

export const createPostgresLogtoMunicipalityLiveIdentityReconciler = (options: {
  readonly candidatePreview: MunicipalityRuntimeCredentialConnection
  readonly management: LiveIdentityManagementPort
  readonly memberships: LiveIdentityMembershipPort
  readonly maximumActors?: number
  readonly maximumConcurrentRoleReads?: number
  readonly maximumDurationMilliseconds?: number
  readonly now?: () => Date
  readonly clientFactory?: (config: ClientConfig) => IdentityProbeClient
}): MunicipalityLiveIdentityReconciler => {
  const maximumActors = options.maximumActors ?? 100_000
  const maximumConcurrentRoleReads = options.maximumConcurrentRoleReads ?? 8
  const maximumDurationMilliseconds =
    options.maximumDurationMilliseconds ?? 60_000
  if (
    !Number.isSafeInteger(maximumActors) ||
    maximumActors < 1 ||
    maximumActors > 100_000
  ) {
    fail('Live identity verification bound is invalid')
  }
  if (
    !Number.isSafeInteger(maximumConcurrentRoleReads) ||
    maximumConcurrentRoleReads < 1 ||
    maximumConcurrentRoleReads > 32
  ) {
    fail('Live identity role-read concurrency is invalid')
  }
  if (
    !Number.isSafeInteger(maximumDurationMilliseconds) ||
    maximumDurationMilliseconds < 1_000 ||
    maximumDurationMilliseconds > 300_000
  ) {
    fail('Live identity verification deadline is invalid')
  }
  for (const forbidden of [
    'connectionString',
    'database',
    'user',
    'application_name',
  ] as const) {
    if (forbidden in options.candidatePreview) {
      fail('Live identity credential contains an unreviewed route coordinate')
    }
  }
  const clientFactory =
    options.clientFactory ?? ((config: ClientConfig) => new Client(config))

  return {
    async verify(rawInput) {
      const deadlineSignal = AbortSignal.timeout(maximumDurationMilliseconds)
      const signal = rawInput.signal
        ? AbortSignal.any([rawInput.signal, deadlineSignal])
        : deadlineSignal
      return runWithAbortSignal({
        signal,
        operation: async () => {
          const bundle = parseMunicipalityFreshTargetBundle(rawInput.bundle)
          const importCompletedAt = Date.parse(rawInput.importCompletedAt)
          if (
            !checksumPattern.test(rawInput.completionChecksum) ||
            !Number.isFinite(importCompletedAt)
          ) {
            fail('Live identity verification completion binding is invalid')
          }
          const bundleChecksum = checksumMunicipalityFreshTargetBundle(bundle)
          const client = clientFactory({
            ...options.candidatePreview,
            database: postgresIdentifierSchema.parse(
              bundle.candidateRoute.databaseName,
            ),
            user: postgresIdentifierSchema.parse(
              bundle.candidateRoute.databaseRole,
            ),
            application_name: 'dosvit-live-identity-cutover-verifier',
          })
          let snapshot: CandidateIdentitySnapshot
          try {
            assertNotAborted(signal)
            await client.connect()
            assertNotAborted(signal)
            snapshot = await readCandidateIdentitySnapshot({
              client,
              bundle,
              maximumActors,
            })
            assertNotAborted(signal)
          } finally {
            await client.end().catch(() => undefined)
          }
          assertCandidateSnapshot({ bundle, snapshot })
          const firstLive = await inspectLiveLogtoState({
            bundle,
            management: options.management,
            memberships: options.memberships,
            maximumActors,
            maximumConcurrentRoleReads,
            signal,
          })
          const secondLive = await inspectLiveLogtoState({
            bundle,
            management: options.management,
            memberships: options.memberships,
            maximumActors,
            maximumConcurrentRoleReads,
            signal,
          })
          const liveStateChecksum = (live: typeof firstLive): string =>
            checksumJson(
              asJson({
                organizationCoordinateChecksum:
                  live.organizationCoordinateChecksum,
                authorizationPolicyChecksum: live.authorizationPolicyChecksum,
                roles: [...live.roles]
                  .map(([subject, role]) => ({ subject, role }))
                  .sort((left, right) =>
                    left.subject.localeCompare(right.subject),
                  ),
              }),
            )
          if (liveStateChecksum(firstLive) !== liveStateChecksum(secondLive)) {
            fail(
              'Live Logto identity changed during pre-activation verification',
            )
          }
          const targetState = buildRoleInclusiveTargetState({
            snapshot,
            roles: secondLive.roles,
          })
          const identityTargetChecksum =
            checksumIdentityMigrationTargetState(targetState)
          if (identityTargetChecksum !== snapshot.checkpoint.targetChecksum) {
            fail(
              'Live Logto identity state differs from the reviewed migration',
            )
          }

          const verifiedAt = (options.now ?? (() => new Date()))().toISOString()
          if (
            !Number.isFinite(Date.parse(verifiedAt)) ||
            Date.parse(verifiedAt) < importCompletedAt
          ) {
            fail('Live identity verification time precedes completed import')
          }
          const actorSetChecksum = checksumJson(
            asJson(
              targetState.actors.map((actor) => ({
                actorId: actor.id,
                subject: actor.logtoSubject,
                profileKind: targetState.profiles.find(
                  ({ actorId }) => actorId === actor.id,
                )?.kind,
              })),
            ),
          )
          const memberSetChecksum = checksumJson(
            asJson(targetState.organizationRoles),
          )
          const payload = {
            kind: 'dosvit-municipality-live-identity-reconciliation/v1' as const,
            municipalityId: bundle.municipalityId,
            bundleChecksum,
            completionChecksum: rawInput.completionChecksum,
            importCompletedAt: rawInput.importCompletedAt,
            candidateRouteKeyChecksum: checksumJson(
              asJson({
                clusterKey: bundle.candidateRoute.clusterKey,
                databaseName: bundle.candidateRoute.databaseName,
                databaseRole: bundle.candidateRoute.databaseRole,
              }),
            ),
            identityManifestChecksum: bundle.identity.manifestChecksum,
            identityTargetChecksum,
            organizationCoordinateChecksum:
              secondLive.organizationCoordinateChecksum,
            authorizationPolicyChecksum: secondLive.authorizationPolicyChecksum,
            actorSetChecksum,
            memberSetChecksum,
            actorCount: targetState.actors.length,
            memberCount: targetState.organizationRoles.length,
            verifiedAt,
          }
          const reconciliation: MunicipalityLiveIdentityReconciliation = {
            ...payload,
            liveIdentityReconciliationChecksum: checksumJson(asJson(payload)),
          }
          if (
            checksumJson(asJson(reconciliationPayload(reconciliation))) !==
            reconciliation.liveIdentityReconciliationChecksum
          ) {
            fail(
              'Live identity reconciliation evidence is internally inconsistent',
            )
          }
          return {
            liveIdentityReconciliationChecksum:
              reconciliation.liveIdentityReconciliationChecksum,
          }
        },
      })
    },
  }
}
