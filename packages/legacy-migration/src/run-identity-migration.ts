import { readFile } from 'node:fs/promises'

import { loadLogtoManagementConfig } from '@dosvit/auth-logto/config'
import { createRemoteLogtoLinkedIdentityPort } from '@dosvit/auth-logto/linked-identity'
import { createRemoteLogtoManagementPort } from '@dosvit/auth-logto/management-api'
import { createRemoteOrganizationMembershipPort } from '@dosvit/auth-logto/organization-membership'
import { Client } from 'pg'

import {
  executeIdentityMigration,
  type IdentityMigrationDirectoryPort,
  type IdentityMigrationProjectionTarget,
} from './identity/identity-migration-executor'
import { buildIdentityMigrationPlan } from './identity/identity-migration-plan'
import {
  assertIdentityMigrationManifest,
  parseIdentityMigrationSourceEnvelopeJson,
} from './identity/identity-migration-source'
import { createLogtoIdentityMigrationDirectory } from './identity/logto-identity-directory'
import { createPostgresIdentityMigrationTarget } from './identity/postgres-identity-migration-target'
import {
  readMigrationJson,
  requiredMigrationEnvironment,
} from './migration-cli-runtime'
import { MigrationOperationalError } from './migration-error'
import {
  createMigrationScope,
  parseMigrationManifest,
} from './migration-manifest'

const createError = (code: string, message: string): Error =>
  new MigrationOperationalError(code, message)

const requiredEnvironment = (name: string): string =>
  requiredMigrationEnvironment(
    name,
    createError,
    'IDENTITY_ENV_REQUIRED',
    'Identity',
  )

export const resolveIdentityMigrationCliMode = (
  environment: Readonly<Record<string, string | undefined>>,
): 'apply' | 'dry-run' => {
  const mode = environment.DOSVIT_IDENTITY_MIGRATION_MODE ?? 'dry-run'
  if (mode !== 'dry-run' && mode !== 'apply') {
    throw new MigrationOperationalError(
      'IDENTITY_MODE_INVALID',
      'Identity migration mode must be dry-run or apply',
    )
  }
  if (
    mode === 'apply' &&
    environment.DOSVIT_IDENTITY_APPLY_CONFIRM !==
      'IMPORT_ONE_MUNICIPALITY_IDENTITY'
  ) {
    throw new MigrationOperationalError(
      'IDENTITY_APPLY_CONFIRMATION_REQUIRED',
      'Apply requires the exact one-municipality identity confirmation',
    )
  }
  return mode
}

const unreachableDirectory: IdentityMigrationDirectoryPort = {
  resolveEntry: async () => {
    throw new Error('Identity directory must remain unreachable.')
  },
  verifyProviderIdentity: async () => {
    throw new Error('Identity directory must remain unreachable.')
  },
}

const unreachableTarget: IdentityMigrationProjectionTarget = {
  applyAndReconcile: async () => {
    throw new Error('Identity target must remain unreachable.')
  },
}

const main = async (): Promise<void> => {
  const mode = resolveIdentityMigrationCliMode(process.env)
  const rawSource = await readFile(
    requiredEnvironment('DOSVIT_IDENTITY_EXPORT_PATH'),
    'utf8',
  )
  const source = parseIdentityMigrationSourceEnvelopeJson(rawSource)
  const manifest = parseMigrationManifest(
    await readMigrationJson(
      requiredEnvironment('DOSVIT_IDENTITY_MANIFEST_PATH'),
      'manifest',
      createError,
      'IDENTITY_INPUT_UNREADABLE',
      'Identity',
    ),
  )
  assertIdentityMigrationManifest({
    manifest,
    source: source.source,
    rawChecksum: source.rawChecksum,
  })
  const plan = buildIdentityMigrationPlan({
    municipalityId: source.source.municipalityId,
    logtoOrganizationId: source.source.logtoOrganizationId,
    source: source.source.identities,
    decisions: source.source.decisions,
  })

  let client: Client | undefined
  let directory = unreachableDirectory
  let target = unreachableTarget
  const requiresApplyAdapters =
    mode === 'apply' && plan.counts['manual-review'] === 0
  if (requiresApplyAdapters) {
    const logto = loadLogtoManagementConfig(process.env)
    const remoteOptions = {
      endpoint: logto.endpoint,
      apiIndicator: logto.managementApiIndicator,
      clientId: logto.clientId,
      clientSecret: logto.clientSecret,
    }
    directory = createLogtoIdentityMigrationDirectory({
      management: createRemoteLogtoManagementPort(remoteOptions),
      memberships: createRemoteOrganizationMembershipPort(remoteOptions),
      linkedIdentities: createRemoteLogtoLinkedIdentityPort(remoteOptions),
      inviterId: requiredEnvironment(
        'DOSVIT_IDENTITY_MIGRATION_INVITER_USER_ID',
      ),
      hmacKey: requiredEnvironment('DOSVIT_IDENTITY_MIGRATION_HMAC_KEY'),
    })
    client = new Client({
      connectionString: requiredEnvironment(
        'DOSVIT_IDENTITY_TENANT_DATABASE_URL',
      ),
      application_name: 'dosvit-identity-legacy-migration',
    })
    await client.connect()
    target = createPostgresIdentityMigrationTarget(client)
  }

  try {
    const result = await executeIdentityMigration({
      mode,
      manifest,
      plan,
      providerConnectors: source.source.providerConnectors,
      directory,
      target,
    })
    console.log(
      JSON.stringify(
        {
          status: result.status,
          municipalityId: source.source.municipalityId,
          municipalityKey: source.source.municipalityKey,
          sourceChecksum: source.rawChecksum,
          manifestChecksum: createMigrationScope(manifest).manifestChecksum,
          counts: result.counts,
          projection: result.projection,
        },
        null,
        2,
      ),
    )
    if (result.status === 'blocked') process.exitCode = 1
  } finally {
    await client?.end()
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    const failure =
      error instanceof MigrationOperationalError
        ? { code: error.code, message: error.message }
        : {
            code: 'IDENTITY_MIGRATION_FAILED',
            message: 'Identity migration failed with an unexpected safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
