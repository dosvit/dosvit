import type { EnterprisesRegistryTestFixture } from '@dosvit/enterprises-registry/server/test-fixture'

import { assertCanonicalRows } from './seed-verification'
import type {
  enterpriseAssets,
  enterpriseDocumentLinks,
  enterpriseOfferings,
  enterpriseOwnershipTypes,
  enterpriseScheduleEntries,
  enterpriseSectors,
  enterprises,
  storedObjects,
} from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type EnterprisesRegistrySeedRows = {
  readonly sectors: readonly SelectRow<typeof enterpriseSectors>[]
  readonly ownershipTypes: readonly SelectRow<typeof enterpriseOwnershipTypes>[]
  readonly enterprises: readonly SelectRow<typeof enterprises>[]
  readonly schedule: readonly SelectRow<typeof enterpriseScheduleEntries>[]
  readonly offerings: readonly SelectRow<typeof enterpriseOfferings>[]
  readonly assets: readonly SelectRow<typeof enterpriseAssets>[]
  readonly documents: readonly SelectRow<typeof enterpriseDocumentLinks>[]
  readonly objects: readonly SelectRow<typeof storedObjects>[]
}

export const assertEnterprisesRegistrySeed = (input: {
  readonly municipalityId: string
  readonly fixture: EnterprisesRegistryTestFixture
  readonly rows: EnterprisesRegistrySeedRows
  readonly seededAt: Date
}): void => {
  const { fixture, municipalityId, rows, seededAt } = input
  const timestamp = seededAt.toISOString()

  assertCanonicalRows(
    'Enterprises Registry',
    'sectors',
    rows.sectors,
    fixture.sectors,
  )
  assertCanonicalRows(
    'Enterprises Registry',
    'ownership types',
    rows.ownershipTypes,
    fixture.ownershipTypes,
  )
  assertCanonicalRows(
    'Enterprises Registry',
    'enterprises',
    rows.enterprises,
    fixture.enterprises.map((enterprise) => ({
      id: enterprise.id,
      slug: enterprise.slug,
      status: enterprise.status,
      sectorId: enterprise.sector.id,
      ownershipTypeId: enterprise.ownershipType.id,
      propertyType: enterprise.propertyType,
      edrpou: enterprise.edrpou,
      employeeCount: enterprise.employeeCount,
      title: enterprise.title,
      managerName: enterprise.managerName,
      description: enterprise.description,
      phones: enterprise.phones,
      emails: enterprise.emails,
      website: enterprise.website,
      territorialUnitId: enterprise.territorialUnitId,
      addressLocality: enterprise.address.locality,
      addressStreet: enterprise.address.street,
      addressBuilding: enterprise.address.building,
      addressPostcode: enterprise.address.postcode,
      latitude: enterprise.address.latitude,
      longitude: enterprise.address.longitude,
      createdAt: enterprise.createdAt,
      updatedAt: enterprise.updatedAt,
      publishedAt: enterprise.publishedAt,
      archivedAt: enterprise.archivedAt,
    })),
  )
  assertCanonicalRows(
    'Enterprises Registry',
    'schedule',
    rows.schedule,
    fixture.enterprises.flatMap((enterprise) =>
      enterprise.schedule.map((entry) => ({
        id: entry.id,
        enterpriseId: enterprise.id,
        label: entry.label,
        workingHours: entry.workingHours,
        breakHours: entry.breakHours,
        sortOrder: entry.sortOrder,
      })),
    ),
  )
  assertCanonicalRows(
    'Enterprises Registry',
    'offerings',
    rows.offerings,
    fixture.enterprises.flatMap((enterprise) =>
      enterprise.offerings.map((offering) => ({
        id: offering.id,
        enterpriseId: enterprise.id,
        kind: offering.kind,
        status: offering.status,
        title: offering.title,
        description: offering.description,
        sortOrder: offering.sortOrder,
        createdAt: offering.createdAt,
        updatedAt: offering.updatedAt,
      })),
    ),
  )
  assertCanonicalRows(
    'Enterprises Registry',
    'assets',
    rows.assets,
    fixture.enterprises.flatMap((enterprise) =>
      [
        ...(enterprise.mainImage
          ? [{ role: 'main-image' as const, asset: enterprise.mainImage }]
          : []),
        ...enterprise.gallery.map((asset) => ({
          role: 'gallery' as const,
          asset,
        })),
        ...enterprise.attachments.map((asset) => ({
          role: 'attachment' as const,
          asset,
        })),
      ].map(({ role, asset }) => ({
        id: asset.id,
        enterpriseId: enterprise.id,
        objectId: asset.object.id,
        role,
        caption: asset.caption,
        sortOrder: asset.sortOrder,
        createdAt: enterprise.createdAt,
        updatedAt: enterprise.updatedAt,
      })),
    ),
  )
  assertCanonicalRows(
    'Enterprises Registry',
    'related Documents',
    rows.documents,
    fixture.documentLinks,
  )
  assertCanonicalRows(
    'Enterprises Registry',
    'stored objects',
    rows.objects,
    fixture.storedObjects.map((object) => ({
      id: object.id,
      municipalityId,
      ownerFeature: object.ownerFeature,
      objectKey: object.objectKey,
      originalName: object.originalName,
      mediaType: object.mediaType,
      sizeBytes: object.sizeBytes,
      sha256: object.sha256,
      state: object.state,
      createdAt: timestamp,
      readyAt: timestamp,
      retiredAt: null,
      deletedAt: null,
    })),
  )
}
