import { Client } from 'pg'

import {
  type CanonicalJsonValue,
  serializeCanonicalJson,
} from './canonical-json'
import { municipalityTenantSchemaFingerprintPolicy } from './database-content-fingerprint'
import { deriveDatabaseSchemaExpectationFromAppliedMigrations } from './database-schema-expectation'
import { assertProductionPostgresUrl } from './production-runtime'
import { loadTenantMigrationPlan } from './tenant-migration-plan'

const candidateNamePattern = /^[a-z][a-z0-9_]{0,62}$/u
const usage = `Generate a path- and secret-free tenant schema expectation.

The reference database must be a separately created database containing only
the exact repository tenant migrations and their migration-produced seed rows.

DOSVIT_TENANT_SCHEMA_REFERENCE_DATABASE_URL=... \\
  bun run operator:generate:tenant-schema-expectation -- \\
  --candidate-database MUNICIPALITY_CANDIDATE_DATABASE
`

const requiredEmptyRelations = [
  { schema: 'public', name: 'audit_events' },
  { schema: 'public', name: 'dosvit_tenant_identity' },
  { schema: 'public', name: 'legacy_actor_source_mappings' },
  { schema: 'public', name: 'legacy_identity_mappings' },
  { schema: 'public', name: 'legacy_migration_checkpoints' },
  { schema: 'public', name: 'legacy_migration_staged_records' },
] as const

const parseCandidateDatabaseName = (arguments_: readonly string[]): string => {
  if (arguments_.length !== 2 || arguments_[0] !== '--candidate-database') {
    throw new Error(usage)
  }
  const candidateDatabaseName = arguments_[1]
  if (
    !candidateDatabaseName ||
    !candidateNamePattern.test(candidateDatabaseName)
  ) {
    throw new Error(usage)
  }
  return candidateDatabaseName
}

export const generateTenantSchemaExpectation = async (input: {
  readonly candidateDatabaseName: string
  readonly referenceDatabaseUrl: string
}): Promise<CanonicalJsonValue> => {
  if (!candidateNamePattern.test(input.candidateDatabaseName)) {
    throw new Error('Candidate database name is invalid')
  }
  const reference = new Client({
    connectionString: assertProductionPostgresUrl(
      input.referenceDatabaseUrl,
      'DOSVIT_TENANT_SCHEMA_REFERENCE_DATABASE_URL',
    ),
    application_name: 'dosvit-tenant-schema-expectation-generator',
    connectionTimeoutMillis: 5_000,
  })
  await reference.connect()
  try {
    return (await deriveDatabaseSchemaExpectationFromAppliedMigrations(
      reference,
      loadTenantMigrationPlan(),
      municipalityTenantSchemaFingerprintPolicy,
      {
        candidateDatabaseName: input.candidateDatabaseName,
        requiredEmptyRelations,
      },
    )) as CanonicalJsonValue
  } finally {
    await reference.end()
  }
}

const main = async (): Promise<void> => {
  if (process.argv.slice(2).includes('--help')) {
    console.info(usage)
    return
  }
  const referenceDatabaseUrl =
    process.env.DOSVIT_TENANT_SCHEMA_REFERENCE_DATABASE_URL?.trim()
  if (!referenceDatabaseUrl) {
    throw new Error('Reference database URL is required')
  }
  const artifact = await generateTenantSchemaExpectation({
    candidateDatabaseName: parseCandidateDatabaseName(process.argv.slice(2)),
    referenceDatabaseUrl,
  })
  console.info(serializeCanonicalJson(artifact))
}

if (import.meta.main) {
  main().catch(() => {
    console.error(
      JSON.stringify({
        status: 'failed',
        code: 'TENANT_SCHEMA_EXPECTATION_GENERATION_FAILED',
        message:
          'The clean reference database did not produce a valid tenant schema expectation',
      }),
    )
    process.exitCode = 1
  })
}
