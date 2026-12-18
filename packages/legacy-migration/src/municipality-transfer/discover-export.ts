import coreManifest from '../../../../migrations/legacy/core/2026-07-30.manifest.json'
import { createDeterministicTargetId } from '../migration-identity'
import { parseMigrationManifest } from '../migration-manifest'
import {
  captureCoreSnapshot,
  readCoreFeatureAssignments,
} from './core-snapshot'
import {
  mysqlConfiguration,
  queryTimeoutMs,
  withMysqlSnapshot,
} from './mysql-snapshot'
import { mysqlDatabaseNameSchema, TransferError } from './transfer-model'

const databaseCandidates = (alias: string, app: string, version: string) => {
  if (!/^[a-z0-9-]+$/u.test(app) || !/^[a-z0-9.+_-]+$/iu.test(version)) {
    throw new TransferError(
      'Core contains a module name or version outside the legacy database naming convention',
    )
  }
  const slug = version.toLowerCase().replace(/[^a-z0-9]+/gu, '-')
  const project = `${alias}-${app}-${slug}`
  return { app: `app-${project}`, prisma1: `${project}@production` }
}

export const discoverMunicipalityExport = async (municipalityKey: string) => {
  const separateCoreLogin =
    process.env.DOSVIT_CORE_MYSQL_HOST ||
    process.env.DOSVIT_CORE_MYSQL_USER !== undefined ||
    process.env.DOSVIT_CORE_MYSQL_PASSWORD !== undefined
  const core = await captureCoreSnapshot({
    municipalityKey,
    core: {
      database: mysqlDatabaseNameSchema.parse(
        process.env.DOSVIT_CORE_MYSQL_DATABASE ?? 'coreapi',
      ),
      mysqlEnvPrefix: separateCoreLogin ? 'DOSVIT_CORE_MYSQL' : 'DOSVIT_MYSQL',
    },
  })
  if (!core) throw new TransferError('Core snapshot is unavailable')
  const legacyId = String(core.municipality.id)
  if (!/^\d+$/u.test(legacyId))
    throw new TransferError('Core returned an invalid legacy municipality ID')
  const municipalityId = createDeterministicTargetId(
    parseMigrationManifest(coreManifest),
    {
      entityType: 'municipality',
      legacyId,
    },
  )
  const layout = process.env.DOSVIT_MYSQL_DATABASE_LAYOUT ?? 'auto'
  if (layout !== 'auto' && layout !== 'app' && layout !== 'prisma1') {
    throw new TransferError(
      'Set DOSVIT_MYSQL_DATABASE_LAYOUT to auto, app, or prisma1',
    )
  }
  const { features: assignments, outsideCatalog } = readCoreFeatureAssignments(
    core.assignments,
  )
  const unsupported = outsideCatalog.find(
    ({ legacyName }) => legacyName !== 'open-rada',
  )
  if (unsupported)
    throw new TransferError(
      `Core has an installed module outside the migration catalog: ${unsupported.legacyName}`,
    )
  const exportOmissions = outsideCatalog.map((assignment) => ({
    ...assignment,
    reason: 'outside-migration-catalog' as const,
  }))
  const installed = assignments.map((entry) => {
    const names = databaseCandidates(
      municipalityKey,
      entry.legacyName,
      entry.version,
    )
    const candidates = (
      layout === 'auto' ? Object.values(names) : [names[layout]]
    ).filter((name) => mysqlDatabaseNameSchema.safeParse(name).success)
    return { ...entry, candidates }
  })
  const names = installed.flatMap(({ candidates }) => candidates)
  const visible = names.length
    ? await withMysqlSnapshot(
        await mysqlConfiguration('information_schema', 'DOSVIT_MYSQL'),
        async (connection) =>
          connection.queryRows(
            'SELECT SCHEMA_NAME AS name FROM information_schema.SCHEMATA WHERE SCHEMA_NAME IN (?)',
            [names],
            queryTimeoutMs,
          ),
        'Legacy feature database discovery',
      )
    : []
  if (names.length && !visible.length) {
    throw new TransferError(
      'The DOSVIT_MYSQL connection cannot see any assigned feature databases. Check the server and grant the account SELECT access to the municipality’s feature databases',
    )
  }
  const databases = new Set(visible.map(({ name }) => name))
  const featuresByKey = new Map<
    (typeof installed)[number]['feature'],
    typeof installed
  >()
  for (const entry of installed) {
    const versions = featuresByKey.get(entry.feature) ?? []
    versions.push(entry)
    featuresByKey.set(entry.feature, versions)
  }
  const features = [...featuresByKey].map(([feature, versions]) => {
    const matches = new Map<string, (typeof installed)[number]>()
    for (const entry of versions) {
      const { candidates } = entry
      const matching = candidates.filter((name) => databases.has(name))
      if (matching.length > 1) {
        throw new TransferError(
          `Found both legacy database layouts for ${feature}. Set DOSVIT_MYSQL_DATABASE_LAYOUT for the deployment`,
        )
      }
      if (
        matching[0] &&
        (entry.status === 'active' || !matches.has(matching[0]))
      )
        matches.set(matching[0], entry)
    }
    if (matches.size > 1)
      throw new TransferError(
        `Core has several readable legacy databases for ${feature}`,
      )
    const match = matches.entries().next()
    if (match.done)
      throw new TransferError(
        `No readable legacy database matches the Core assignment for ${feature}`,
      )
    const [database, { legacyName, version, status }] = match.value
    return {
      feature,
      legacyName,
      version,
      status,
      database,
      mysqlEnvPrefix: 'DOSVIT_MYSQL',
      localObjects: [],
    }
  })
  const unreadableAssignments = installed
    .filter(
      ({ candidates }) =>
        !candidates.some((candidate) => databases.has(candidate)),
    )
    .map(({ legacyName, version, status }) => ({
      legacyName,
      version,
      status,
      reason: 'unreadable-redundant-assignment' as const,
    }))
  const omissions = [...exportOmissions, ...unreadableAssignments]
  return {
    municipalityKey,
    municipalityId,
    features,
    core: omissions.length ? { ...core, exportOmissions: omissions } : core,
  }
}
