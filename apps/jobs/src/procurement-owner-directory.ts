import { communityStructureFeatureDefinition } from '@dosvit/community-structure/definition'
import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import { enterprisesRegistryFeatureDefinition } from '@dosvit/enterprises-registry/definition'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import { and, asc, eq, isNotNull } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

export type ProcurementOwnerProjection = {
  readonly kind: 'community-structure' | 'enterprise'
  readonly id: string
  readonly edrpou: string
  readonly title: string
  readonly publicPath: string
}

export type ProcurementOwnerSourceAccess = {
  readonly communityStructure: boolean
  readonly enterprisesRegistry: boolean
}

export const procurementOwnerSourceAccess = (
  enabledFeatureKeys: ReadonlySet<string>,
): ProcurementOwnerSourceAccess => ({
  communityStructure: enabledFeatureKeys.has(
    communityStructureFeatureDefinition.key,
  ),
  enterprisesRegistry: enabledFeatureKeys.has(
    enterprisesRegistryFeatureDefinition.key,
  ),
})

const communityTitle = (row: {
  readonly title: string | null
  readonly familyName: string | null
  readonly givenName: string | null
  readonly patronymic: string | null
}): string =>
  (
    row.title ??
    [row.familyName, row.givenName, row.patronymic]
      .filter((part): part is string => Boolean(part?.trim()))
      .join(' ')
  ).trim()

/**
 * Composition-owned projection shared by procurement integrations. It reads
 * only public identity fields and respects whether each source feature is
 * enabled for the municipality; disabled-feature rows remain untouched.
 */
export const loadActiveProcurementOwners = async <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  access: ProcurementOwnerSourceAccess,
): Promise<readonly ProcurementOwnerProjection[]> => {
  const projected: ProcurementOwnerProjection[] = []
  if (access.communityStructure) {
    const rows = await database
      .select({
        id: communityStructureUnits.id,
        slug: communityStructureUnits.slug,
        title: communityStructureUnits.title,
        familyName: communityStructureUnits.familyName,
        givenName: communityStructureUnits.givenName,
        patronymic: communityStructureUnits.patronymic,
        edrpou: communityStructureUnits.edrpou,
      })
      .from(communityStructureUnits)
      .where(
        and(
          eq(communityStructureUnits.status, 'active'),
          isNotNull(communityStructureUnits.edrpou),
        ),
      )
      .orderBy(asc(communityStructureUnits.id))
    for (const row of rows) {
      const title = communityTitle(row)
      const edrpou = row.edrpou?.trim() ?? ''
      if (!title || !/^\d{8}$/u.test(edrpou)) continue
      projected.push({
        kind: 'community-structure',
        id: row.id,
        edrpou,
        title,
        publicPath: `${communityStructureFeatureDefinition.publicPath}/unit/${row.slug}`,
      })
    }
  }
  if (access.enterprisesRegistry) {
    const rows = await database
      .select({
        id: enterprises.id,
        slug: enterprises.slug,
        title: enterprises.title,
        edrpou: enterprises.edrpou,
      })
      .from(enterprises)
      .where(
        and(eq(enterprises.status, 'active'), isNotNull(enterprises.edrpou)),
      )
      .orderBy(asc(enterprises.id))
    for (const row of rows) {
      const title = row.title.trim()
      const edrpou = row.edrpou?.trim() ?? ''
      if (!title || !/^\d{8}$/u.test(edrpou)) continue
      projected.push({
        kind: 'enterprise',
        id: row.id,
        edrpou,
        title,
        publicPath: `${enterprisesRegistryFeatureDefinition.publicPath}/${row.slug}`,
      })
    }
  }
  return [
    ...new Map(
      projected
        .map((owner) => [`${owner.kind}:${owner.id}`, owner] as const)
        .sort(([left], [right]) => left.localeCompare(right)),
    ).values(),
  ]
}
