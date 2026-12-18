import type { CommunityStructureTestFixture } from '@dosvit/community-structure/server/test-fixture'

import { assertCanonicalRows } from './seed-verification'
import type {
  communityStructureCommissions,
  communityStructureElectedTerms,
  communityStructureParties,
  communityStructureUnitDocuments,
  communityStructureUnitFiles,
  communityStructureUnitReports,
  communityStructureUnits,
  storedObjects,
} from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type CommunityStructureSeedRows = {
  readonly units: readonly SelectRow<typeof communityStructureUnits>[]
  readonly electedTerms: readonly SelectRow<
    typeof communityStructureElectedTerms
  >[]
  readonly parties: readonly SelectRow<typeof communityStructureParties>[]
  readonly commissions: readonly SelectRow<
    typeof communityStructureCommissions
  >[]
  readonly files: readonly SelectRow<typeof communityStructureUnitFiles>[]
  readonly reports: readonly SelectRow<typeof communityStructureUnitReports>[]
  readonly documents: readonly SelectRow<
    typeof communityStructureUnitDocuments
  >[]
  readonly objects: readonly SelectRow<typeof storedObjects>[]
}

export const assertCommunityStructureSeed = (input: {
  readonly municipalityId: string
  readonly fixture: CommunityStructureTestFixture
  readonly rows: CommunityStructureSeedRows
  readonly seededAt: Date
}): void => {
  const { fixture, municipalityId, rows, seededAt } = input
  const timestamp = seededAt.toISOString()

  assertCanonicalRows(
    'Community Structure',
    'units',
    rows.units,
    fixture.units.map((unit) => ({
      id: unit.id,
      slug: unit.slug,
      kind: unit.kind,
      status: unit.status,
      displayInStructure: unit.displayInStructure,
      sortOrder: unit.sortOrder,
      parentId: unit.parentId,
      photoObjectId: unit.photo?.id ?? null,
      managerId: unit.kind === 'department' ? unit.managerId : null,
      title: unit.kind === 'department' ? unit.title : null,
      description: unit.kind === 'department' ? unit.description : null,
      staffLabel: unit.kind === 'department' ? unit.staffLabel : null,
      edrpou: unit.kind === 'department' ? unit.edrpou : null,
      familyName: unit.kind === 'person' ? unit.familyName : null,
      givenName: unit.kind === 'person' ? unit.givenName : null,
      patronymic: unit.kind === 'person' ? unit.patronymic : null,
      position: unit.kind === 'person' ? unit.position : null,
      officeStatus: unit.kind === 'person' ? unit.officeStatus : null,
      departedOn: unit.kind === 'person' ? unit.departedOn : null,
      displayAfterDeparture:
        unit.kind === 'person' ? unit.displayAfterDeparture : false,
      education: unit.kind === 'person' ? unit.education : null,
      birthDate: unit.kind === 'person' ? unit.birthDate : null,
      showBirthDate: unit.kind === 'person' ? unit.showBirthDate : false,
      activities: unit.kind === 'person' ? unit.activities : [],
      authorities: unit.kind === 'person' ? unit.authorities : [],
      phones: unit.phones,
      emails: unit.emails,
      websites: unit.websites,
      address: unit.address,
      addressData: unit.addressData,
      schedule: unit.schedule,
      createdAt: unit.createdAt,
      updatedAt: unit.updatedAt,
    })),
  )

  assertCanonicalRows(
    'Community Structure',
    'elected terms',
    rows.electedTerms,
    fixture.units.flatMap((unit) =>
      unit.kind === 'person'
        ? unit.electedTerms.map((term) => ({
            id: term.id,
            personId: unit.id,
            role: term.role,
            title: term.title,
            officeStatus: term.officeStatus,
            startsOn: term.startsOn,
            endsOn: term.endsOn,
            displayAfterEnd: term.displayAfterEnd,
            convocation: term.convocation,
            districtNumber: term.districtNumber,
            districtAddresses: term.districtAddresses,
            partyId: term.partyId,
            commissionId: term.commissionId,
            createdAt: timestamp,
            updatedAt: timestamp,
          }))
        : [],
    ),
  )

  assertCanonicalRows(
    'Community Structure',
    'parties',
    rows.parties,
    fixture.parties,
  )
  assertCanonicalRows(
    'Community Structure',
    'commissions',
    rows.commissions,
    fixture.commissions,
  )
  assertCanonicalRows(
    'Community Structure',
    'files',
    rows.files,
    fixture.units.flatMap((unit) =>
      unit.files.map((file) => ({
        id: file.id,
        unitId: unit.id,
        objectId: file.object.id,
        title: file.title,
        sortOrder: file.sortOrder,
        createdAt: timestamp,
        updatedAt: timestamp,
      })),
    ),
  )
  assertCanonicalRows(
    'Community Structure',
    'reports',
    rows.reports,
    fixture.units.flatMap((unit) =>
      unit.reports.map((report) => ({
        id: report.id,
        unitId: unit.id,
        objectId: report.object.id,
        title: report.title,
        sortOrder: report.sortOrder,
        createdAt: timestamp,
        updatedAt: timestamp,
      })),
    ),
  )
  assertCanonicalRows(
    'Community Structure',
    'related Documents',
    rows.documents,
    fixture.units.flatMap((unit) =>
      unit.relatedDocumentIds.map((documentId, sortOrder) => ({
        unitId: unit.id,
        documentId,
        sortOrder,
      })),
    ),
  )
  assertCanonicalRows(
    'Community Structure',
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
