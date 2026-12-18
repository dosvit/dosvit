import type { Client } from 'pg'

import { MigrationOperationalError } from './migration-error'

export type PostgresFeatureAssignmentExpectation = {
  readonly status: string
  readonly favorite?: boolean | undefined
  readonly createdAt?: string | undefined
  readonly updatedAt?: string | undefined
}

export type PostgresFeatureAssignmentInput = {
  readonly municipalityId: string
  readonly featureKey: string
  readonly expected: PostgresFeatureAssignmentExpectation
}

type FeatureAssignmentRow = {
  readonly enabled: boolean
  readonly admin_navigation_enabled: boolean
  readonly created_at: Date
  readonly updated_at: Date
}

const sameInstant = (actual: Date, expected: string): boolean =>
  Number.isFinite(Date.parse(expected)) &&
  actual.toISOString() === new Date(expected).toISOString()

const readFeatureAssignment = async (
  client: Client,
  input: Pick<PostgresFeatureAssignmentInput, 'featureKey' | 'municipalityId'>,
): Promise<FeatureAssignmentRow> => {
  const result = await client.query<FeatureAssignmentRow>({
    text: `select enabled, admin_navigation_enabled, created_at, updated_at
           from municipality_features
           where municipality_id = $1 and feature_key = $2`,
    values: [input.municipalityId, input.featureKey],
  })
  const row = result.rows[0]
  if (result.rows.length !== 1 || !row) {
    throw new MigrationOperationalError(
      'PLATFORM_FEATURE_ASSIGNMENT_MISSING',
      'The platform database does not contain exactly one municipality feature assignment',
    )
  }
  return row
}

/**
 * Rechecks every legacy Core assignment field represented by the new platform
 * model. Legacy assignment/version IDs remain bound by the immutable source
 * export and migration manifest because the simplified platform intentionally
 * does not persist the old application-store identity model.
 */
export const assertPostgresFeatureAssignment = async (
  client: Client,
  input: PostgresFeatureAssignmentInput,
): Promise<void> => {
  const row = await readFeatureAssignment(client, input)
  const expectedEnabled = input.expected.status === 'active'
  if (
    row.enabled !== expectedEnabled ||
    (input.expected.favorite !== undefined &&
      row.admin_navigation_enabled !== input.expected.favorite) ||
    (input.expected.createdAt !== undefined &&
      !sameInstant(row.created_at, input.expected.createdAt)) ||
    (input.expected.updatedAt !== undefined &&
      !sameInstant(row.updated_at, input.expected.updatedAt))
  ) {
    throw new MigrationOperationalError(
      'PLATFORM_FEATURE_ASSIGNMENT_MISMATCH',
      'The platform feature assignment differs from the reviewed legacy Core evidence',
    )
  }
}

export const readPostgresFeatureEnabled = async (
  client: Client,
  input: { readonly municipalityId: string; readonly featureKey: string },
): Promise<boolean> => (await readFeatureAssignment(client, input)).enabled

export const createPostgresAssignmentVerifier =
  (client: Client) =>
  (input: PostgresFeatureAssignmentInput): Promise<void> =>
    assertPostgresFeatureAssignment(client, input)

export const createPostgresFeatureStateReader =
  (client: Client) =>
  (input: {
    readonly municipalityId: string
    readonly featureKey: string
  }): Promise<boolean> =>
    readPostgresFeatureEnabled(client, input)

export const findMissingPostgresTerritorialUnitIds = async (
  client: Client,
  input: {
    readonly municipalityId: string
    readonly territorialUnitIds: readonly string[]
  },
): Promise<readonly string[]> => {
  const uniqueIds = [...new Set(input.territorialUnitIds)].sort()
  if (uniqueIds.length === 0) return []
  const rows = (
    await client.query<{ readonly id: string }>({
      text: `select id::text
             from territorial_units
             where municipality_id = $1 and id = any($2::uuid[])
             order by id`,
      values: [input.municipalityId, uniqueIds],
    })
  ).rows
  const found = new Set(rows.map(({ id }) => id))
  return uniqueIds.filter((id) => !found.has(id))
}

export const assertPostgresTerritorialUnits = async (
  client: Client,
  input: {
    readonly municipalityId: string
    readonly territorialUnitIds: readonly string[]
  },
): Promise<void> => {
  if ((await findMissingPostgresTerritorialUnitIds(client, input)).length > 0) {
    throw new MigrationOperationalError(
      'PLATFORM_TERRITORIAL_UNIT_MISMATCH',
      'The platform database does not contain every reviewed municipality territorial unit',
    )
  }
}

export const createPostgresTerritorialUnitValidator = (client: Client) => ({
  findMissing: (
    municipalityId: string,
    territorialUnitIds: readonly string[],
  ): Promise<readonly string[]> =>
    findMissingPostgresTerritorialUnitIds(client, {
      municipalityId,
      territorialUnitIds,
    }),
})

export const createPostgresTerritorialUnitObjectValidator = (
  client: Client,
) => ({
  findMissing: (input: {
    readonly municipalityId: string
    readonly territorialUnitIds: readonly string[]
  }): Promise<readonly string[]> =>
    findMissingPostgresTerritorialUnitIds(client, input),
})

export const createPostgresCalendarTerritorialUnitVerifier =
  (client: Client) =>
  async (input: {
    readonly municipalityId: string
    readonly references: readonly {
      readonly legacyId: string
      readonly targetId: string
      readonly targetLabel: string
    }[]
  }): Promise<void> => {
    if (input.references.length === 0) return
    const rows = (
      await client.query<{
        readonly target_id: string
        readonly legacy_id: string | null
        readonly target_label: string
      }>({
        text: `select unit.id::text as target_id,
                    mapping.legacy_id,
                    unit.name as target_label
             from territorial_units unit
             left join legacy_identity_mappings mapping
               on mapping.target_id = unit.id
              and mapping.scope_id = $2
              and mapping.entity_type = 'territorial-unit'
             where unit.municipality_id = $1
               and unit.id = any($3::uuid[])
             order by unit.id`,
        values: [
          input.municipalityId,
          `${input.municipalityId}/core-shell`,
          input.references.map(({ targetId }) => targetId),
        ],
      })
    ).rows
    const actual = new Map(rows.map((row) => [row.target_id, row] as const))
    if (
      actual.size !== input.references.length ||
      input.references.some((expected) => {
        const row = actual.get(expected.targetId)
        return (
          !row ||
          row.legacy_id !== expected.legacyId ||
          row.target_label !== expected.targetLabel
        )
      })
    ) {
      throw new MigrationOperationalError(
        'PLATFORM_TERRITORIAL_UNIT_MISMATCH',
        'Calendar territorial-unit identity or label differs from the reviewed Core mapping',
      )
    }
  }

export type PostgresLandingPlatformState = {
  readonly featureEnabled: boolean
  readonly defaultFeatureKey: string
  readonly menuDisabled: boolean
  readonly enabledFeatureKeys: readonly string[]
  readonly compiledFeatureKeys: readonly string[]
  readonly compiledContributionKeys: readonly string[]
}

export const readPostgresLandingPlatformState = async (
  client: Client,
  input: {
    readonly municipalityId: string
    readonly featureKey: 'landing'
    readonly compiledFeatureKeys: readonly string[]
    readonly compiledContributionKeys: readonly string[]
  },
): Promise<PostgresLandingPlatformState> => {
  const platform = (
    await client.query<{
      readonly default_feature_key: string
      readonly menu_enabled: boolean
      readonly feature_enabled: boolean
      readonly enabled_feature_keys: string[]
    }>({
      text: `select municipality.default_feature_key,
                    municipality.menu_enabled,
                    landing.enabled as feature_enabled,
                    coalesce(
                      array_agg(features.feature_key order by features.feature_key)
                        filter (where features.enabled = true),
                      array[]::varchar[]
                    ) as enabled_feature_keys
             from municipalities municipality
             join municipality_features landing
               on landing.municipality_id = municipality.id
              and landing.feature_key = $2
             left join municipality_features features
               on features.municipality_id = municipality.id
             where municipality.id = $1
             group by municipality.id, landing.enabled`,
      values: [input.municipalityId, input.featureKey],
    })
  ).rows[0]
  if (!platform) {
    throw new MigrationOperationalError(
      'PLATFORM_MUNICIPALITY_MISSING',
      'The platform database does not contain the reviewed municipality',
    )
  }
  return {
    featureEnabled: platform.feature_enabled,
    defaultFeatureKey: platform.default_feature_key,
    menuDisabled: !platform.menu_enabled,
    enabledFeatureKeys: platform.enabled_feature_keys,
    compiledFeatureKeys: [...new Set(input.compiledFeatureKeys)].sort(),
    compiledContributionKeys: [
      ...new Set(input.compiledContributionKeys),
    ].sort(),
  }
}

export const createPostgresLandingPublicRoutesReader =
  (input: { readonly client: Client; readonly municipalityId: string }) =>
  async (): Promise<readonly string[]> => {
    const row = (
      await input.client.query<{
        readonly enabled: boolean
        readonly default_feature_key: string
      }>({
        text: `select mf.enabled, m.default_feature_key
             from municipalities m
             join municipality_features mf
               on mf.municipality_id = m.id and mf.feature_key = 'landing'
             where m.id = $1`,
        values: [input.municipalityId],
      })
    ).rows[0]
    if (!row) {
      throw new MigrationOperationalError(
        'PLATFORM_LANDING_STATE_MISSING',
        'The platform database does not contain Landing state for the reviewed municipality',
      )
    }
    return row.enabled
      ? row.default_feature_key === 'landing'
        ? ['/', '/landing']
        : ['/landing']
      : []
  }

export const createPostgresStaticPublicRoutesReader =
  (input: {
    readonly client: Client
    readonly municipalityId: string
    readonly featureKey: string
    readonly enabledRoutes: readonly string[]
  }) =>
  async (): Promise<readonly string[]> =>
    (await readPostgresFeatureEnabled(input.client, input))
      ? [...input.enabledRoutes].sort()
      : []
