import {
  communityStructureElectedTerms,
  communityStructureUnits,
} from '@dosvit/community-structure/server/schema'
import type { MunicipalityHead } from '@dosvit/contracts/municipality-profile'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { and, asc, eq, gte, isNull, lte, or, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import type { MunicipalityHeadReader } from './context'

const personName = (person: {
  readonly familyName: string | null
  readonly givenName: string | null
  readonly patronymic: string | null
}): string =>
  [person.familyName, person.givenName, person.patronymic]
    .filter((part): part is string => Boolean(part))
    .join(' ')

/** Reads the one currently serving community head from Community Structure. */
export const createDrizzleMunicipalityHeadReader = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  municipalityId: string,
  objectImageUrl?: (objectId: string, objectKey: string) => string | null,
): MunicipalityHeadReader => ({
  async getCurrent(now) {
    const today = now.toISOString().slice(0, 10)
    const [row] = await database
      .select({
        id: communityStructureUnits.id,
        slug: communityStructureUnits.slug,
        familyName: communityStructureUnits.familyName,
        givenName: communityStructureUnits.givenName,
        patronymic: communityStructureUnits.patronymic,
        position: communityStructureUnits.position,
        photoId: storedObjects.id,
        photoOriginalName: storedObjects.originalName,
        photoMediaType: storedObjects.mediaType,
        photoSizeBytes: storedObjects.sizeBytes,
        photoObjectKey: storedObjects.objectKey,
      })
      .from(communityStructureElectedTerms)
      .innerJoin(
        communityStructureUnits,
        eq(communityStructureUnits.id, communityStructureElectedTerms.personId),
      )
      .where(
        and(
          eq(communityStructureElectedTerms.role, 'community-head'),
          eq(communityStructureElectedTerms.officeStatus, 'current'),
          or(
            isNull(communityStructureElectedTerms.startsOn),
            lte(communityStructureElectedTerms.startsOn, today),
          ),
          or(
            isNull(communityStructureElectedTerms.endsOn),
            gte(communityStructureElectedTerms.endsOn, today),
          ),
          eq(communityStructureUnits.kind, 'person'),
          eq(communityStructureUnits.status, 'active'),
          eq(communityStructureUnits.officeStatus, 'current'),
        ),
      )
      .leftJoin(
        storedObjects,
        and(
          eq(storedObjects.id, communityStructureUnits.photoObjectId),
          eq(storedObjects.municipalityId, municipalityId),
          eq(storedObjects.ownerFeature, 'community-structure'),
          eq(storedObjects.state, 'ready'),
          sql`${storedObjects.mediaType} like 'image/%'`,
        ),
      )
      .orderBy(
        asc(communityStructureElectedTerms.startsOn),
        asc(communityStructureUnits.sortOrder),
      )
      .limit(1)

    if (!row?.position) return null
    const name = personName(row)
    if (!name) return null
    return {
      id: row.id,
      slug: row.slug,
      name,
      position: row.position,
      photo:
        row.photoId &&
        row.photoOriginalName &&
        row.photoMediaType &&
        row.photoSizeBytes !== null &&
        row.photoSizeBytes > 0 &&
        row.photoObjectKey
          ? {
              id: row.photoId,
              originalName: row.photoOriginalName,
              mediaType: row.photoMediaType,
              sizeBytes: row.photoSizeBytes,
              imageUrl:
                objectImageUrl?.(row.photoId, row.photoObjectKey) ?? null,
            }
          : null,
    }
  },
})

export const createStaticMunicipalityHeadReader = (
  head: MunicipalityHead | null,
): MunicipalityHeadReader => ({
  async getCurrent() {
    return head ? structuredClone(head) : null
  },
})
