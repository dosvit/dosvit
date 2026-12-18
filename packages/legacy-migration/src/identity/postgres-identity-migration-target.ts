import type { Client } from 'pg'
import { v5 as uuidV5 } from 'uuid'
import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import {
  createLegacyMappingKey,
  dosvitLegacyMigrationNamespace,
} from '../migration-identity'
import {
  createMigrationScope,
  type MigrationManifest,
  type MigrationScope,
} from '../migration-manifest'
import type { JsonValue } from '../migration-model'
import type {
  IdentityMigrationProjectionTarget,
  IdentityProjectionReport,
  ResolvedIdentityProjection,
} from './identity-migration-executor'
import { assertIdentityMigrationManifestMetadata } from './identity-migration-source'

// Projection contract and deterministic target state

const projectionSchema = z.strictObject({
  targetActorId: z.uuid(),
  sourceKeys: z.array(z.string().min(1).max(512)).min(1),
  logtoSubject: z.string().trim().min(1).max(255),
  logtoOrganizationId: z.string().trim().min(1).max(80),
  organizationRole: z.enum(['member', 'manager', 'admin']),
  profileKind: z.enum(['staff', 'citizen']),
  displayName: z.string().trim().min(1).max(500),
  email: z.email().nullable(),
})

type ActorRow = {
  readonly id: string
  readonly municipality_id: string
  readonly logto_subject: string
  readonly logto_organization_id: string
  readonly display_name: string | null
  readonly email: string | null
}

type MappingRow = {
  readonly mapping_key: string
  readonly scope_id: string
  readonly source_key: string
  readonly target_actor_id: string
  readonly manifest_checksum: string
}

type CheckpointRow = {
  readonly manifest_checksum: string
  readonly revision: number
  readonly status: string
  readonly cursor: string | null
  readonly extracted_record_count: number
  readonly loaded_record_count: number
  readonly source_checksum: string
  readonly target_checksum: string
}

type ExpectedMapping = {
  readonly mappingKey: string
  readonly scopeId: string
  readonly sourceKey: string
  readonly targetActorId: string
  readonly manifestChecksum: string
}

export type IdentityMigrationTargetState = {
  readonly actors: readonly {
    readonly id: string
    readonly municipalityId: string
    readonly logtoSubject: string
    readonly logtoOrganizationId: string
    readonly displayName: string | null
    readonly email: string | null
  }[]
  readonly profiles: readonly {
    readonly actorId: string
    readonly kind: 'citizen' | 'staff'
  }[]
  readonly mappings: readonly {
    readonly mappingKey: string
    readonly scopeId: string
    readonly sourceKey: string
    readonly targetActorId: string
    readonly manifestChecksum: string
  }[]
  /**
   * The role remains authoritative in Logto and is not duplicated in the
   * municipality database. It is nevertheless part of the migration target
   * checksum so a later cutover verifier can prove that live Logto still
   * matches the reviewed identity projection.
   */
  readonly organizationRoles: readonly {
    readonly actorId: string
    readonly logtoSubject: string
    readonly role: 'member' | 'manager' | 'admin'
  }[]
}

const canonicalIdentityMigrationTargetState = (
  state: IdentityMigrationTargetState,
): IdentityMigrationTargetState => ({
  actors: [...state.actors].sort((left, right) =>
    left.id.localeCompare(right.id),
  ),
  profiles: [...state.profiles].sort((left, right) =>
    left.actorId.localeCompare(right.actorId),
  ),
  mappings: [...state.mappings].sort((left, right) =>
    left.sourceKey.localeCompare(right.sourceKey),
  ),
  organizationRoles: [...state.organizationRoles].sort((left, right) =>
    left.actorId.localeCompare(right.actorId),
  ),
})

export const checksumIdentityMigrationTargetState = (
  state: IdentityMigrationTargetState,
): string =>
  checksumJson(
    canonicalIdentityMigrationTargetState(state) as unknown as JsonValue,
  )

const fail = (code: string, message: string): never => {
  throw new MigrationOperationalError(code, message)
}

const profileIdFor = (
  municipalityId: string,
  projection: ResolvedIdentityProjection,
): string =>
  uuidV5(
    [
      municipalityId,
      'identity',
      'profile',
      projection.profileKind,
      projection.targetActorId,
    ].join('\u001f'),
    dosvitLegacyMigrationNamespace,
  )

const parseProjections = (
  input: readonly ResolvedIdentityProjection[],
): readonly ResolvedIdentityProjection[] => {
  const projections = z.array(projectionSchema).parse(input)
  const actorIds = projections.map(({ targetActorId }) => targetActorId)
  const sourceKeys = projections.flatMap(({ sourceKeys: keys }) => keys)
  if (
    new Set(projections.map(({ logtoOrganizationId }) => logtoOrganizationId))
      .size > 1
  ) {
    fail(
      'IDENTITY_PROJECTION_ORGANIZATION_CONFLICT',
      'Identity projection spans more than one Logto organization',
    )
  }
  if (new Set(actorIds).size !== actorIds.length) {
    fail(
      'IDENTITY_PROJECTION_ACTOR_DUPLICATE',
      'Identity projection contains a duplicate target actor',
    )
  }
  if (new Set(sourceKeys).size !== sourceKeys.length) {
    fail(
      'IDENTITY_PROJECTION_SOURCE_DUPLICATE',
      'Identity projection contains a duplicate legacy source key',
    )
  }
  for (const projection of projections) {
    if (
      (projection.profileKind === 'citizen' &&
        projection.organizationRole !== 'member') ||
      (projection.profileKind === 'staff' &&
        projection.organizationRole === 'member')
    ) {
      fail(
        'IDENTITY_PROJECTION_ROLE_CONFLICT',
        'Identity profile kind disagrees with its reviewed organization role',
      )
    }
  }
  return [...projections].sort((left, right) =>
    left.targetActorId.localeCompare(right.targetActorId),
  )
}

const expectedMappings = (
  manifest: MigrationManifest,
  scope: MigrationScope,
  projections: readonly ResolvedIdentityProjection[],
): readonly ExpectedMapping[] =>
  projections
    .flatMap((projection) =>
      projection.sourceKeys.map((sourceKey) => ({
        mappingKey: createLegacyMappingKey(manifest, {
          entityType: 'actor-source',
          legacyId: sourceKey,
        }),
        scopeId: scope.id,
        sourceKey,
        targetActorId: projection.targetActorId,
        manifestChecksum: scope.manifestChecksum,
      })),
    )
    .sort((left, right) => left.sourceKey.localeCompare(right.sourceKey))

const expectedTargetState = (
  municipalityId: string,
  projections: readonly ResolvedIdentityProjection[],
  mappings: readonly ExpectedMapping[],
): IdentityMigrationTargetState => ({
  actors: projections.map((projection) => ({
    id: projection.targetActorId,
    municipalityId,
    logtoSubject: projection.logtoSubject,
    logtoOrganizationId: projection.logtoOrganizationId,
    displayName: projection.displayName,
    email: projection.email,
  })),
  profiles: projections
    .map((projection) => ({
      actorId: projection.targetActorId,
      kind: projection.profileKind,
    }))
    .sort((left, right) => left.actorId.localeCompare(right.actorId)),
  mappings,
  organizationRoles: projections.map((projection) => ({
    actorId: projection.targetActorId,
    logtoSubject: projection.logtoSubject,
    role: projection.organizationRole,
  })),
})

const assertTenantIdentity = async (
  client: Client,
  municipalityId: string,
): Promise<void> => {
  const rows = (
    await client.query<{ readonly municipality_id: string }>(
      'select municipality_id::text from dosvit_tenant_identity',
    )
  ).rows
  if (rows.length !== 1 || rows[0]?.municipality_id !== municipalityId) {
    fail(
      'TENANT_DATABASE_IDENTITY_MISMATCH',
      'Target database does not belong to the identity migration municipality',
    )
  }
}

// Transaction-scoped reads and exact reconciliation

const readActors = async (
  client: Client,
  projections: readonly ResolvedIdentityProjection[],
): Promise<readonly ActorRow[]> => {
  if (projections.length === 0) return []
  return (
    await client.query<ActorRow>({
      text: `select id::text, municipality_id::text, logto_subject,
                    logto_organization_id, display_name, email
             from tenant_actors
             where id = any($1::uuid[])
                or (logto_subject::text = any($2::text[])
                    and logto_organization_id::text = any($3::text[]))`,
      values: [
        projections.map(({ targetActorId }) => targetActorId),
        projections.map(({ logtoSubject }) => logtoSubject),
        projections.map(({ logtoOrganizationId }) => logtoOrganizationId),
      ],
    })
  ).rows
}

const readProfileKinds = async (
  client: Client,
  actorIds: readonly string[],
): Promise<ReadonlyMap<string, 'citizen' | 'staff'>> => {
  if (actorIds.length === 0) return new Map()
  const members = await client.query<{ readonly actor_id: string }>({
    text: 'select actor_id::text from member_profiles where actor_id = any($1::uuid[])',
    values: [actorIds],
  })
  const staff = await client.query<{ readonly actor_id: string }>({
    text: 'select actor_id::text from staff_profiles where actor_id = any($1::uuid[])',
    values: [actorIds],
  })
  const kinds = new Map<string, 'citizen' | 'staff'>()
  for (const { actor_id: actorId } of members.rows)
    kinds.set(actorId, 'citizen')
  for (const { actor_id: actorId } of staff.rows) {
    if (kinds.has(actorId)) {
      fail(
        'IDENTITY_PROFILE_KIND_CONFLICT',
        'Target actor has both citizen and staff profiles',
      )
    }
    kinds.set(actorId, 'staff')
  }
  return kinds
}

const readMappings = async (
  client: Client,
  scopeId: string,
): Promise<readonly MappingRow[]> =>
  (
    await client.query<MappingRow>({
      text: `select mapping_key, scope_id, source_key, target_actor_id::text,
                    manifest_checksum
             from legacy_actor_source_mappings
             where scope_id = $1 order by source_key`,
      values: [scopeId],
    })
  ).rows

const assertExactReconciliation = async (
  client: Client,
  municipalityId: string,
  projections: readonly ResolvedIdentityProjection[],
  mappings: readonly ExpectedMapping[],
): Promise<void> => {
  const actorIds = projections.map(({ targetActorId }) => targetActorId)
  const actors = await readActors(client, projections)
  const profileKinds = await readProfileKinds(client, actorIds)
  const mappingRows = await readMappings(
    client,
    mappings[0]?.scopeId ?? `${municipalityId}/identity`,
  )
  const plannedActorIds = new Set(actorIds)
  const actualState = {
    actors: actors
      .filter(({ id }) => plannedActorIds.has(id))
      .map((actor) => ({
        id: actor.id,
        municipalityId: actor.municipality_id,
        logtoSubject: actor.logto_subject,
        logtoOrganizationId: actor.logto_organization_id,
        displayName: actor.display_name,
        email: actor.email,
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
    profiles: [...profileKinds]
      .map(([actorId, kind]) => ({ actorId, kind }))
      .sort((left, right) => left.actorId.localeCompare(right.actorId)),
    mappings: mappingRows.map((mapping) => ({
      mappingKey: mapping.mapping_key,
      scopeId: mapping.scope_id,
      sourceKey: mapping.source_key,
      targetActorId: mapping.target_actor_id,
      manifestChecksum: mapping.manifest_checksum,
    })),
    organizationRoles: projections.map((projection) => ({
      actorId: projection.targetActorId,
      logtoSubject: projection.logtoSubject,
      role: projection.organizationRole,
    })),
  }
  const expectedState = expectedTargetState(
    municipalityId,
    projections,
    mappings,
  )
  if (
    checksumIdentityMigrationTargetState(actualState) !==
    checksumIdentityMigrationTargetState(expectedState)
  ) {
    fail(
      'IDENTITY_RECONCILIATION_MISMATCH',
      'Tenant actor, profile, or source-alias projection does not match the reviewed identity plan',
    )
  }
}

const validateCompletedCheckpoint = (
  row: CheckpointRow,
  scope: MigrationScope,
  manifest: MigrationManifest,
  targetChecksum: string,
  projectionCount: number,
  sourceCount: number,
): void => {
  if (
    row.manifest_checksum !== scope.manifestChecksum ||
    row.source_checksum !== manifest.source.exportChecksum
  ) {
    fail(
      'IDENTITY_CHECKPOINT_MANIFEST_CONFLICT',
      'Completed identity checkpoint belongs to different source or decisions',
    )
  }
  if (
    row.revision !== 1 ||
    row.status !== 'completed' ||
    row.cursor !== null ||
    row.target_checksum !== targetChecksum ||
    row.loaded_record_count !== projectionCount ||
    row.extracted_record_count !== sourceCount
  ) {
    fail(
      'IDENTITY_CHECKPOINT_CONFLICT',
      'Existing identity checkpoint disagrees with the exact reviewed projection',
    )
  }
}

// Atomic identity target

export const createPostgresIdentityMigrationTarget = (
  client: Client,
): IdentityMigrationProjectionTarget => ({
  async applyAndReconcile(input): Promise<IdentityProjectionReport> {
    if (input.manifest.municipalityId !== input.municipalityId) {
      fail(
        'IDENTITY_TARGET_MANIFEST_INVALID',
        'PostgreSQL identity target requires the matching identity/1 municipality manifest',
      )
    }
    assertIdentityMigrationManifestMetadata(input.manifest)
    const projections = parseProjections(input.projections)
    const scope = createMigrationScope(input.manifest)
    const mappings = expectedMappings(input.manifest, scope, projections)
    const targetChecksum = checksumIdentityMigrationTargetState(
      expectedTargetState(input.municipalityId, projections, mappings),
    )

    await client.query('begin')
    let committed = false
    try {
      await assertTenantIdentity(client, input.municipalityId)
      await client.query({
        text: 'select pg_advisory_xact_lock(hashtext($1))',
        values: [scope.id],
      })
      const checkpoint = (
        await client.query<CheckpointRow>({
          text: `select manifest_checksum, revision, status, cursor,
                        extracted_record_count, loaded_record_count,
                        source_checksum, target_checksum
                 from legacy_migration_checkpoints
                 where scope_id = $1 for update`,
          values: [scope.id],
        })
      ).rows[0]
      if (checkpoint) {
        validateCompletedCheckpoint(
          checkpoint,
          scope,
          input.manifest,
          targetChecksum,
          projections.length,
          mappings.length,
        )
        await assertExactReconciliation(
          client,
          input.municipalityId,
          projections,
          mappings,
        )
        await client.query('commit')
        committed = true
        return {
          inserted: 0,
          updated: 0,
          unchanged: projections.length,
          reconciliation: 'matched',
        }
      }

      const actorRows = await readActors(client, projections)
      const profileKinds = await readProfileKinds(
        client,
        projections.map(({ targetActorId }) => targetActorId),
      )
      const existingMappings = await readMappings(client, scope.id)
      const expectedMappingBySource = new Map(
        mappings.map((mapping) => [mapping.sourceKey, mapping]),
      )
      for (const current of existingMappings) {
        const expected = expectedMappingBySource.get(current.source_key)
        if (
          !expected ||
          current.mapping_key !== expected.mappingKey ||
          current.target_actor_id !== expected.targetActorId ||
          current.manifest_checksum !== expected.manifestChecksum
        ) {
          fail(
            'IDENTITY_SOURCE_MAPPING_CONFLICT',
            'Existing identity source-alias mapping disagrees with the reviewed plan',
          )
        }
      }
      const actorById = new Map(actorRows.map((actor) => [actor.id, actor]))
      const existingMappingSources = new Set(
        existingMappings.map(({ source_key: sourceKey }) => sourceKey),
      )
      const counts = { inserted: 0, updated: 0, unchanged: 0 }

      for (const projection of projections) {
        const current = actorById.get(projection.targetActorId)
        const identityMatch = actorRows.find(
          (actor) =>
            actor.logto_subject === projection.logtoSubject &&
            actor.logto_organization_id === projection.logtoOrganizationId,
        )
        if (
          (current &&
            (current.municipality_id !== input.municipalityId ||
              current.logto_subject !== projection.logtoSubject ||
              current.logto_organization_id !==
                projection.logtoOrganizationId)) ||
          (identityMatch && identityMatch.id !== projection.targetActorId)
        ) {
          fail(
            'IDENTITY_ACTOR_CONFLICT',
            'Existing tenant actor disagrees with the reviewed Logto identity',
          )
        }
        const currentProfileKind = profileKinds.get(projection.targetActorId)
        if (
          currentProfileKind &&
          currentProfileKind !== projection.profileKind
        ) {
          fail(
            'IDENTITY_PROFILE_KIND_CONFLICT',
            'Existing tenant actor profile kind disagrees with the reviewed identity',
          )
        }
        const actorChanged =
          current !== undefined &&
          (current.display_name !== projection.displayName ||
            current.email !== projection.email)
        const aliasesChanged = projection.sourceKeys.some(
          (sourceKey) => !existingMappingSources.has(sourceKey),
        )
        if (!current) counts.inserted += 1
        else if (!currentProfileKind || actorChanged || aliasesChanged)
          counts.updated += 1
        else counts.unchanged += 1

        if (!current) {
          await client.query({
            text: `insert into tenant_actors
                     (id, municipality_id, logto_subject,
                      logto_organization_id, display_name, email, phone,
                      created_at, updated_at)
                   values ($1, $2, $3, $4, $5, $6, null, now(), now())`,
            values: [
              projection.targetActorId,
              input.municipalityId,
              projection.logtoSubject,
              projection.logtoOrganizationId,
              projection.displayName,
              projection.email,
            ],
          })
        } else if (actorChanged) {
          await client.query({
            text: `update tenant_actors
                   set display_name = $2, email = $3, updated_at = now()
                   where id = $1`,
            values: [
              projection.targetActorId,
              projection.displayName,
              projection.email,
            ],
          })
        }

        if (!currentProfileKind) {
          if (projection.profileKind === 'citizen') {
            await client.query({
              text: `insert into member_profiles
                       (id, actor_id, birth_date, registration_address,
                        living_address, social_status, preferential_category,
                        revision, created_at, updated_at)
                     values ($1, $2, null, null, null, null, null, 0, now(), now())`,
              values: [
                profileIdFor(input.municipalityId, projection),
                projection.targetActorId,
              ],
            })
          } else {
            await client.query({
              text: `insert into staff_profiles
                       (id, actor_id, position, revision, created_at, updated_at)
                     values ($1, $2, null, 0, now(), now())`,
              values: [
                profileIdFor(input.municipalityId, projection),
                projection.targetActorId,
              ],
            })
          }
        }
      }

      for (const mapping of mappings) {
        if (existingMappingSources.has(mapping.sourceKey)) continue
        await client.query({
          text: `insert into legacy_actor_source_mappings
                   (mapping_key, scope_id, source_key, target_actor_id,
                    manifest_checksum, created_at, updated_at)
                 values ($1, $2, $3, $4, $5, now(), now())`,
          values: [
            mapping.mappingKey,
            mapping.scopeId,
            mapping.sourceKey,
            mapping.targetActorId,
            mapping.manifestChecksum,
          ],
        })
      }

      await assertExactReconciliation(
        client,
        input.municipalityId,
        projections,
        mappings,
      )
      await client.query({
        text: `insert into legacy_migration_checkpoints
                 (scope_id, manifest_checksum, revision, status, cursor,
                  extracted_record_count, loaded_record_count, source_checksum,
                  target_checksum, created_at, updated_at)
               values ($1, $2, 1, 'completed', null, $3, $4, $5, $6,
                       now(), now())`,
        values: [
          scope.id,
          scope.manifestChecksum,
          mappings.length,
          projections.length,
          input.manifest.source.exportChecksum,
          targetChecksum,
        ],
      })
      await client.query('commit')
      committed = true
      return { ...counts, reconciliation: 'matched' }
    } catch (error) {
      if (!committed) await client.query('rollback')
      throw error
    }
  },
})
