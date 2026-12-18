import { constants } from 'node:fs'
import { open, realpath } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { loadLogtoManagementConfig } from '@dosvit/auth-logto/config'
import { createRemoteLogtoManagementPort } from '@dosvit/auth-logto/management-api'
import { createRemoteOrganizationMembershipPort } from '@dosvit/auth-logto/organization-membership'
import { loadTenantMigrationPlan } from '@dosvit/database/tenant-migration-plan'
import type { ClientConfig } from 'pg'
import { z } from 'zod'

import { retainedFeatureMigrationKeys } from './migration-catalog'
import {
  createSignedMunicipalityFeatureCutoverEvidence,
  type MunicipalityFeatureCutoverWorkspace,
} from './municipality-blue-green-cutover-evidence'
import {
  type MunicipalityFreshTargetBundle,
  parseMunicipalityFreshTargetBundle,
  requiredMunicipalityCutoverAuthorities,
} from './municipality-blue-green-model'
import {
  applyMunicipalityFreshTargetOperation,
  inspectMunicipalityFreshTargetOperation,
  parseMunicipalityFreshTargetOperatorRequest,
} from './municipality-blue-green-operator'
import { createFileMunicipalityFreshTargetOperatorReceiptStore } from './municipality-blue-green-operator-receipt-store'
import { createPostgresMunicipalityCandidateImportRoleSealer } from './municipality-candidate-import-role-sealer'
import { createMunicipalityCandidateObjectConditionalS3Client } from './municipality-candidate-object-conditional-s3'
import { createPostgresMunicipalityFreshTargetAttemptLease } from './municipality-fresh-target-attempt-lease'
import { createPostgresLogtoMunicipalityLiveIdentityReconciler } from './municipality-live-identity-reconciliation'
import { loadMunicipalityPrerequisiteEvidence } from './municipality-prerequisite-evidence'
import {
  checksumMunicipalityRuntimeFleetAuthorities,
  createMunicipalityPreviewCandidateProbe,
  type MunicipalityRuntimeCredentialConnection,
  type MunicipalityRuntimeFleetReadinessAuthority,
  type MunicipalityRuntimePreviewFleetReadinessAttestation,
  type MunicipalityRuntimeWriteProbeContract,
  municipalityRuntimePreviewFleetReadinessAttestationPayloadSchema,
} from './municipality-runtime-credential-readiness'
import { inspectPostgresMunicipalityFreshCandidate } from './postgres-municipality-blue-green-admission'
import { createPostgresMunicipalityFreshTargetRouteSwitch } from './postgres-municipality-fresh-target-route-switch'
import { createPostgresS3MunicipalityCandidateReconciler } from './postgres-s3-municipality-candidate-reconciler'
import { createReviewedWorkspaceMunicipalityFeatureImporter } from './reviewed-workspace-municipality-feature-importer'
import { createBunLegacyS3BucketClient } from './s3-object-transfer/s3-bucket-client'

type Environment = Readonly<Record<string, string | undefined>>

const absolutePathSchema = z.string().min(1).max(4_096).refine(isAbsolute)
const environmentNameSchema = z
  .string()
  .regex(/^DOSVIT_[A-Z0-9_]+$/u)
  .max(200)
const migrationKeySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
const positiveBoundSchema = z
  .number()
  .int()
  .positive()
  .max(Number.MAX_SAFE_INTEGER)
const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)

const prerequisiteWorkspaceSchema = z
  .object({
    planPath: absolutePathSchema,
    directory: absolutePathSchema,
  })
  .strict()

const cutoverWorkspaceSchema = prerequisiteWorkspaceSchema
  .extend({
    featureKey: migrationKeySchema,
    executionSigningPrivateKeyPath: absolutePathSchema,
    approvalSigningPrivateKeyPath: absolutePathSchema,
  })
  .strict()

const featureWorkspaceSchema = z
  .object({
    featureKey: z.enum(retainedFeatureMigrationKeys),
    manifestPath: absolutePathSchema,
    sourcePath: absolutePathSchema,
    decisionsPath: absolutePathSchema.optional(),
    environmentVariables: z.array(environmentNameSchema).max(200),
  })
  .strict()
  .superRefine((workspace, context) => {
    if (
      new Set(workspace.environmentVariables).size !==
        workspace.environmentVariables.length ||
      workspace.environmentVariables.some((name, index, names) =>
        index === 0 ? false : (names[index - 1] ?? '') >= name,
      )
    ) {
      context.addIssue({
        code: 'custom',
        path: ['environmentVariables'],
        message: 'Feature environment variable names must be unique and sorted',
      })
    }
  })

export const municipalityBlueGreenOperatorConfigSchema = z
  .object({
    kind: z.literal('dosvit-municipality-blue-green-operator-config/v1'),
    bundlePath: absolutePathSchema,
    requestPath: absolutePathSchema,
    receiptDirectory: absolutePathSchema,
    workspaceRoot: absolutePathSchema,
    bunExecutable: absolutePathSchema,
    prerequisites: z
      .object({
        core: prerequisiteWorkspaceSchema,
        identity: prerequisiteWorkspaceSchema,
      })
      .strict(),
    runtimeReadiness: z
      .object({
        fleetAuthoritiesPath: absolutePathSchema,
        previewFleetAttestationsPath: absolutePathSchema,
        maximumFleetAttestationAgeMs: positiveBoundSchema
          .min(1_000)
          .max(3_600_000),
        maximumIdentityActors: positiveBoundSchema.max(100_000),
      })
      .strict(),
    cutoverWorkspaces: z.array(cutoverWorkspaceSchema).min(1).max(24),
    featureWorkspaces: z.array(featureWorkspaceSchema).max(23),
    limits: z
      .object({
        objectBytes: positiveBoundSchema,
        objectCount: positiveBoundSchema,
        singleObjectBytes: positiveBoundSchema,
        postgresBytes: positiveBoundSchema,
        postgresRows: positiveBoundSchema,
        featureManifestBytes: positiveBoundSchema,
        featureSourceBytes: positiveBoundSchema,
        featureOutputBytes: positiveBoundSchema,
        featureTimeoutMs: positiveBoundSchema,
        s3OperationTimeoutMs: positiveBoundSchema.max(300_000),
      })
      .strict(),
  })
  .strict()

export type MunicipalityBlueGreenOperatorConfig = z.infer<
  typeof municipalityBlueGreenOperatorConfigSchema
>

const hasControlCharacter = (value: string): boolean =>
  [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0
    return codePoint <= 31 || codePoint === 127
  })

const required = (environment: Environment, name: string): string => {
  const value = environment[name]
  if (
    !value ||
    value !== value.trim() ||
    value.length > 16_384 ||
    hasControlCharacter(value)
  ) {
    throw new Error(`Invalid required blue-green operator setting ${name}`)
  }
  return value
}

const readJsonArtifact = async (
  configuredPath: string,
  maximumBytes = 64 * 1024 * 1024,
): Promise<unknown> => {
  if (!isAbsolute(configuredPath)) {
    throw new Error('Blue-green operator artifact path must be absolute')
  }
  let handle: Awaited<ReturnType<typeof open>> | undefined
  try {
    const path = await realpath(configuredPath)
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    const metadata = await handle.stat()
    const expectedUid = process.getuid?.()
    if (
      !metadata.isFile() ||
      metadata.size < 1 ||
      metadata.size > maximumBytes ||
      metadata.nlink !== 1 ||
      (expectedUid !== undefined && metadata.uid !== expectedUid)
    ) {
      throw new Error('invalid artifact')
    }
    return JSON.parse((await handle.readFile()).toString('utf8')) as unknown
  } catch {
    throw new Error('Blue-green operator artifact is not bounded readable JSON')
  } finally {
    await handle?.close().catch(() => undefined)
  }
}

const loopback = (hostname: string): boolean =>
  ['127.0.0.1', '::1', '[::1]', 'localhost'].includes(hostname.toLowerCase())

const postgresAuthority = (url: URL): string =>
  `${url.hostname.toLowerCase()}:${url.port || '5432'}`

const postgresConfig = (input: {
  readonly raw: string
  readonly expectedAuthority?: string
  readonly expectedDatabaseName?: string
  readonly expectedUser?: string
}): ClientConfig => {
  let url: URL
  try {
    url = new URL(input.raw)
  } catch {
    throw new Error('Blue-green PostgreSQL URL is invalid')
  }
  const databaseName = decodeURIComponent(url.pathname.slice(1))
  const user = decodeURIComponent(url.username)
  const remote = !loopback(url.hostname)
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    !databaseName ||
    databaseName.includes('/') ||
    !user ||
    (remote && url.searchParams.get('sslmode') !== 'verify-full') ||
    (input.expectedAuthority &&
      postgresAuthority(url) !== input.expectedAuthority) ||
    (input.expectedDatabaseName &&
      databaseName !== input.expectedDatabaseName) ||
    (input.expectedUser && user !== input.expectedUser)
  ) {
    throw new Error(
      'Blue-green PostgreSQL URL differs from its reviewed physical target',
    )
  }
  return { connectionString: input.raw, connectionTimeoutMillis: 5_000 }
}

const runtimeCredentialConnection = (input: {
  readonly raw: string
  readonly authority: string
  readonly databaseName: string
  readonly role: string
}): MunicipalityRuntimeCredentialConnection => {
  postgresConfig({
    raw: input.raw,
    expectedAuthority: input.authority,
    expectedDatabaseName: input.databaseName,
    expectedUser: input.role,
  })
  const url = new URL(input.raw)
  const parameters = [...url.searchParams.keys()]
  if (
    !url.password ||
    parameters.some((name) => name !== 'sslmode') ||
    new Set(parameters).size !== parameters.length
  ) {
    throw new Error(
      'Blue-green runtime credential differs from its reviewed route',
    )
  }
  return {
    host: url.hostname,
    port: Number(url.port || '5432'),
    password: decodeURIComponent(url.password),
    connectionTimeoutMillis: 5_000,
    ...(loopback(url.hostname)
      ? {}
      : { ssl: { rejectUnauthorized: true, servername: url.hostname } }),
  }
}

const runtimeFleetAuthorityArtifactSchema = z
  .array(
    z
      .object({
        consumer: z.enum(['api', 'jobs']),
        keyId: checksumSchema,
        publicKeySpkiBase64: z.string().min(1).max(1_024),
      })
      .strict(),
  )
  .length(2)

const runtimePreviewAttestationArtifactSchema = z
  .array(
    z
      .object({
        payload:
          municipalityRuntimePreviewFleetReadinessAttestationPayloadSchema,
        keyId: checksumSchema,
        signatureBase64: z.string().min(1).max(1_024),
      })
      .strict(),
  )
  .length(2)

const runtimeWriteProbe = (
  operationId: string,
): MunicipalityRuntimeWriteProbeContract => ({
  read: { text: 'select id from public.cutover_write_probe limit 1' },
  writes: [
    {
      kind: 'insert',
      text: 'insert into public.cutover_write_probe (id, note) values ($1, $2)',
      values: [operationId, 'preview-readiness'],
    },
    {
      kind: 'update',
      text: 'update public.cutover_write_probe set note = $2 where id = $1',
      values: [operationId, 'preview-readiness-updated'],
    },
    {
      kind: 'delete',
      text: 'delete from public.cutover_write_probe where id = $1',
      values: [operationId],
    },
  ],
})

const s3Config = (input: {
  readonly environment: Environment
  readonly bundle: MunicipalityFreshTargetBundle
  readonly expectedOrigin: string
  readonly operationTimeoutMs: number
}) => {
  const endpoint = required(input.environment, 'DOSVIT_BLUE_GREEN_S3_ENDPOINT')
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    throw new Error('Blue-green S3 endpoint is invalid')
  }
  const bucket = required(input.environment, 'DOSVIT_BLUE_GREEN_S3_BUCKET')
  if (
    url.origin !== input.expectedOrigin ||
    (url.protocol !== 'https:' && !loopback(url.hostname)) ||
    bucket !== input.bundle.objectNamespace.bucket
  ) {
    throw new Error('Blue-green S3 endpoint differs from its reviewed target')
  }
  return {
    endpoint,
    accessKeyId: required(input.environment, 'DOSVIT_BLUE_GREEN_S3_ACCESS_KEY'),
    secretAccessKey: required(
      input.environment,
      'DOSVIT_BLUE_GREEN_S3_SECRET_KEY',
    ),
    region: required(input.environment, 'DOSVIT_BLUE_GREEN_S3_REGION'),
    bucket,
    operationTimeoutMs: input.operationTimeoutMs,
  }
}

const featureEnvironmentPrefix = (featureKey: string): string =>
  featureKey.replaceAll('-', '_').toUpperCase()

const operatorFeatureWorkspaces = (input: {
  readonly config: MunicipalityBlueGreenOperatorConfig
  readonly bundle: MunicipalityFreshTargetBundle
  readonly environment: Environment
  readonly candidateImportDatabaseUrl: string
  readonly importS3: {
    readonly endpoint: string
    readonly accessKeyId: string
    readonly secretAccessKey: string
    readonly region: string
    readonly bucket: string
  }
}) => {
  const expected = input.bundle.featureManifests.map(
    ({ featureKey }) => featureKey,
  )
  if (
    input.config.featureWorkspaces
      .map(({ featureKey }) => featureKey)
      .join('\u0000') !== expected.join('\u0000')
  ) {
    throw new Error(
      'Blue-green feature workspaces do not exactly match the bundle',
    )
  }
  const protectedEnvironment = new Set([
    'DOSVIT_MIGRATION_TARGET_S3_ENDPOINT',
    'DOSVIT_MIGRATION_TARGET_S3_ACCESS_KEY',
    'DOSVIT_MIGRATION_TARGET_S3_SECRET_KEY',
    'DOSVIT_MIGRATION_TARGET_S3_REGION',
    'DOSVIT_MIGRATION_TARGET_S3_BUCKET',
    'DOSVIT_MIGRATION_S3_MAX_OBJECT_BYTES',
    'DOSVIT_MIGRATION_S3_MAX_INVENTORY_OBJECTS',
    'DOSVIT_MIGRATION_S3_MAX_INVENTORY_BYTES',
    'DOSVIT_MIGRATION_S3_OPERATION_TIMEOUT_MS',
  ])
  return input.config.featureWorkspaces.map((workspace) => {
    const tenantUrlName = `DOSVIT_${featureEnvironmentPrefix(workspace.featureKey)}_TENANT_DATABASE_URL`
    if (
      workspace.environmentVariables.includes(tenantUrlName) ||
      workspace.environmentVariables.some(
        (name) =>
          protectedEnvironment.has(name) ||
          name.startsWith('DOSVIT_BLUE_GREEN_'),
      )
    ) {
      throw new Error(
        `Blue-green feature ${workspace.featureKey} cannot override its candidate target`,
      )
    }
    const environment: Record<string, string> = {
      [tenantUrlName]: input.candidateImportDatabaseUrl,
      DOSVIT_MIGRATION_TARGET_S3_ENDPOINT: input.importS3.endpoint,
      DOSVIT_MIGRATION_TARGET_S3_ACCESS_KEY: input.importS3.accessKeyId,
      DOSVIT_MIGRATION_TARGET_S3_SECRET_KEY: input.importS3.secretAccessKey,
      DOSVIT_MIGRATION_TARGET_S3_REGION: input.importS3.region,
      DOSVIT_MIGRATION_TARGET_S3_BUCKET: input.importS3.bucket,
      DOSVIT_MIGRATION_S3_MAX_OBJECT_BYTES: String(
        input.config.limits.singleObjectBytes,
      ),
      DOSVIT_MIGRATION_S3_MAX_INVENTORY_OBJECTS: String(
        input.config.limits.objectCount,
      ),
      DOSVIT_MIGRATION_S3_MAX_INVENTORY_BYTES: String(
        input.config.limits.objectBytes,
      ),
      DOSVIT_MIGRATION_S3_OPERATION_TIMEOUT_MS: String(
        input.config.limits.s3OperationTimeoutMs,
      ),
    }
    for (const name of workspace.environmentVariables) {
      environment[name] = required(input.environment, name)
    }
    return {
      featureKey: workspace.featureKey,
      manifestPath: workspace.manifestPath,
      sourcePath: workspace.sourcePath,
      ...(workspace.decisionsPath
        ? { decisionsPath: workspace.decisionsPath }
        : {}),
      environment,
    }
  })
}

const loadCutoverWorkspaces = async (input: {
  readonly config: MunicipalityBlueGreenOperatorConfig
  readonly bundle: MunicipalityFreshTargetBundle
}): Promise<readonly MunicipalityFeatureCutoverWorkspace[]> => {
  const expected = requiredMunicipalityCutoverAuthorities(input.bundle).map(
    ({ featureKey }) => featureKey,
  )
  if (
    input.config.cutoverWorkspaces
      .map(({ featureKey }) => featureKey)
      .join('\u0000') !== expected.join('\u0000')
  ) {
    throw new Error(
      'Blue-green cutover workspaces do not exactly match the bundle authorities',
    )
  }
  if (
    input.config.cutoverWorkspaces[0]?.planPath !==
      input.config.prerequisites.core.planPath ||
    input.config.cutoverWorkspaces[0]?.directory !==
      input.config.prerequisites.core.directory
  ) {
    throw new Error(
      'Blue-green Core prerequisite and cutover authority must share one journal',
    )
  }
  if (
    input.config.cutoverWorkspaces[1]?.featureKey !== 'identity' ||
    input.config.cutoverWorkspaces[1]?.planPath !==
      input.config.prerequisites.identity.planPath ||
    input.config.cutoverWorkspaces[1]?.directory !==
      input.config.prerequisites.identity.directory
  ) {
    throw new Error(
      'Blue-green Identity prerequisite and cutover authority must share one journal',
    )
  }
  return Promise.all(
    input.config.cutoverWorkspaces.map(async (workspace) => ({
      plan: (await readJsonArtifact(
        workspace.planPath,
        2 * 1024 * 1024,
      )) as MunicipalityFeatureCutoverWorkspace['plan'],
      directory: workspace.directory,
      executionSigningPrivateKeyPath: workspace.executionSigningPrivateKeyPath,
      approvalSigningPrivateKeyPath: workspace.approvalSigningPrivateKeyPath,
    })),
  )
}

const systemEnvironment = (environment: Environment): Record<string, string> =>
  Object.fromEntries(
    ['LANG', 'LC_ALL', 'PATH', 'SSL_CERT_DIR', 'SSL_CERT_FILE', 'TMPDIR', 'TZ']
      .map((name) => [name, environment[name]] as const)
      .filter((entry): entry is readonly [string, string] => Boolean(entry[1])),
  )

export type MunicipalityBlueGreenOperatorResult =
  | Awaited<ReturnType<typeof inspectMunicipalityFreshTargetOperation>>
  | Awaited<ReturnType<typeof applyMunicipalityFreshTargetOperation>>

/** Production CLI boundary. No password, key bytes, or artifact paths return. */
export const runMunicipalityBlueGreenOperator = async (
  environment: Environment = process.env,
): Promise<MunicipalityBlueGreenOperatorResult> => {
  const mode = required(environment, 'DOSVIT_BLUE_GREEN_OPERATOR_MODE')
  if (mode !== 'inspect' && mode !== 'apply') {
    throw new Error('Blue-green operator mode must be inspect or apply')
  }
  const config = municipalityBlueGreenOperatorConfigSchema.parse(
    await readJsonArtifact(
      required(environment, 'DOSVIT_BLUE_GREEN_OPERATOR_CONFIG_PATH'),
      8 * 1024 * 1024,
    ),
  )
  const [rawBundle, rawRequest] = await Promise.all([
    readJsonArtifact(config.bundlePath),
    readJsonArtifact(config.requestPath, 2 * 1024 * 1024),
  ])
  const bundle = parseMunicipalityFreshTargetBundle(rawBundle)
  const request = parseMunicipalityFreshTargetOperatorRequest(rawRequest)
  const platform = postgresConfig({
    raw: required(environment, 'DOSVIT_BLUE_GREEN_PLATFORM_DATABASE_URL'),
    expectedAuthority:
      request.candidateInfrastructure.platformPostgresAuthority,
    expectedUser: request.candidateInfrastructure.platformAdminRole,
  })
  const candidateDatabaseUrl = required(
    environment,
    'DOSVIT_BLUE_GREEN_CANDIDATE_ADMIN_DATABASE_URL',
  )
  const candidate = postgresConfig({
    raw: candidateDatabaseUrl,
    expectedAuthority: request.candidateInfrastructure.postgresAuthority,
    expectedDatabaseName: bundle.candidateRoute.databaseName,
    expectedUser: request.candidateInfrastructure.candidateAdminRole,
  })
  const s3 = s3Config({
    environment,
    bundle,
    expectedOrigin: request.candidateInfrastructure.objectStoreOrigin,
    operationTimeoutMs: config.limits.s3OperationTimeoutMs,
  })
  const tenantMigrationPlan = loadTenantMigrationPlan()
  const baseObjects = createBunLegacyS3BucketClient(s3)
  const conditionalObjects =
    createMunicipalityCandidateObjectConditionalS3Client(s3, {
      baseClient: baseObjects,
    })
  const receiptStore =
    await createFileMunicipalityFreshTargetOperatorReceiptStore(
      config.receiptDirectory,
    )
  const corePlan = await readJsonArtifact(
    config.prerequisites.core.planPath,
    2 * 1024 * 1024,
  )
  const identityPlan = await readJsonArtifact(
    config.prerequisites.identity.planPath,
    2 * 1024 * 1024,
  )
  const loadPrerequisiteEvidence = () =>
    loadMunicipalityPrerequisiteEvidence({
      bundle,
      core: {
        plan: corePlan,
        directory: config.prerequisites.core.directory,
      },
      identity: {
        plan: identityPlan,
        directory: config.prerequisites.identity.directory,
      },
    })
  const inspectCandidate = async ({
    prerequisiteEvidence,
  }: {
    readonly prerequisiteEvidence: Awaited<
      ReturnType<typeof loadPrerequisiteEvidence>
    >
  }) => {
    return inspectPostgresMunicipalityFreshCandidate({
      bundle,
      platform,
      candidate,
      tenantMigrationPlan,
      prerequisiteEvidence: prerequisiteEvidence.prerequisites,
      objects: {
        client: baseObjects,
        maximumBytes: config.limits.objectBytes,
        maximumObjects: config.limits.objectCount,
      },
    })
  }
  if (mode === 'inspect') {
    return inspectMunicipalityFreshTargetOperation({
      bundle,
      request,
      receiptStore,
      loadPrerequisiteEvidence,
      inspectCandidate,
    })
  }

  const candidateImportDatabaseUrl = required(
    environment,
    'DOSVIT_BLUE_GREEN_CANDIDATE_IMPORT_DATABASE_URL',
  )
  postgresConfig({
    raw: candidateImportDatabaseUrl,
    expectedAuthority: request.candidateInfrastructure.postgresAuthority,
    expectedDatabaseName: bundle.candidateRoute.databaseName,
    expectedUser: request.candidateInfrastructure.candidateImportRole,
  })

  const attemptLease =
    createPostgresMunicipalityFreshTargetAttemptLease(platform)
  const reconciler = createPostgresS3MunicipalityCandidateReconciler({
    platform,
    candidate,
    attemptLease,
    tenantMigrationPlan,
    objects: {
      client: conditionalObjects,
      maximumBytes: config.limits.objectBytes,
      maximumObjectBytes: config.limits.singleObjectBytes,
      maximumObjects: config.limits.objectCount,
    },
    postgres: {
      maximumBytes: config.limits.postgresBytes,
      maximumRows: config.limits.postgresRows,
    },
  })
  const importRoleSealer = createPostgresMunicipalityCandidateImportRoleSealer({
    candidateAdmin: candidate,
  })
  const featureWorkspaces = operatorFeatureWorkspaces({
    config,
    bundle,
    environment,
    candidateImportDatabaseUrl,
    importS3: {
      endpoint: s3.endpoint,
      accessKeyId: required(
        environment,
        'DOSVIT_BLUE_GREEN_IMPORT_S3_ACCESS_KEY',
      ),
      secretAccessKey: required(
        environment,
        'DOSVIT_BLUE_GREEN_IMPORT_S3_SECRET_KEY',
      ),
      region: s3.region,
      bucket: s3.bucket,
    },
  })
  const evidence = createSignedMunicipalityFeatureCutoverEvidence(
    await loadCutoverWorkspaces({ config, bundle }),
  )
  const previewConnection = (consumer: 'api' | 'jobs') =>
    runtimeCredentialConnection({
      raw: required(
        environment,
        consumer === 'api'
          ? 'DOSVIT_BLUE_GREEN_API_PREVIEW_DATABASE_URL'
          : 'DOSVIT_BLUE_GREEN_JOBS_PREVIEW_DATABASE_URL',
      ),
      authority: request.candidateInfrastructure.postgresAuthority,
      databaseName: bundle.candidateRoute.databaseName,
      role: bundle.candidateRoute.databaseRole,
    })
  const previewProbe = {
    verify: async (input: {
      readonly bundle: unknown
      readonly completionChecksum: string
      readonly importCompletedAt: string
    }) => {
      const [rawAuthorities, rawAttestations] = await Promise.all([
        readJsonArtifact(
          config.runtimeReadiness.fleetAuthoritiesPath,
          64 * 1024,
        ),
        readJsonArtifact(
          config.runtimeReadiness.previewFleetAttestationsPath,
          256 * 1024,
        ),
      ])
      const fleetAuthorities = runtimeFleetAuthorityArtifactSchema.parse(
        rawAuthorities,
      ) as readonly MunicipalityRuntimeFleetReadinessAuthority[]
      if (
        checksumMunicipalityRuntimeFleetAuthorities(fleetAuthorities) !==
        bundle.runtimeFleetAuthorityChecksum
      ) {
        throw new Error(
          'Blue-green runtime fleet authorities differ from the bundle',
        )
      }
      const fleetAttestations = runtimePreviewAttestationArtifactSchema.parse(
        rawAttestations,
      ) as readonly MunicipalityRuntimePreviewFleetReadinessAttestation[]
      return createMunicipalityPreviewCandidateProbe({
        resolver: {
          resolve: ({ consumer, access, route }) => {
            if (
              access !== 'preview' ||
              route.municipalityId !== bundle.municipalityId ||
              route.clusterKey !== bundle.candidateRoute.clusterKey ||
              route.databaseName !== bundle.candidateRoute.databaseName ||
              route.databaseRole !== bundle.candidateRoute.databaseRole
            ) {
              throw new Error(
                'Blue-green runtime resolver received an unreviewed route',
              )
            }
            return previewConnection(consumer)
          },
        },
        probe: runtimeWriteProbe(request.operationId),
        fleetAttestations,
        fleetAuthorities,
        maximumFleetAttestationAgeMilliseconds:
          config.runtimeReadiness.maximumFleetAttestationAgeMs,
      }).verify(input)
    },
  }
  const liveIdentity = {
    verify: async (input: {
      readonly bundle: unknown
      readonly completionChecksum: string
      readonly importCompletedAt: string
      readonly signal?: AbortSignal
    }) => {
      const logto = loadLogtoManagementConfig({ ...environment })
      const logtoEndpoint = new URL(logto.endpoint)
      if (
        logtoEndpoint.origin !== request.candidateInfrastructure.logtoOrigin ||
        (logtoEndpoint.protocol !== 'https:' &&
          !loopback(logtoEndpoint.hostname))
      ) {
        throw new Error(
          'Blue-green Logto endpoint differs from its reviewed origin',
        )
      }
      const remoteLogto = {
        endpoint: logto.endpoint,
        apiIndicator: logto.managementApiIndicator,
        clientId: logto.clientId,
        clientSecret: logto.clientSecret,
      }
      return createPostgresLogtoMunicipalityLiveIdentityReconciler({
        candidatePreview: previewConnection('api'),
        management: createRemoteLogtoManagementPort(remoteLogto),
        memberships: createRemoteOrganizationMembershipPort(remoteLogto),
        maximumActors: config.runtimeReadiness.maximumIdentityActors,
      }).verify(input)
    },
  }
  return applyMunicipalityFreshTargetOperation({
    bundle,
    request,
    confirmation: required(
      environment,
      'DOSVIT_BLUE_GREEN_OPERATOR_CONFIRMATION',
    ),
    receiptStore,
    loadPrerequisiteEvidence,
    inspectCandidate,
    attemptLease,
    createImporter: ({ attemptSignal }) =>
      createReviewedWorkspaceMunicipalityFeatureImporter({
        workspaceRoot: config.workspaceRoot,
        bunExecutable: config.bunExecutable,
        features: featureWorkspaces,
        attemptLease,
        attemptSignal,
        systemEnvironment: systemEnvironment(environment),
        maximumManifestBytes: config.limits.featureManifestBytes,
        maximumSourceBytes: config.limits.featureSourceBytes,
        maximumOutputBytes: config.limits.featureOutputBytes,
        timeoutMs: config.limits.featureTimeoutMs,
      }),
    evidence,
    reconciler,
    importRoleSealer,
    previewProbe,
    liveIdentity,
    createRouteSwitch: ({ platformLeaseClient, activationMutation }) => {
      const concrete = createPostgresMunicipalityFreshTargetRouteSwitch({
        platform,
        candidateAdmin: candidate,
        activationPlatformClient: platformLeaseClient,
        activationMutation,
        // This adapter method is not exposed by the activation-only command.
        writeOpenMutation: {
          ...activationMutation,
          requestId: `${request.operationId}:write-open-reserved`,
        },
      })
      return {
        inspectActivation: concrete.inspectActivation,
        activate: concrete.activate,
      }
    },
  })
}

if (import.meta.main) {
  try {
    console.log(JSON.stringify(await runMunicipalityBlueGreenOperator()))
  } catch {
    console.error('Municipality blue-green operator refused')
    process.exitCode = 1
  }
}
