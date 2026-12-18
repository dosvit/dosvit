import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'

import { Client } from 'pg'

import {
  checkProductionDeploymentArtifacts,
  writeProductionDeploymentArtifacts,
} from './production-deployment-artifact-files'
import { createProductionDeploymentArtifacts } from './production-deployment-artifacts'
import {
  createProductionDeploymentFleet,
  createProductionDeploymentFleetInputFromRegistry,
  type ProductionFleetRegistryRow,
} from './production-deployment-fleet'
import { assertProductionPostgresUrl } from './production-runtime'

type GeneratorArguments = {
  readonly outputDirectory: string
  readonly check: boolean
  readonly inputPath?: string
  readonly platformRegistry: boolean
  readonly adminDomainSuffix?: string
  readonly apiHostname?: string
  readonly apiTlsSecretName?: string
  readonly identityHostname?: string
  readonly identityTlsSecretName?: string
  readonly logtoPublicApplicationId?: string
  readonly logtoAdminApplicationId?: string
  readonly logtoAdminIdTokenAudience?: string
  readonly logtoSystemOrganizationId?: string
}

const usage = `Generate the deterministic DOSVIT production fleet overlay.

Explicit reviewed input:
  bun run deployment:generate:fleet -- --input PATH --output DIRECTORY [--check]

Ready non-test municipalities from the platform registry:
  DOSVIT_PLATFORM_DATABASE_URL=... bun run deployment:generate:fleet -- \\
    --platform-registry --admin-domain-suffix HOST --api-hostname HOST \\
    --identity-hostname HOST --logto-public-application-id ID \\
    --logto-admin-application-id ID --logto-admin-id-token-audience AUDIENCE \\
    --logto-system-organization-id ID --output DIRECTORY \\
    [--api-tls-secret-name NAME] [--identity-tls-secret-name NAME] [--check]
`

const parseArguments = (arguments_: readonly string[]): GeneratorArguments => {
  const values = new Map<string, string>()
  let check = false
  let platformRegistry = false

  for (let index = 0; index < arguments_.length; index += 1) {
    const argument = arguments_[index]
    if (argument === '--check') {
      check = true
      continue
    }
    if (argument === '--platform-registry') {
      platformRegistry = true
      continue
    }
    if (!argument?.startsWith('--')) {
      throw new Error(
        `Unexpected argument ${argument ?? '(missing)'}.\n\n${usage}`,
      )
    }
    const value = arguments_[index + 1]
    if (!value || value.startsWith('--')) {
      throw new Error(`${argument} requires a value.\n\n${usage}`)
    }
    if (values.has(argument)) {
      throw new Error(`${argument} may be provided only once.`)
    }
    values.set(argument, value)
    index += 1
  }

  const knownOptions = new Set([
    '--input',
    '--output',
    '--admin-domain-suffix',
    '--api-hostname',
    '--api-tls-secret-name',
    '--identity-hostname',
    '--identity-tls-secret-name',
    '--logto-public-application-id',
    '--logto-admin-application-id',
    '--logto-admin-id-token-audience',
    '--logto-system-organization-id',
  ])
  const unknown = [...values.keys()].filter((key) => !knownOptions.has(key))
  if (unknown.length > 0) {
    throw new Error(`Unknown options: ${unknown.join(', ')}.\n\n${usage}`)
  }

  const outputDirectory = values.get('--output')
  const inputPath = values.get('--input')
  if (!outputDirectory) throw new Error(`--output is required.\n\n${usage}`)
  if (platformRegistry === Boolean(inputPath)) {
    throw new Error(
      `Choose exactly one source: --input or --platform-registry.\n\n${usage}`,
    )
  }

  const adminDomainSuffix = values.get('--admin-domain-suffix')
  const apiHostname = values.get('--api-hostname')
  const apiTlsSecretName = values.get('--api-tls-secret-name')
  const identityHostname = values.get('--identity-hostname')
  const identityTlsSecretName = values.get('--identity-tls-secret-name')
  const logtoPublicApplicationId = values.get('--logto-public-application-id')
  const logtoAdminApplicationId = values.get('--logto-admin-application-id')
  const logtoAdminIdTokenAudience = values.get(
    '--logto-admin-id-token-audience',
  )
  const logtoSystemOrganizationId = values.get('--logto-system-organization-id')
  const registryOptions = [
    adminDomainSuffix,
    apiHostname,
    apiTlsSecretName,
    identityHostname,
    identityTlsSecretName,
    logtoPublicApplicationId,
    logtoAdminApplicationId,
    logtoAdminIdTokenAudience,
    logtoSystemOrganizationId,
  ]
  if (inputPath && registryOptions.some(Boolean)) {
    throw new Error(
      `Registry-derived options cannot be combined with --input.\n\n${usage}`,
    )
  }
  const requiredRegistryOptions = [
    adminDomainSuffix,
    apiHostname,
    identityHostname,
    logtoPublicApplicationId,
    logtoAdminApplicationId,
    logtoAdminIdTokenAudience,
    logtoSystemOrganizationId,
  ]
  if (platformRegistry && requiredRegistryOptions.some((value) => !value)) {
    throw new Error(
      `Registry mode requires all hostname and Logto identity options.\n\n${usage}`,
    )
  }

  return {
    outputDirectory,
    check,
    platformRegistry,
    ...(inputPath ? { inputPath } : {}),
    ...(adminDomainSuffix ? { adminDomainSuffix } : {}),
    ...(apiHostname ? { apiHostname } : {}),
    ...(apiTlsSecretName ? { apiTlsSecretName } : {}),
    ...(identityHostname ? { identityHostname } : {}),
    ...(identityTlsSecretName ? { identityTlsSecretName } : {}),
    ...(logtoPublicApplicationId ? { logtoPublicApplicationId } : {}),
    ...(logtoAdminApplicationId ? { logtoAdminApplicationId } : {}),
    ...(logtoAdminIdTokenAudience ? { logtoAdminIdTokenAudience } : {}),
    ...(logtoSystemOrganizationId ? { logtoSystemOrganizationId } : {}),
  }
}

const readJson = (path: string): unknown => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as unknown
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`Unable to read fleet input ${path}: ${message}`)
  }
}

const canonicalOutputDirectory = (path: string): string => {
  let existingAncestor = resolve(path)
  const missingSegments: string[] = []
  while (!existsSync(existingAncestor)) {
    const parent = dirname(existingAncestor)
    if (parent === existingAncestor) {
      throw new Error(`Unable to resolve output directory ${path}.`)
    }
    missingSegments.unshift(basename(existingAncestor))
    existingAncestor = parent
  }
  return join(realpathSync(existingAncestor), ...missingSegments)
}

const readPlatformRegistry = async (
  connectionString: string,
): Promise<readonly ProductionFleetRegistryRow[]> => {
  const client = new Client({
    connectionString: assertProductionPostgresUrl(
      connectionString,
      'DOSVIT_PLATFORM_DATABASE_URL',
    ),
    application_name: 'dosvit-production-deployment-generator',
    connectionTimeoutMillis: 5_000,
  })
  await client.connect()
  try {
    const result = await client.query<ProductionFleetRegistryRow>(`
      SELECT
        municipality.id,
        municipality.key,
        domain.hostname,
        domain.is_primary AS "isPrimary"
      FROM municipalities AS municipality
      INNER JOIN tenant_databases AS tenant_database
        ON tenant_database.municipality_id = municipality.id
       AND tenant_database.status = 'ready'
      INNER JOIN municipality_domains AS domain
        ON domain.municipality_id = municipality.id
      WHERE municipality.is_test = false
      ORDER BY municipality.key, domain.hostname
    `)
    return result.rows
  } finally {
    await client.end()
  }
}

const loadInput = async (arguments_: GeneratorArguments): Promise<unknown> => {
  if (arguments_.inputPath) return readJson(resolve(arguments_.inputPath))

  const connectionString = process.env.DOSVIT_PLATFORM_DATABASE_URL?.trim()
  if (!connectionString) {
    throw new Error(
      'DOSVIT_PLATFORM_DATABASE_URL is required in --platform-registry mode.',
    )
  }
  const rows = await readPlatformRegistry(connectionString)
  return createProductionDeploymentFleetInputFromRegistry(rows, {
    adminDomainSuffix: arguments_.adminDomainSuffix ?? '',
    apiHostname: arguments_.apiHostname ?? '',
    ...(arguments_.apiTlsSecretName
      ? { apiTlsSecretName: arguments_.apiTlsSecretName }
      : {}),
    identityHostname: arguments_.identityHostname ?? '',
    ...(arguments_.identityTlsSecretName
      ? { identityTlsSecretName: arguments_.identityTlsSecretName }
      : {}),
    logtoPublicApplicationId: arguments_.logtoPublicApplicationId ?? '',
    logtoAdminApplicationId: arguments_.logtoAdminApplicationId ?? '',
    logtoAdminIdTokenAudience: arguments_.logtoAdminIdTokenAudience ?? '',
    logtoSystemOrganizationId: arguments_.logtoSystemOrganizationId ?? '',
  })
}

const run = async (): Promise<void> => {
  if (process.argv.slice(2).includes('--help')) {
    console.info(usage)
    return
  }
  const arguments_ = parseArguments(process.argv.slice(2))
  const projectRoot = resolve(import.meta.dir, '../../..')
  const outputDirectory = canonicalOutputDirectory(arguments_.outputDirectory)
  const baseDirectory = realpathSync(resolve(projectRoot, 'infra/k8s/base'))
  const relativeBase = relative(outputDirectory, baseDirectory)
    .split(sep)
    .join('/')
  const kustomizeBasePath = relativeBase.startsWith('.')
    ? relativeBase
    : `./${relativeBase}`
  const fleet = createProductionDeploymentFleet(await loadInput(arguments_))
  const artifacts = createProductionDeploymentArtifacts(fleet, {
    kustomizeBasePath,
  })

  if (arguments_.check) {
    const errors = checkProductionDeploymentArtifacts(
      outputDirectory,
      artifacts,
    )
    if (errors.length > 0) throw new Error(errors.join('\n'))
    console.info(
      `Production fleet overlay is current for ${fleet.municipalities.length} municipalities.`,
    )
    return
  }

  writeProductionDeploymentArtifacts(outputDirectory, artifacts)
  console.info(
    `Generated production fleet overlay for ${fleet.municipalities.length} municipalities at ${outputDirectory}.`,
  )
}

if (import.meta.main) {
  await run()
}
