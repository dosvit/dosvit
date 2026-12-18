import { toTargetFeatureKey } from '../core-shell/build-core-shell-plan'
import {
  mysqlConfiguration,
  queryTimeoutMs,
  withMysqlSnapshot,
} from './mysql-snapshot'
import {
  type ExportPlan,
  featureKeySchema,
  TransferError,
} from './transfer-model'

type CoreAssignment = {
  legacyName: string
  version: string
  status: 'active' | 'inactive'
}
type RetainedAssignment = CoreAssignment & {
  feature: ExportPlan['features'][number]['feature']
}

export const readCoreFeatureAssignments = (
  links: readonly Readonly<Record<string, unknown>>[],
) => {
  const features: RetainedAssignment[] = []
  const outsideCatalog: CoreAssignment[] = []
  for (const row of links) {
    if (row.status !== 'active' && row.status !== 'inactive') continue
    if (
      typeof row.module_name !== 'string' ||
      typeof row.version !== 'string' ||
      !row.version
    ) {
      throw new TransferError('Invalid Core module name or version')
    }
    const key = toTargetFeatureKey(row.module_name)
    const feature = featureKeySchema.safeParse(key)
    const assignment: CoreAssignment = {
      legacyName: row.module_name,
      version: row.version,
      status: row.status,
    }
    if (feature.success) features.push({ ...assignment, feature: feature.data })
    else outsideCatalog.push(assignment)
  }
  return { features, outsideCatalog }
}

export const captureCoreSnapshot = async (
  plan: Pick<ExportPlan, 'core' | 'municipalityKey'> &
    Partial<Pick<ExportPlan, 'features'>>,
) => {
  if (!plan.core) return undefined
  const config = await mysqlConfiguration(
    plan.core.database,
    plan.core.mysqlEnvPrefix,
  )
  return await withMysqlSnapshot(
    config,
    async (connection) => {
      const read = (sql: string, parameters: readonly unknown[]) =>
        connection.queryRows(sql, parameters, queryTimeoutMs)
      const [municipality, duplicate] = await read(
        `SELECT id, alias, name, domains, locales, administrative_center_id,
              region_id, edrpou, koatuu, area, statistics,
              logo, share_image, meta_title,
              meta_description, created_at, updated_at
         FROM municipalities WHERE alias = ? AND deleted_at IS NULL LIMIT 2`,
        [plan.municipalityKey],
      )
      if (
        !municipality ||
        duplicate ||
        municipality.alias !== plan.municipalityKey
      ) {
        throw new TransferError(
          'Core did not return exactly one current municipality',
        )
      }
      const links = await read(
        `SELECT mm.id, mm.module_id, mm.municipality_id, mm.slug,
              mm.status, mm.favourite, mm.created_at, mm.updated_at,
              m.name AS module_name, m.version
         FROM module_municipality mm JOIN modules m ON m.id = mm.module_id
        WHERE mm.municipality_id = ? AND mm.deleted_at IS NULL ORDER BY mm.id`,
        [municipality.id],
      )
      if (plan.features) {
        const { features, outsideCatalog } = readCoreFeatureAssignments(links)
        const planned = new Map(
          plan.features.map(({ feature, version }) => [feature, version]),
        )
        if (
          outsideCatalog.length ||
          planned.size !== features.length ||
          features.some(
            ({ feature, version }) => planned.get(feature) !== version,
          )
        ) {
          throw new TransferError(
            'The export plan differs from current Core assignments',
          )
        }
      }
      const units = await read(
        `SELECT id, name, slug, district_id, type_id, municipality_id, area,
              population, created_at, updated_at FROM territorial_units
        WHERE municipality_id = ? OR id = ? ORDER BY id`,
        [municipality.id, municipality.administrative_center_id ?? null],
      )
      const settings = await read(
        `SELECT id, name, \`key\`, value FROM settings
        WHERE municipality_id = ? AND (
          (name = 'layout' AND \`key\` IN ('theme', 'navigation')) OR
          (name = 'menu' AND \`key\` IN ('general', 'extended'))
        ) ORDER BY id`,
        [municipality.id],
      )
      return {
        municipality,
        assignments: links,
        territorialUnits: units,
        settings,
      }
    },
    `Legacy Core connection using ${plan.core.mysqlEnvPrefix}`,
  )
}
