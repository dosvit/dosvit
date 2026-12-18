import {
  type DatabaseSchemaFingerprint,
  fingerprintDatabaseRelationContent,
  fingerprintDatabaseSchema,
  municipalityTenantSchemaFingerprintPolicy,
} from '@dosvit/database/database-content-fingerprint'
import {
  assertDatabaseSchemaMatchesExpectation,
  type DatabaseSchemaExpectation,
  databaseSchemaPolicyFromExpectation,
} from '@dosvit/database/database-schema-expectation'
import type { Client } from 'pg'

import { checksumJson } from './canonical-json'
import type { JsonValue } from './migration-model'

export type MunicipalityCandidatePostgresFingerprint = {
  readonly schemaDefinitionChecksum: string
  readonly schemaFingerprint: DatabaseSchemaFingerprint
  readonly tables: readonly {
    readonly schema: string
    readonly table: string
    readonly rowCount: number
    readonly byteCount: number
    readonly contentChecksum: string
  }[]
  readonly fingerprintChecksum: string
}

const asJson = (value: unknown): JsonValue => value as JsonValue

/**
 * Hashes canonical DDL plus every logical row under the caller's read-only
 * repeatable-read transaction. Bounds are checked before row bodies are read.
 */
export const fingerprintMunicipalityCandidatePostgres = async (options: {
  readonly client: Client
  readonly expectedSchema: DatabaseSchemaExpectation
  readonly maximumBytes: number
  readonly maximumRows: number
}): Promise<MunicipalityCandidatePostgresFingerprint> => {
  if (
    !Number.isSafeInteger(options.maximumBytes) ||
    !Number.isSafeInteger(options.maximumRows) ||
    options.maximumBytes < 1 ||
    options.maximumRows < 1
  ) {
    throw new Error('Candidate PostgreSQL fingerprint bounds are invalid')
  }
  const schemaPolicy = databaseSchemaPolicyFromExpectation(
    options.expectedSchema,
    municipalityTenantSchemaFingerprintPolicy,
  )
  const schemaFingerprint = await fingerprintDatabaseSchema(
    options.client,
    schemaPolicy,
  )
  const schemaExpectation = assertDatabaseSchemaMatchesExpectation(
    schemaFingerprint,
    options.expectedSchema,
  )
  // Runtime ACLs deliberately transition from temporary import grants to a
  // deterministic sealed role between completion and activation. They are
  // checked directly by the phase-specific role inspector, so normalize them
  // out of the content reconciliation digest while retaining the stable shape.
  const reconciliationSchemaFingerprint: DatabaseSchemaFingerprint = {
    ...schemaFingerprint,
    grants: [],
  }
  const catalog = schemaFingerprint.relations
    .filter(({ kind }) =>
      ['table', 'partitioned-table', 'materialized-view'].includes(kind),
    )
    .map(({ schema, name }) => ({ schema, table: name }))
  const tables: MunicipalityCandidatePostgresFingerprint['tables'][number][] =
    []
  let totalRows = 0
  let totalBytes = 0
  for (const table of catalog) {
    const content = await fingerprintDatabaseRelationContent({
      algorithm: 'sha256',
      client: options.client,
      maximumBytes: Math.max(options.maximumBytes - totalBytes, 1),
      maximumPageRows: schemaPolicy.limits.maximumPageRows,
      maximumRowBytes: Math.min(
        schemaPolicy.limits.maximumContentRowBytes,
        Math.max(options.maximumBytes - totalBytes, 1),
      ),
      maximumRows: Math.max(options.maximumRows - totalRows, 1),
      relation: table.table,
      schema: table.schema,
    })
    const { rowCount, byteCount } = content
    totalRows += rowCount
    totalBytes += byteCount
    if (totalRows > options.maximumRows || totalBytes > options.maximumBytes) {
      throw new Error(
        'Candidate PostgreSQL content exceeded its reviewed fingerprint bound',
      )
    }
    tables.push({
      ...table,
      rowCount,
      byteCount,
      contentChecksum: content.contentHash,
    })
  }
  return {
    schemaDefinitionChecksum: schemaExpectation.fingerprintChecksum,
    schemaFingerprint: reconciliationSchemaFingerprint,
    tables,
    fingerprintChecksum: checksumJson(
      asJson({
        schemaDefinitionChecksum: schemaExpectation.fingerprintChecksum,
        schemaFingerprint: reconciliationSchemaFingerprint,
        tables,
      }),
    ),
  }
}
