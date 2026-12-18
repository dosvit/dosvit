import type { MunicipalityProfileTestFixture } from '@dosvit/municipality-profile/server/test-fixture'
import { deterministicTestObjectSha256 } from '@dosvit/stored-objects/test-fixture-content'

import { assertCanonicalRows } from './seed-verification'
import type {
  municipalityFeedback,
  municipalityFeedbackAttachments,
  municipalityHotlineContacts,
  municipalityOfficeHours,
  municipalityProfiles,
  storedObjects,
} from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type MunicipalityProfileSeedRows = {
  readonly profiles: readonly SelectRow<typeof municipalityProfiles>[]
  readonly hotlineContacts: readonly SelectRow<
    typeof municipalityHotlineContacts
  >[]
  readonly officeHours: readonly SelectRow<typeof municipalityOfficeHours>[]
  readonly feedback: readonly SelectRow<typeof municipalityFeedback>[]
  readonly feedbackAttachments: readonly SelectRow<
    typeof municipalityFeedbackAttachments
  >[]
  readonly objects: readonly SelectRow<typeof storedObjects>[]
}

export const assertMunicipalityProfileSeed = (input: {
  readonly municipalityId: string
  readonly fixture: MunicipalityProfileTestFixture
  readonly rows: MunicipalityProfileSeedRows
  readonly seededAt: Date
}): void => {
  const { fixture, municipalityId, rows, seededAt } = input
  const timestamp = seededAt.toISOString()
  const profile = fixture.profile

  assertCanonicalRows('Municipality Profile', 'profile', rows.profiles, [
    {
      municipalityId,
      name: profile.name,
      shortName: profile.shortName,
      description: profile.description,
      email: profile.email,
      phone: profile.phone,
      addressLine: profile.addressLine,
      latitude: profile.latitude.toFixed(7),
      longitude: profile.longitude.toFixed(7),
      regionName: profile.regionName,
      administrativeCenterName: profile.administrativeCenterName,
      edrpou: profile.edrpou,
      koatuu: profile.koatuu,
      contactsTitle: profile.contactsTitle,
      contactsEnabled: profile.contactsEnabled,
      hotlineDescription: profile.hotlineDescription,
      facebookUrl: profile.socialLinks.facebook,
      twitterUrl: profile.socialLinks.twitter,
      youtubeUrl: profile.socialLinks.youtube,
      instagramUrl: profile.socialLinks.instagram,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ])
  assertCanonicalRows(
    'Municipality Profile',
    'hotline contacts',
    rows.hotlineContacts,
    profile.hotlineContacts.map((contact) => ({
      ...contact,
      municipalityId,
      createdAt: timestamp,
      updatedAt: timestamp,
    })),
  )
  assertCanonicalRows(
    'Municipality Profile',
    'office hours',
    rows.officeHours,
    profile.officeHours.map((entry) => ({
      ...entry,
      municipalityId,
      createdAt: timestamp,
      updatedAt: timestamp,
    })),
  )
  assertCanonicalRows(
    'Municipality Profile',
    'feedback',
    rows.feedback,
    fixture.feedback.map((feedback) => ({
      id: feedback.id,
      name: feedback.name,
      email: feedback.email,
      subject: feedback.subject,
      message: feedback.message,
      status: feedback.status,
      staffComment: feedback.staffComment,
      submissionRequestId: feedback.submissionRequestId,
      submittedAt: feedback.submittedAt,
      updatedAt: feedback.updatedAt,
    })),
  )
  assertCanonicalRows(
    'Municipality Profile',
    'feedback attachments',
    rows.feedbackAttachments,
    fixture.feedback.flatMap((feedback) =>
      feedback.attachments.map((attachment) => ({
        id: attachment.id,
        feedbackId: feedback.id,
        storedObjectId: attachment.objectId,
        sortOrder: attachment.sortOrder,
        createdAt: feedback.submittedAt,
      })),
    ),
  )
  assertCanonicalRows(
    'Municipality Profile',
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
      sha256: deterministicTestObjectSha256({
        objectId: object.id,
        ownerFeature: object.ownerFeature,
        originalName: object.originalName,
        mediaType: object.mediaType,
        sizeBytes: object.sizeBytes,
      }),
      state: object.state,
      createdAt: timestamp,
      readyAt: object.state === 'ready' ? timestamp : null,
      retiredAt: object.state === 'retired' ? timestamp : null,
      deletedAt: object.state === 'deleted' ? timestamp : null,
    })),
  )
}
