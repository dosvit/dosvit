import type { Client } from 'pg'

import { MigrationOperationalError } from './migration-error'

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const featureKeyPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u
const pathPattern = /^\/(?!\/)[^?#]*$/u

export type PlatformLegacyRedirectPlan = {
  readonly id: string
  readonly municipalityId: string
  readonly featureKey: string
  readonly fromPath: string
  readonly toPath: string
  readonly createdAt: string
  readonly updatedAt: string
}

export type PlatformLegacyRedirectSyncResult = {
  readonly inserted: number
  readonly updated: number
  readonly unchanged: number
}

const fail = (code: string, message: string): never => {
  throw new MigrationOperationalError(code, message)
}

const isTimestamp = (value: string): boolean =>
  value.length <= 64 && Number.isFinite(Date.parse(value))

export const validatePlatformLegacyRedirectPlan = (
  redirects: readonly PlatformLegacyRedirectPlan[],
): {
  readonly municipalityId: string | null
  readonly featureKey: string | null
} => {
  if (redirects.length > 100_000) {
    fail(
      'PLATFORM_LEGACY_REDIRECT_LIMIT_EXCEEDED',
      'A single feature redirect plan exceeds the guarded row limit',
    )
  }

  const municipalityId = redirects[0]?.municipalityId ?? null
  const featureKey = redirects[0]?.featureKey ?? null
  const ids = new Set<string>()
  const fromPaths = new Set<string>()

  for (const redirect of redirects) {
    if (
      !uuidPattern.test(redirect.id) ||
      !uuidPattern.test(redirect.municipalityId) ||
      !featureKeyPattern.test(redirect.featureKey) ||
      redirect.fromPath.length < 2 ||
      redirect.fromPath.length > 2_048 ||
      !pathPattern.test(redirect.fromPath) ||
      redirect.toPath.length > 2_048 ||
      !pathPattern.test(redirect.toPath) ||
      !isTimestamp(redirect.createdAt) ||
      !isTimestamp(redirect.updatedAt)
    ) {
      fail(
        'PLATFORM_LEGACY_REDIRECT_INVALID',
        'A platform legacy redirect contains an unsafe or malformed field',
      )
    }
    if (
      redirect.municipalityId !== municipalityId ||
      redirect.featureKey !== featureKey
    ) {
      fail(
        'PLATFORM_LEGACY_REDIRECT_SCOPE_MISMATCH',
        'A platform legacy redirect plan must contain one municipality and feature',
      )
    }
    if (redirect.fromPath === redirect.toPath) {
      fail(
        'PLATFORM_LEGACY_REDIRECT_LOOP',
        'A platform legacy redirect cannot target its own source path',
      )
    }
    if (ids.has(redirect.id) || fromPaths.has(redirect.fromPath)) {
      fail(
        'PLATFORM_LEGACY_REDIRECT_DUPLICATED',
        'A platform legacy redirect plan repeats an ID or source path',
      )
    }
    ids.add(redirect.id)
    fromPaths.add(redirect.fromPath)
  }

  return { municipalityId, featureKey }
}

type ExistingRedirectRow = {
  readonly id: string
  readonly municipality_id: string
  readonly feature_key: string
  readonly from_path: string
  readonly to_path: string
  readonly created_at: Date
  readonly updated_at: Date
}

const sameRedirect = (
  existing: ExistingRedirectRow,
  planned: PlatformLegacyRedirectPlan,
): boolean =>
  existing.id === planned.id &&
  existing.municipality_id === planned.municipalityId &&
  existing.feature_key === planned.featureKey &&
  existing.from_path === planned.fromPath &&
  existing.to_path === planned.toPath &&
  existing.created_at.toISOString() ===
    new Date(planned.createdAt).toISOString() &&
  existing.updated_at.toISOString() ===
    new Date(planned.updatedAt).toISOString()

/**
 * Idempotently promotes exact historical paths into the platform database.
 *
 * Feature data commits in a separate municipality database, so this operation
 * deliberately runs after a successful tenant batch and is safe to retry. It
 * never deletes aliases and never changes a source path owned by another ID.
 */
export const syncPlatformLegacyRedirects = async (
  client: Client,
  redirects: readonly PlatformLegacyRedirectPlan[],
): Promise<PlatformLegacyRedirectSyncResult> => {
  const scope = validatePlatformLegacyRedirectPlan(redirects)
  if (!scope.municipalityId || !scope.featureKey) {
    return { inserted: 0, updated: 0, unchanged: 0 }
  }

  await client.query('begin')
  try {
    await client.query({
      text: 'select pg_advisory_xact_lock(hashtext($1))',
      values: [`legacy-redirects:${scope.municipalityId}:${scope.featureKey}`],
    })
    const assignment = await client.query({
      text: `select 1
             from municipality_features
             where municipality_id = $1 and feature_key = $2`,
      values: [scope.municipalityId, scope.featureKey],
    })
    if (assignment.rowCount !== 1) {
      fail(
        'PLATFORM_LEGACY_REDIRECT_ASSIGNMENT_MISSING',
        'The platform database has no matching municipality feature assignment',
      )
    }

    const ids = redirects.map(({ id }) => id)
    const fromPaths = redirects.map(({ fromPath }) => fromPath)
    const existing = await client.query<ExistingRedirectRow>({
      text: `select id::text, municipality_id::text, feature_key, from_path,
                    to_path, created_at, updated_at
             from municipality_legacy_routes
             where id = any($1::uuid[])
                or (municipality_id = $2 and from_path = any($3::text[]))
             for update`,
      values: [ids, scope.municipalityId, fromPaths],
    })
    const existingById = new Map(existing.rows.map((row) => [row.id, row]))
    const plannedById = new Map(redirects.map((row) => [row.id, row]))
    for (const row of existing.rows) {
      const planned = plannedById.get(row.id)
      if (
        !planned ||
        row.municipality_id !== planned.municipalityId ||
        row.from_path !== planned.fromPath
      ) {
        fail(
          'PLATFORM_LEGACY_REDIRECT_CONFLICT',
          'An existing platform redirect owns a planned ID or source path',
        )
      }
    }

    let inserted = 0
    let updated = 0
    let unchanged = 0
    for (const redirect of redirects) {
      const current = existingById.get(redirect.id)
      if (!current) inserted += 1
      else if (sameRedirect(current, redirect)) unchanged += 1
      else updated += 1
    }

    for (let offset = 0; offset < redirects.length; offset += 500) {
      const batch = redirects.slice(offset, offset + 500)
      await client.query({
        text: `insert into municipality_legacy_routes (
                 id, municipality_id, feature_key, from_path, to_path,
                 created_at, updated_at
               )
               select value.id, value.municipality_id, value.feature_key,
                      value.from_path, value.to_path, value.created_at,
                      value.updated_at
               from jsonb_to_recordset($1::jsonb) as value(
                 id uuid,
                 municipality_id uuid,
                 feature_key text,
                 from_path text,
                 to_path text,
                 created_at timestamptz,
                 updated_at timestamptz
               )
               on conflict (id) do update set
                 municipality_id = excluded.municipality_id,
                 feature_key = excluded.feature_key,
                 from_path = excluded.from_path,
                 to_path = excluded.to_path,
                 created_at = excluded.created_at,
                 updated_at = excluded.updated_at`,
        values: [
          JSON.stringify(
            batch.map((redirect) => ({
              id: redirect.id,
              municipality_id: redirect.municipalityId,
              feature_key: redirect.featureKey,
              from_path: redirect.fromPath,
              to_path: redirect.toPath,
              created_at: redirect.createdAt,
              updated_at: redirect.updatedAt,
            })),
          ),
        ],
      })
    }

    const promoted = await client.query<ExistingRedirectRow>({
      text: `select id::text, municipality_id::text, feature_key, from_path,
                    to_path, created_at, updated_at
             from municipality_legacy_routes
             where id = any($1::uuid[])
             order by id`,
      values: [ids],
    })
    const promotedById = new Map(promoted.rows.map((row) => [row.id, row]))
    if (
      promoted.rows.length !== redirects.length ||
      redirects.some((redirect) => {
        const row = promotedById.get(redirect.id)
        return !row || !sameRedirect(row, redirect)
      })
    ) {
      fail(
        'PLATFORM_LEGACY_REDIRECT_RECONCILIATION_FAILED',
        'Promoted platform legacy redirects do not match the immutable plan',
      )
    }

    await client.query('commit')
    return { inserted, updated, unchanged }
  } catch (error) {
    await client.query('rollback')
    throw error
  }
}
